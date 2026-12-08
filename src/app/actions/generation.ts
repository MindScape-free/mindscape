'use server';

import crypto from 'crypto';
import { AIProvider } from '@/ai/client-dispatcher';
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
import { generateComparisonMapV2 } from '@/ai/compare/flow';
import { GenerateComparisonMapInput } from '@/ai/compare/schema';
import { MindMapData, CompareMindMapData } from '@/types/mind-map';
import { resolveDepthFast } from '@/lib/depth-analysis';
import { generateSearchContext } from './generateSearchContext';
import { resolveApiKey, AIActionOptions } from './core-actions';
import { mapToMindMapData, normalizeDepth, apiCache, MAX_TOPIC_LENGTH, MAX_TEXT_LENGTH, MAX_IMAGE_DATA_URI_BYTES, IMAGE_DATA_URI_REGEX } from './core';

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

    const effectiveApiKey = await resolveApiKey(options);
    const rawDepth = input.depth || 'auto';

    // ⚡ Cache check to avoid redundant expensive AI calls
    const keyTag = effectiveApiKey
      ? crypto.createHash('sha256').update(effectiveApiKey).digest('hex').slice(0, 12)
      : 'default';
    const cacheKey = `map-${topic}-${rawDepth}-${input.persona || 'teacher'}-${input.targetLang || 'en'}-${keyTag}`;
    const cached = apiCache.get(cacheKey) as MindMapData | undefined;
    if (cached) {
      console.log(`⚡ [Cache Hit] Found cached mind map for topic: "${topic}"`);
      return { data: cached, error: null };
    }

    // ⚡ Persistent DB Cache Check (48 hours TTL)
    const dbQueryKey = crypto.createHash('sha256').update(JSON.stringify({
      topic,
      depth: rawDepth,
      persona: input.persona || 'teacher',
      lang: input.targetLang || 'en'
    })).digest('hex');

    try {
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
          return { data: cachedDbMap.content as MindMapData, error: null };
        }
      }
    } catch (dbCacheErr) {
      console.warn('⚠️ DB Map Cache check failed, proceeding to generation:', dbCacheErr);
    }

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
    if (input.useSearch) {
      const hasSearchKey = !!(options.apiKeys?.pollinations || process.env.POLLINATIONS_API_KEY || (options.provider === 'pollinations' ? effectiveApiKey : undefined));
      if ((options.provider === 'openrouter' || options.provider === 'freellmapi' || options.provider === 'nvidia') && !hasSearchKey) {
        console.log(`🔍 [Action] Skipping search context (${options.provider} active and no Pollinations API key available).`);
      } else {
        try {
          console.log(`🔍 [Action] Waiting for search context for: "${topic}"`);
          const searchResult = await generateSearchContext({
            query: topic,
            depth: normalizedDepth === 'deep' ? 'deep' : 'basic',
            apiKey: effectiveApiKey,
            provider: options.provider,
          });
          if (searchResult.data) {
            searchContext = searchResult.data;
            console.log(`✅ [Action] Search context retrieved: ${searchContext.sources.length} sources`);
          }
        } catch (e) {
          console.warn(`⚠️ [Action] Search failed, continuing without search context:`, e);
        }
      }
    }

    const generationResult = await generateMindMap({
      ...input,
      topic,
      depth: normalizedDepth === 'low' ? 'quick' as const : (normalizedDepth === 'deep' ? 'detailed' as const : 'balanced' as const),
      searchContext, 
      ...options,
      apiKey: effectiveApiKey,
      capability: normalizedDepth === 'deep' ? 'reasoning' : 'fast'
    });

    if (!generationResult) return { data: null, error: 'AI failed to generate content.' };

    const sanitized = await mapToMindMapData(generationResult, normalizedDepth);
    sanitized.aiPersona = input.persona as string || 'Teacher';

    if (searchContext && searchContext.sources.length > 0) {
      sanitized.searchSources = searchContext.sources;
      sanitized.searchTimestamp = searchContext.timestamp;
    }

    // Save to memory cache
    apiCache.set(cacheKey, sanitized);

    // Save to database cache (stale limit: 48 hours)
    try {
      const { getSupabaseAdmin } = await import('@/lib/supabase-server');
      const supabase = getSupabaseAdmin();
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
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
    return { data: null, error: `Failed to generate mind map: ${errorMessage}` };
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
    const effectiveApiKey = await resolveApiKey(options);
    const rawResult = await generateMindMapFromImage({ ...input, depth, ...options, apiKey: effectiveApiKey });
    if (!rawResult) return { data: null, error: 'AI failed to process image.' };

    const sanitized = await mapToMindMapData(rawResult, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromImageAction:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      data: null,
      error: `Failed to generate mind map from image: ${errorMessage}`,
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
    const effectiveApiKey = await resolveApiKey(options);
    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? await resolveDepthFast(input.text.substring(0, 200))
      : normalizeDepth(String(rawDepth));
    const result = await generateMindMapFromPdf({ ...input, depth, ...options, apiKey: effectiveApiKey });
    if (!result) return { data: null, error: 'AI failed to process PDF.' };

    const sanitized = await mapToMindMapData(result, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromPdfAction:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      data: null,
      error: `Failed to generate mind map from PDF: ${errorMessage}`,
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
  if (textValue.length < 10 && !hasSourceContext) {
    return { data: null, error: 'Text content is too short to generate a mind map.' };
  }
  if ((input.text || '').length > MAX_TEXT_LENGTH) {
    return { data: null, error: 'Text content exceeds maximum allowed length.' };
  }

  try {
    const effectiveApiKey = await resolveApiKey(options);
    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? await resolveDepthFast((textValue || input.context || '').substring(0, 300))
      : normalizeDepth(String(rawDepth));
    const result = await generateMindMapFromText({ ...input, depth, ...options, apiKey: effectiveApiKey });
    if (!result) return { data: null, error: 'AI failed to process text.' };
    const sanitized = await mapToMindMapData(result, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromTextAction:', error);
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      data: null,
      error: `Failed to generate mind map from text: ${errorMessage}`,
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
    const effectiveApiKey = await resolveApiKey(options);
    const finalOptions = {
      provider: options.provider || 'pollinations',
      apiKey: effectiveApiKey,
      model: options.model,
      userId: options.userId,
    };

    const result = await generateYouTubeMindMap(input, finalOptions);
    if (!result.data) return result;

    const validDepths = ['low', 'medium', 'deep'] as const;
    const safeDepth = validDepths.includes(input.depth as any)
      ? (input.depth as 'low' | 'medium' | 'deep')
      : 'low';

    const sanitized = await mapToMindMapData(result.data, safeDepth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateYouTubeMindMapAction:', error);
    return { data: null, error: 'Failed to initiate YouTube mind map generation.' };
  }
}

export async function analyzeImageContentAction(
  input: AnalyzeImageContentInput,
  options: AIActionOptions = {}
): Promise<{ data: AnalyzeImageContentOutput | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);
    const result = await analyzeImageContent({ ...input, ...options, apiKey: effectiveApiKey });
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
    const effectiveApiKey = await resolveApiKey(options);

    // 1. Extract content from the website
    const extractionResult = await extractWebsiteContent(input.url);
    if (!extractionResult.success || !extractionResult.textContent) {
      return { data: null, error: extractionResult.error || 'Failed to extract content from the website.' };
    }

    const rawDepth = input.depth || 'auto';
    const depth = (rawDepth === 'auto')
      ? await resolveDepthFast(extractionResult.title || input.url)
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
      apiKey: effectiveApiKey,
      ...options,
    });

    if (!result) return { data: null, error: 'AI failed to process website content.' };

    // 4. Sanitize and format the output
    const sanitized = await mapToMindMapData(result, depth);
    sanitized.aiPersona = input.persona as string || 'Teacher';
    
    // Attach source metadata
    sanitized.sourceUrl = input.url;
    sanitized.sourceType = 'website';

    return { data: sanitized, error: null };
  } catch (error) {
    console.error('Error in generateMindMapFromWebsiteAction:', error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      data: null,
      error: `Failed to generate mind map from website: ${errorMessage}`,
    };
  }
}

