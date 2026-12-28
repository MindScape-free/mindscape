'use server';

import { getMapGenerationSignal, reportMapGenerationEvent, reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import { getAgentExecution } from '@/server/agents/agent-execution';
import { hasVideoEvidence, videoSourceCoverage } from '@/lib/video-link';

import crypto from 'crypto';
import {
  generateMindMap,
  GenerateMindMapInput,
} from '@/ai/flows/generate-mind-map';
import { generateMindMapFromImage } from '@/ai/flows/generate-mind-map-from-image';
import { generateYouTubeMindMap } from '@/ai/flows/youtube-mindmap';
import { generateMindMapFromPdf } from '@/ai/flows/generate-mind-map-from-pdf';
import { analyzeImageContent } from '@/ai/flows/analyze-image-content';
import { generateMindMapFromText } from '@/ai/flows/generate-mind-map-from-text';
import { generateMindMapFromWebsite } from '@/ai/flows/generate-mind-map-from-website';
import { extractWebsiteContent } from './website';
import type {
  GenerateMindMapFromTextInput,
} from '@/ai/schemas/generate-mind-map-from-text-schema';
import type {
  AnalyzeImageContentInput,
  AnalyzeImageContentOutput,
} from '@/ai/schemas/analyze-image-content-schema';
import { GenerateComparisonMapInput } from '@/ai/compare/schema';
import { MindMapData, CompareMindMapData } from '@/types/mind-map';
import { resolveDepthFast } from '@/lib/depth-analysis';
import { COMPARISON_RETIRED_MESSAGE } from '@/lib/retired-compare';
import { generateSearchContext } from './generateSearchContext';
import { resolveApiKey, type AIActionOptions } from '@/server/ai/resolve-api-key';
import { mapToMindMapData, normalizeDepth, apiCache, toSafeActionError, MAX_TOPIC_LENGTH, MAX_TEXT_LENGTH, MAX_IMAGE_DATA_URI_BYTES, IMAGE_DATA_URI_REGEX } from './core';

const MAP_PROMPT_VERSION = 5;

// Do not spread client-supplied routing options over validated source content.
// Only the resolver's provider credentials and selected model belong here.
function resolvedProviderOptions(options: AIActionOptions, apiKey: string | undefined) {
  return {
    provider: options.provider,
    model: options.model,
    apiKey,
    apiKeys: options.apiKeys,
    baseUrls: options.baseUrls,
    baseUrl: undefined,
  };
}

export interface MapToMindMapDataOptions {
  isAiOutput?: boolean;
}

export interface GenerateMindMapFromImageInput {
  imageDataUri: string;
  targetLang?: string;
  persona?: string;
  depth?: 'low' | 'medium' | 'deep';
  sessionId?: string;
  context?: string;
}

export async function generateMindMapAction(
  input: GenerateMindMapInput & { useSearch?: boolean },
  options: AIActionOptions = {}
): Promise<{ data: MindMapData | null; error: string | null }> {
  try {
    if (!input?.topic || typeof input.topic !== 'string') {
      return { data: null, error: 'Topic is required.' };
    }
    const topic = input.topic.trim();
    if (topic.length < 1) {
      return { data: null, error: 'Topic must be at least 1 character long.' };
    }
    if (topic.length > MAX_TOPIC_LENGTH) {
      return { data: null, error: `Topic must not exceed ${MAX_TOPIC_LENGTH} characters.` };
    }
    if (input.context && input.context.length > MAX_TEXT_LENGTH) {
      return { data: null, error: 'Context exceeds maximum allowed size.' };
    }

    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const rawDepth = input.depth || 'auto';

    // ⚡ Cache check to avoid redundant expensive AI calls
    const keyTag = effectiveApiKey
      ? crypto.createHash('sha256').update(effectiveApiKey).digest('hex')
      : 'default';
    const providerTag = options.provider || 'auto';
    const modelTag = options.model || 'auto';
    // The parent topic changes the prompt. Use one canonical cache key for both
    // stores, so standalone maps and sub-maps cannot accidentally share results.
    const cacheKey = crypto.createHash('sha256').update(JSON.stringify({
      topic,
      parentTopic: input.parentTopic || '',
      depth: rawDepth,
      persona: input.persona || 'teacher',
      lang: input.targetLang || 'en',
      version: MAP_PROMPT_VERSION,
      provider: providerTag,
      model: modelTag,
      keyTag,
    })).digest('hex');
    const agentRun = getAgentExecution()?.category === 'mindmap';
    const cacheable = !agentRun && !input.context && !input.useSearch;
    if (cacheable) reportMapGenerationStage('cache');
    const cached = cacheable ? apiCache.get(cacheKey) as MindMapData | undefined : undefined;
    if (cached) {
      reportMapGenerationEvent({ kind: 'cache_hit', message: 'Reused a cached map. No new model call.' });
      return { data: cached, error: null };
    }

    // ⚡ Persistent DB Cache Check (48 hours TTL)
    const dbQueryKey = cacheKey;

    if (cacheable) try {
      const { getSupabaseAdmin } = await import('@/lib/supabase-server');
      const supabase = getSupabaseAdmin();
      const { data: cachedDbMap } = await supabase
        .from('map_cache')
        .select('content, created_at')
        .eq('query_key', dbQueryKey)
        .maybeSingle();

      if (cachedDbMap?.content) {
        const createdAt = new Date(cachedDbMap.created_at).getTime();
        const isFresh = (Date.now() - createdAt) < (48 * 60 * 60 * 1000);
        if (isFresh) {
          console.log(`⚡ [DB Cache Hit] Found persistent mind map for topic: "${topic}"`);
          apiCache.set(cacheKey, cachedDbMap.content as MindMapData);
          reportMapGenerationEvent({ kind: 'cache_hit', message: 'Reused a cached map. No new model call.' });
          return { data: cachedDbMap.content as MindMapData, error: null };
        }
      }
    } catch (dbCacheErr) {
      console.warn('⚠️ DB Map Cache check failed, proceeding to generation:', dbCacheErr);
    }

    getMapGenerationSignal()?.throwIfAborted();
    let normalizedDepth: 'low' | 'medium' | 'deep';
    if ((rawDepth as string) === 'auto') {
      normalizedDepth = await resolveDepthFast(topic);
    } else {
      normalizedDepth = normalizeDepth(String(rawDepth));
    }

    if (input.context) {
      console.log(`📝 [Action] Context provided (${input.context.length} chars) for topic: "${topic}"`);
    }

    let searchContext = null;
    if (input.useSearch && !agentRun) {
      const searchKey = options.apiKeys?.pollinations || (options.provider === 'pollinations' ? effectiveApiKey : undefined) || process.env.POLLINATIONS_API_KEY;
      if (searchKey) {
        try {
          reportMapGenerationStage('search');
          const grounded = await generateSearchContext({ query: topic, depth: normalizedDepth === 'deep' ? 'deep' : 'basic', apiKey: searchKey, provider: 'pollinations' });
          searchContext = grounded.data || null;
        } catch {
          console.warn('[Action] Search unavailable; continuing without web sources.');
        }
      }
    }

    const generationResult = await generateMindMap({
      ...input,
      topic,
      depth: normalizedDepth === 'low' ? 'quick' as const : (normalizedDepth === 'deep' ? 'detailed' as const : 'balanced' as const),
      searchContext, 
      ...resolvedProviderOptions(options, effectiveApiKey),
      capability: normalizedDepth === 'deep' ? 'reasoning' : 'fast'
    });

    getMapGenerationSignal()?.throwIfAborted();
    if (!generationResult) return { data: null, error: 'AI failed to generate content.' };

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(generationResult, normalizedDepth);
    sanitized.aiPersona = input.persona as string || 'Teacher';

    if (searchContext && searchContext.sources.length > 0) {
      sanitized.searchSources = searchContext.sources;
      sanitized.searchTimestamp = searchContext.timestamp;
    }

    getMapGenerationSignal()?.throwIfAborted();
    // Save to memory cache
    if (cacheable) apiCache.set(cacheKey, sanitized);

    // Save to database cache (stale limit: 48 hours)
    if (cacheable) try {
      const { getSupabaseAdmin } = await import('@/lib/supabase-server');
      const supabase = getSupabaseAdmin();
      getMapGenerationSignal()?.throwIfAborted();
      await supabase
        .from('map_cache')
        .upsert({
          query_key: dbQueryKey,
          content: sanitized as any,
          created_at: new Date().toISOString()
        });
      console.log(`💾 [DB Cache Save] Persisted generated mind map for topic: "${topic}"`);
    } catch (cacheErr) {
      console.warn('⚠️ Failed to save mind map to database cache:', cacheErr);
    }

    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapAction:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to generate mind map. Please try again.') };
  }
}

export async function generateMindMapFromImageAction(
  input: GenerateMindMapFromImageInput,
  options: AIActionOptions = {}
): Promise<{ data: MindMapData | null; error: string | null }> {
  if (!input.imageDataUri || typeof input.imageDataUri !== 'string') {
    return { data: null, error: 'Image data URI is required.' };
  }
  if (input.imageDataUri.length > MAX_IMAGE_DATA_URI_BYTES) {
    return { data: null, error: 'Image exceeds maximum allowed size (15 MB).' };
  }
  if (!IMAGE_DATA_URI_REGEX.test(input.imageDataUri)) {
    return { data: null, error: 'Unsupported image format. Please upload PNG, JPEG, WebP, or GIF.' };
  }

  try {
    const depth = input.depth || 'low';
    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const rawResult = await generateMindMapFromImage({ ...input, depth, ...resolvedProviderOptions(options, effectiveApiKey) });
    if (!rawResult) return { data: null, error: 'AI failed to process image.' };

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(rawResult, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromImageAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate mind map from image. Please try again.'),
    };
  }
}

export async function generateMindMapFromPdfAction(
  input: GenerateMindMapFromTextInput,
  options: AIActionOptions = {}
): Promise<{ data: MindMapData | null; error: string | null }> {
  if (!input.text || typeof input.text !== 'string' || input.text.trim().length < 10) {
    return { data: null, error: 'PDF content is too short to generate a mind map.' };
  }
  if (input.text.length > MAX_TEXT_LENGTH) {
    return { data: null, error: 'PDF content exceeds maximum allowed length.' };
  }

  try {
    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? await resolveDepthFast(input.text.substring(0, 200))
      : normalizeDepth(String(rawDepth));
    const result = await generateMindMapFromPdf({ ...input, depth, ...resolvedProviderOptions(options, effectiveApiKey) });
    if (!result) return { data: null, error: 'AI failed to process PDF.' };

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromPdfAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate mind map from PDF. Please try again.'),
    };
  }
}

