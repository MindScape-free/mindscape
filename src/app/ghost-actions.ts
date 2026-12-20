'use server';

import { isIP } from 'node:net';
import { reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { withGuestMapExecution } from '@/server/agents/agent-execution';
import { AgentRoutingError } from '@/server/agents/model-catalog';
import { videoSourceCoverage } from '@/lib/video-link';

/**
 * Ghost Mode Server Actions
 * 
 * Anonymous generation path for unauthenticated users.
 * Uses the server-side Pollinations Quest-only key; guests do not need a personal key.
 * Rate limited to 4 requests per IP per 24 hours. Forces 'quick' depth + 'concise' persona
 * to minimize token cost. Maps are NOT saved to Supabase — they exist only
 * in the client's localStorage until the user signs up.
 * 
 * SECURITY:
 * - The shared database stores only the guest quota, not the map
 * - Quota is shared across Vercel instances
 * - Guest generation does not read user settings or saved maps
 * - Input sanitization applied to all user-provided strings
 */

import { headers } from 'next/headers';
import { checkRateLimit } from '@/lib/rate-limit';
import { GUEST_DAILY_LIMIT, GUEST_GENERATION_UNAVAILABLE } from '@/lib/canvas-load-error';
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

// ── Guest provider and shared quota ──────────────────────────────────

async function withGuestPollinations<T>(run: () => Promise<T>) {
  try {
    return await withGuestMapExecution(run);
  } catch (error) {
    if (error instanceof AgentRoutingError) throw new Error(GUEST_GENERATION_UNAVAILABLE);
    throw error;
  }
}

async function checkGhostRateLimit(): Promise<{ allowed: boolean; remaining: number; error?: string }> {
  const unavailable = { allowed: false, remaining: 0, error: GUEST_GENERATION_UNAVAILABLE };
  // Do not fall back to POLLINATIONS_API_KEY or permit a browser-supplied key.
  if (!process.env.POLLINATIONS_QUEST_API_KEY?.trim()) return unavailable;

  if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
    // Isolated local dev; never use a linked production database for local quotas.
    const result = await checkRateLimit('guest-local', 'guestLocal');
    return { allowed: result.success, remaining: result.remaining };
  }

  const ip = (await headers()).get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (!process.env.VERCEL || !ip || !isIP(ip)) return unavailable;
  try {
    const { getSupabaseAdmin } = await import('@/lib/supabase-server');
    const { data, error } = await getSupabaseAdmin().rpc('reserve_guest_map_slot', { p_ip: ip });
    if (error || typeof data?.allowed !== 'boolean' || !Number.isInteger(data?.remaining)) return unavailable;
    return { allowed: data.allowed, remaining: data.remaining };
  } catch {
    return unavailable;
  }
}

// Guest quota counts admitted requests, not only completed maps.