export async function generateComparisonMapAction(
  input: GenerateComparisonMapInput & { useSearch?: boolean; images?: { inlineData: { mimeType: string; data: string } }[] },
  options: { apiKey?: string; provider?: AIProvider; userId?: string; model?: string } = {}
): Promise<{ data: CompareMindMapData | null; error: string | null }> {

  if (!input.topic1 || !input.topic2) {
    return { data: null, error: 'Both topics are required for comparison.' };
  }

  if (input.topic1.trim().toLowerCase() === input.topic2.trim().toLowerCase()) {
    return { data: null, error: 'Topics must be different to generate a comparison.' };
  }

  try {
    const effectiveApiKey = await resolveApiKey(options);
    const rawDepth = input.depth || 'low';

    // ⚡ Cache check to avoid redundant expensive AI calls
    const cacheKey = `compare-${input.topic1}-${input.topic2}-${rawDepth}-${input.persona || 'teacher'}-${effectiveApiKey || 'default'}`;
    const cached = apiCache.get(cacheKey) as CompareMindMapData | undefined;
    if (cached) {
      console.log(`⚡ [Cache Hit] Found cached comparison map for: "${input.topic1}" vs "${input.topic2}"`);
      return { data: cached, error: null };
    }

    let searchContextA = null;
    let searchContextB = null;

    // Generate search contexts for both topics if requested
    if (input.useSearch) {
      console.log(`🔍 Search enabled for comparison: "${input.topic1}" vs "${input.topic2}"`);

      // Execute searches in parallel for better performance
      const [searchResultA, searchResultB] = await Promise.all([
        generateSearchContext({
          query: input.topic1,
          depth: input.depth === 'deep' ? 'deep' : 'basic',
          apiKey: effectiveApiKey,
          provider: options.provider,
        }),
        generateSearchContext({
          query: input.topic2,
          depth: input.depth === 'deep' ? 'deep' : 'basic',
          apiKey: effectiveApiKey,
          provider: options.provider,
        }),
      ]);

      if (searchResultA.data) {
        searchContextA = searchResultA.data;
        console.log(`✅ Search context A retrieved: ${searchContextA.sources.length} sources`);
      } else {
        console.warn(`⚠️ Search A failed: ${searchResultA.error}`);
      }

      if (searchResultB.data) {
        searchContextB = searchResultB.data;
        console.log(`✅ Search context B retrieved: ${searchContextB.sources.length} sources`);
      } else {
        console.warn(`⚠️ Search B failed: ${searchResultB.error}`);
      }
    }

    const result = await generateComparisonMapV2({
      ...input,
      searchContextA,
      searchContextB,
      ...options,
      apiKey: effectiveApiKey
    });

    if (!result) return { data: null, error: 'AI failed to generate comparison.' };

    const sanitized = await mapToMindMapData(result, input.depth || 'low');
    sanitized.aiPersona = input.persona as string || 'Teacher';
    // Note: XP for MAP_COMPARE is awarded client-side via awardXP() to avoid double-counting

    // Attach search metadata if search was used
    if (searchContextA || searchContextB) {
      // Store search sources in the mind map data
      // We'll use a combined array for now, could be separated in the future
      const allSources = [
        ...(searchContextA?.sources || []),
        ...(searchContextB?.sources || []),
      ];
      if (allSources.length > 0) {
        sanitized.searchSources = allSources;
        sanitized.searchTimestamp = searchContextA?.timestamp || searchContextB?.timestamp || new Date().toISOString();
      }
    }

    apiCache.set(cacheKey, sanitized as CompareMindMapData);
    return { data: sanitized as CompareMindMapData, error: null };
  } catch (error) {
    console.error('Error in generateComparisonMapAction:', error);
    const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
    return {
      data: null,
      error: `Failed to generate comparison map: ${errorMessage}`,
    };
  }
}