export async function generateMindMapFromTextAction(
  input: GenerateMindMapFromTextInput,
  options: AIActionOptions = {}
): Promise<{ data: MindMapData | null; error: string | null }> {
  const textValue = typeof input.text === 'string' ? input.text.trim() : '';
  // Multi-source generation may arrive with no user topic — the merged sources
  // in `context` are the content, so a short/empty `text` is valid there.
  const hasSourceContext = typeof input.context === 'string' && input.context.includes('--- SOURCE:');
  const freeOnly = hasSourceContext && hasVideoEvidence(input.context || '');
  if (textValue.length < 10 && !hasSourceContext) {
    return { data: null, error: 'Text content is too short to generate a mind map.' };
  }
  if ((input.text || '').length > MAX_TEXT_LENGTH) {
    return { data: null, error: 'Text content exceeds maximum allowed length.' };
  }

  try {
    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? (freeOnly ? 'low' : await resolveDepthFast((textValue || input.context || '').substring(0, 300)))
      : normalizeDepth(String(rawDepth));
    const result = await generateMindMapFromText({ ...input, depth, ...resolvedProviderOptions(options, effectiveApiKey), freeOnly });
    if (!result) return { data: null, error: freeOnly ? 'A free model could not create the video map. Try again later.' : 'AI failed to process text.' };
    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, depth);
    if (freeOnly) sanitized.videoSourceCoverage = videoSourceCoverage(input.context || '');
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromTextAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate mind map from text. Please try again.'),
    };
  }
}