function guestActionError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message === GUEST_GENERATION_UNAVAILABLE) return GUEST_GENERATION_UNAVAILABLE;
  return toSafeActionError(error, fallback);
}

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

    const generationResult = await withGuestPollinations(() => generateMindMap({
      topic,
      depth: GHOST_DEPTH_LABEL,
      persona: GHOST_PERSONA,
      capability: 'fast',
      timeout: 45_000,
    } as GenerateMindMapInput & Record<string, any>));

    if (!generationResult) {
      return { data: null, error: 'Failed to generate mind map. Please try again.', remaining: limit.remaining, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(generationResult, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;

    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateMindMap:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate mind map. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Text ────────────────────────────────────────

export async function ghostGenerateFromText(
  input: { text: string; topic?: string }
): Promise<GhostGenerationResult> {
  try {
    const text = sanitizeText(input.text);
    if (!text || text.length < 10) {
      return { data: null, error: 'Text content is too short to generate a mind map.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }

    const result = await withGuestPollinations(() => generateMindMapFromText({
      text,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as GenerateMindMapFromTextInput & Record<string, any>));

    if (!result) {
      return { data: null, error: 'Failed to generate from text. Please try again.', remaining: limit.remaining, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateFromText:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate from text. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from PDF ─────────────────────────────────────────

export async function ghostGenerateFromPdf(
  input: { text: string; topic?: string }
): Promise<GhostGenerationResult> {
  try {
    const text = sanitizeText(input.text);
    if (!text || text.length < 10) {
      return { data: null, error: 'PDF content is too short to generate a mind map.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }

    const result = await withGuestPollinations(() => generateMindMapFromPdf({
      text,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as GenerateMindMapFromTextInput & Record<string, any>));

    if (!result) {
      return { data: null, error: 'Failed to generate from PDF. Please try again.', remaining: limit.remaining, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateFromPdf:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate from PDF. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Image ───────────────────────────────────────

export async function ghostGenerateFromImage(
  input: { imageDataUri: string; topic?: string }
): Promise<GhostGenerationResult> {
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

    const result = await withGuestPollinations(() => generateMindMapFromImage({
      imageDataUri: input.imageDataUri,
      topic: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
      capability: 'fast',
    } as any));

    if (!result) {
      return { data: null, error: 'Failed to generate from image. Please try again.', remaining: limit.remaining, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateFromImage:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate from image. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from YouTube ─────────────────────────────────────

export async function ghostGenerateFromYouTube(
  input: { url: string; topic?: string }
): Promise<GhostGenerationResult> {
  try {
    if (!input.url || typeof input.url !== 'string' || input.url.length > 2048) {
      return { data: null, error: 'Valid YouTube URL is required.', remaining: -1, isGhost: true };
    }

    const limit = await checkGhostRateLimit();
    if (!limit.allowed) {
      return { data: null, error: limit.error ?? GUEST_DAILY_LIMIT, remaining: 0, isGhost: true };
    }

    const result = await withGuestPollinations(() => generateYouTubeMindMap(
      {
        url: input.url,
        depth: GHOST_DEPTH,
        persona: GHOST_PERSONA,
      },
      {}
    ));

    // YouTube flow returns { data, error } directly
    if (result.error || !result.data) {
      return {
        data: null,
        error: result.error || 'Failed to generate from YouTube. Please try again.',
        remaining: limit.remaining,
        isGhost: true,
      };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result.data, GHOST_DEPTH);
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateFromYouTube:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate from YouTube. Please try again.'), remaining: -1, isGhost: true };
  }
}

// ── Ghost Mind Map from Website ─────────────────────────────────────

export async function ghostGenerateFromWebsite(
  input: { url: string; topic?: string }
): Promise<GhostGenerationResult> {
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

    reportMapGenerationStage('link');
    const extracted = await extractWebsiteContent(targetUrl);
    if (!extracted.success || !extracted.textContent || extracted.isFallback) {
      return {
        data: null,
        error: 'Could not extract readable content from this website. Please paste the text instead.',
        remaining: limit.remaining,
        isGhost: true,
      };
    }
    const result = await withGuestPollinations(() => generateMindMapFromWebsite({
      url: extracted.url || targetUrl,
      content: { title: extracted.title || targetUrl, textContent: extracted.textContent, textBlocks: extracted.textBlocks || [] },
      context: input.topic ? sanitizeTopic(input.topic) : undefined,
      depth: GHOST_DEPTH,
      persona: GHOST_PERSONA,
    }));

    if (!result) {
      return { data: null, error: 'Failed to generate from website. Please try again.', remaining: limit.remaining, isGhost: true };
    }

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, GHOST_DEPTH);
    const coverage = videoSourceCoverage(extracted.textContent);
    if (coverage.length) sanitized.videoSourceCoverage = coverage;
    sanitized.aiPersona = GHOST_PERSONA;
    return { data: sanitized, error: null, remaining: limit.remaining, isGhost: true };
  } catch (error) {
    console.error('[Ghost] Error in ghostGenerateFromWebsite:', error);
    return { data: null, error: guestActionError(error, 'Failed to generate from website. Please try again.'), remaining: -1, isGhost: true };
  }
}
