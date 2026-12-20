'use server';

import { reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { hasVideoEvidence, videoSourceCoverage } from '@/lib/video-link';

/**
 * Ghost Mode Server Actions
 * 
 * Anonymous generation path for unauthenticated users.
 * Uses configured server-side providers; guests do not need a personal key.
 * Rate limited to 2 maps/day per IP. Forces 'quick' depth + 'concise' persona
 * to minimize token cost. Maps are NOT saved to Supabase — they exist only
 * in the client's localStorage until the user signs up.
 * 
 * SECURITY:
 * - No user data is accessed or stored server-side
 * - Rate limiting via IP (best-effort in serverless)
 * - No access to user_settings, mindmaps, or any RLS-protected tables
 * - Input sanitization applied to all user-provided strings
 */

import { headers } from 'next/headers';
import { getClientIdentifierFromHeaders, rateLimit, refundRateLimit } from '@/lib/rate-limit';
import { GUEST_DAILY_LIMIT } from '@/lib/canvas-load-error';
import { toSafeActionError } from '@/app/actions/core';
import {
  generateMindMap,
  GenerateMindMapInput,
} from '@/ai/flows/generate-mind-map';
import { generateMindMapFromPdf } from '@/ai/flows/generate-mind-map-from-pdf';
import { generateMindMapFromText } from '@/ai/flows/generate-mind-map-from-text';
import { generateYouTubeMindMap } from '@/ai/flows/youtube-mindmap';
import { generateMindMapFromImage } from '@/ai/flows/generate-mind-map-from-image';
import { generateMindMapFromWebsite } from '@/ai/flows/generate-mind-map-from-website';
import { mapToMindMapData } from './actions';
import { extractWebsiteContent } from './actions/website';
import { assertSafeOutboundUrl } from '@/lib/ssrf-guard';
import type { MindMapData } from '@/types/mind-map';
import type { GenerateMindMapFromTextInput } from '@/ai/schemas/generate-mind-map-from-text-schema';

// ── Ghost Mode Constants ────────────────────────────────────────────
const GHOST_DEPTH: 'low' | 'medium' | 'deep' = 'low';
const GHOST_DEPTH_LABEL = 'quick' as const;
const GHOST_PERSONA = 'concise';
const GHOST_MAX_TOPIC_LENGTH = 200;
const GHOST_MAX_TEXT_LENGTH = 50000; // 50KB text input limit for ghost
const GHOST_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const GHOST_IMAGE_DATA_URI_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

// ── IP Extraction ───────────────────────────────────────────────────

async function getClientIP(): Promise<string> {
  const headersList = await headers();
  return getClientIdentifierFromHeaders(headersList);
}

// ── Rate Limit Check ────────────────────────────────────────────────

async function checkGhostRateLimit(): Promise<{
  allowed: boolean;
  remaining: number;
  error?: string;
  refund: () => Promise<void>;
}> {
  const ip = await getClientIP();
  const key = `ghost-${ip}`;
  const result = await rateLimit(key, 'ghost');
  
  if (!result.success) {
    return {
      allowed: false,
      remaining: 0,
      error: GUEST_DAILY_LIMIT,
      refund: async () => {},
    };
  }

  return {
    allowed: true,
    remaining: result.remaining,
    refund: () => refundRateLimit(key, 'ghost'),
  };
}

// ── Input Sanitization ──────────────────────────────────────────────

function sanitizeTopic(topic: string): string {
  return topic
    .trim()
    .slice(0, GHOST_MAX_TOPIC_LENGTH)
    .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
    .replace(/\s+/g, ' '); // Normalize whitespace
}

function sanitizeText(text: string): string {
  return text
    .trim()
    .slice(0, GHOST_MAX_TEXT_LENGTH)
    .replace(/[\x00-\x1F\x7F]/g, '');
}

// ── Ghost Generation Result ─────────────────────────────────────────

export interface GhostGenerationResult {
  data: MindMapData | null;
  error: string | null;
  remaining: number;
  isGhost: true;
}

// ── Ghost Mind Map from Topic ───────────────────────────────────────

export async function ghostGenerateMindMap(
  input: { topic: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    const topic = sanitizeTopic(input.topic);
    if (!topic || topic.length < 1) {
      return { data: null, error: 'Topic must be at least 1 character long.', remaining: -1, isGhost: true };
    }

    // Rate limit check
    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    // Let the shared AI router choose an available server provider
    const generationResult = await generateMindMap({
      topic,
      depth: GHOST_DEPTH_LABEL,
      persona: GHOST_PERSONA,
      capability: 'fast',
      timeout: 45_000,
    } as GenerateMindMapInput & Record<string, any>);

    if (!generationResult) {
      await refundOnce();
      return { data: null, error: 'Failed to generate mind map. Please try again.', remaining: limit.remaining + 1, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(generationResult, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;

    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateMindMap:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate mind map. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Text ────────────────────────────────────────

export async function ghostGenerateFromText(
  input: { text: string; topic?: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    const text = sanitizeText(input.text);
    if (!text || text.length < 10) {
      return { data: null, error: 'Text content is too short to generate a mind map.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    const result = await generateMindMapFromText({
      text,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as GenerateMindMapFromTextInput & Record<string, any>);

    if (!result) {
      await refundOnce();
      return { data: null, error: 'Failed to generate from text. Please try again.', remaining: limit.remaining + 1, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateFromText:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate from text. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from PDF ─────────────────────────────────────────

export async function ghostGenerateFromPdf(
  input: { text: string; topic?: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    const text = sanitizeText(input.text);
    if (!text || text.length < 10) {
      return { data: null, error: 'PDF content is too short to generate a mind map.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    const result = await generateMindMapFromPdf({
      text,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as GenerateMindMapFromTextInput & Record<string, any>);

    if (!result) {
      await refundOnce();
      return { data: null, error: 'Failed to generate from PDF. Please try again.', remaining: limit.remaining + 1, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateFromPdf:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate from PDF. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Image ───────────────────────────────────────

export async function ghostGenerateFromImage(
  input: { imageDataUri: string; topic?: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    if (!input.imageDataUri || typeof input.imageDataUri !== 'string') {
      return { data: null, error: 'Image data is required.', remaining: -1, isGhost: true };
    }
    if (input.imageDataUri.length > GHOST_MAX_IMAGE_BYTES) {
      return { data: null, error: 'Image exceeds maximum allowed size (10 MB).', remaining: -1, isGhost: true };
    }
    if (!GHOST_IMAGE_DATA_URI_REGEX.test(input.imageDataUri)) {
      return { data: null, error: 'Unsupported image format. Please use PNG, JPEG, WebP, or GIF.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    const result = await generateMindMapFromImage({
      imageDataUri: input.imageDataUri,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as any);

    if (!result) {
      await refundOnce();
      return { data: null, error: 'Failed to generate from image. Please try again.', remaining: limit.remaining + 1, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateFromImage:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate from image. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from YouTube ─────────────────────────────────────

export async function ghostGenerateFromYouTube(
  input: { url: string; topic?: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    if (!input.url || typeof input.url !== 'string' || input.url.length > 2048) {
      return { data: null, error: 'Valid YouTube URL is required.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    const result = await generateYouTubeMindMap(
      {
        url: input.url,
        depth: GHOST_DEPTH,
        persona: GHOST_PERSONA,
      },
      {}
    );

    // YouTube flow returns { data, error } directly
    if (result.error || !result.data) {
      await refundOnce();
      return {
        data: null,
        error: result.error || 'Failed to generate from YouTube. Please try again.',
        remaining: limit.remaining + 1,
        isGhost: true,
      };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result.data, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateFromYouTube:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate from YouTube. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Website ─────────────────────────────────────

export async function ghostGenerateFromWebsite(
  input: { url: string; topic?: string }
): Promise<GhostGenerationResult> {
  let refundQuota: (() => Promise<void>) | undefined;
  const refundOnce = async () => {
    const fn = refundQuota;
    refundQuota = undefined;
    await fn?.();
  };
  try {
    if (!input.url || typeof input.url !== 'string' || input.url.length > 2048) {
      return { data: null, error: 'Valid website URL is required.', remaining: -1, isGhost: true };
    }

    let targetUrl = input.url.trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      targetUrl = `https://${targetUrl}`;
    }
    try {
      await assertSafeOutboundUrl(targetUrl);
    } catch {
      return { data: null, error: 'Invalid or restricted destination URL.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }
    refundQuota = limit.refund;

    reportMapGenerationStage('link');
    const extracted = await extractWebsiteContent(targetUrl);
    if (!extracted.success || !extracted.textContent || extracted.isFallback) {
      await refundOnce();
      return {
        data: null,
        error: 'Could not extract readable content from this website. Please paste the text instead.',
        remaining: limit.remaining + 1,
        isGhost: true,
      };
    }
    const result = await generateMindMapFromWebsite({
      url: extracted.url || targetUrl,
      freeOnly: hasVideoEvidence(extracted.textContent),
      content: { title: extracted.title || targetUrl, textContent: extracted.textContent, textBlocks: extracted.textBlocks || [] },
      context: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
    });

    if (!result) {
      await refundOnce();
      return { data: null, error: 'Failed to generate from website. Please try again.', remaining: limit.remaining + 1, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    const coverage = videoSourceCoverage(extracted.textContent);
    if (coverage.length) sanitized.videoSourceCoverage = coverage;
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    await refundOnce();
    console.error('[Ghost] Error in ghostGenerateFromWebsite:', error);
    return { data: null, error: 'Failed to generate from website. Please try again.', remaining: -1, isGhost: true };
  }
}