export async function generateYouTubeMindMapAction(
  input: {
    url: string;
    targetLang?: string;
    persona?: string;
    depth?: 'low' | 'medium' | 'deep';
    sessionId?: string;
    context?: string;
  },
  options: AIActionOptions = {}
) {
  try {
    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const finalOptions = {
      provider: options.provider || 'pollinations',
      apiKey: effectiveApiKey,
      model: options.model,
      apiKeys: options.apiKeys,
      baseUrls: options.baseUrls,
      userId: options.userId,
    };

    const result = await generateYouTubeMindMap(input, finalOptions);
    if (!result.data) return result;

    const validDepths = ['low', 'medium', 'deep'] as const;
    const safeDepth = validDepths.includes(input.depth as any)
      ? (input.depth as 'low' | 'medium' | 'deep')
      : 'low';

    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result.data, safeDepth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateYouTubeMindMapAction:', error);
    return { data: null, error: toSafeActionError(error, 'Failed to initiate YouTube mind map generation.') };
  }
}

export async function analyzeImageContentAction(
  input: AnalyzeImageContentInput,
  options: AIActionOptions = {}
): Promise<{ data: AnalyzeImageContentOutput | null; error: string | null }> {
  try {
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();
    const result = await analyzeImageContent({ ...input, ...resolvedProviderOptions(options, effectiveApiKey) });
    return { data: result, error: null };
  } catch (error: any) {
    console.error('Error in analyzeImageContentAction:', error);
    return { data: null, error: error?.message || 'Failed to analyze image content.' };
  }
}

export async function generateMindMapFromWebsiteAction(
  input: {
    url: string;
    targetLang?: string;
    persona?: string;
    depth?: 'low' | 'medium' | 'deep';
    sessionId?: string;
    context?: string;
  },
  options: AIActionOptions = {}
): Promise<{ data: MindMapData | null; error: string | null }> {
  if (!input.url) {
    return { data: null, error: 'Website URL is required.' };
  }

  try {
    // P0 SECURITY: authenticate before doing any outbound work (SSRF-guarded
    // website extraction is expensive — gate it behind the session first).
    options.enforceFreeMapQuota = true;
    getMapGenerationSignal()?.throwIfAborted();
    const effectiveApiKey = await resolveApiKey(options);
    getMapGenerationSignal()?.throwIfAborted();

    // 1. Extract content from the website
    reportMapGenerationStage('link');
    const extractionResult = await extractWebsiteContent(input.url);
    if (!extractionResult.success || !extractionResult.textContent) {
      return { data: null, error: extractionResult.error || 'Failed to extract content from the website.' };
    }

    const freeOnly = hasVideoEvidence(extractionResult.textContent);
    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? (freeOnly ? 'low' : await resolveDepthFast(extractionResult.title || input.url))
      : normalizeDepth(String(rawDepth));

    // 3. Generate the mind map using the AI flow
    const result = await generateMindMapFromWebsite({
      url: input.url,
      content: {
        title: extractionResult.title || 'Untitled Website',
        textContent: extractionResult.textContent,
        textBlocks: extractionResult.textBlocks || [],
      },
      targetLang: input.targetLang,
      persona: input.persona,
      depth: depth,
      context: input.context,
      sessionId: input.sessionId,
      ...resolvedProviderOptions(options, effectiveApiKey),
      freeOnly,
    });

    if (!result) return { data: null, error: freeOnly ? 'A free model could not create the video map. Try again later.' : 'AI failed to process website content.' };

    // 4. Sanitize and format the output
    reportMapGenerationStage('formatting');
    const sanitized = await mapToMindMapData(result, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    
    // Attach source metadata
    sanitized.sourceUrl = input.url;
    sanitized.sourceType = 'website';
    if (freeOnly) sanitized.videoSourceCoverage = videoSourceCoverage(extractionResult.textContent);

    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromWebsiteAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to generate mind map from website. Please try again.'),
    };
  }
}

/** Retired. Keep this entry point fail-closed for older cached clients. */
export async function generateComparisonMapAction(
  _input: GenerateComparisonMapInput & { useSearch?: boolean; sourceA?: string; sourceB?: string; imageSides?: ('A' | 'B')[]; images?: { inlineData: { mimeType: string; data: string } }[] },
  _options: AIActionOptions & { searchApiKey?: string } = {}
): Promise<{ data: CompareMindMapData | null; error: string | null }> {
  return { data: null, error: COMPARISON_RETIRED_MESSAGE };
}
