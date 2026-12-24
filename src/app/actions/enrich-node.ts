'use server';

import { resolveApiKey, type AIActionOptions } from '@/server/ai/resolve-api-key';
import { apiCache, toSafeActionError } from './core';
import { enrichNodeExplanation, NodeEnrichmentOutput } from '@/ai/flows/enrich-node-explanation';

export async function enrichNodeAction(
  input: { nodeName: string; nodeDescription: string; mainTopic: string },
  options: AIActionOptions = {}
): Promise<{ data: NodeEnrichmentOutput | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    const cacheKey = `enrich_v2_${input.nodeName}_${input.mainTopic}`;
    const cached = apiCache.get(cacheKey) as NodeEnrichmentOutput | undefined;
    if (cached) {
      console.log(`⚡ Returning cached enrichment for: ${input.nodeName}`);
      return { data: cached, error: null };
    }

    const result = await enrichNodeExplanation({
      ...input,
      apiKey: effectiveApiKey,
      provider: options.provider,
    });

    // Cache for 2 hours
    apiCache.set(cacheKey, result, 2 * 60 * 60 * 1000);

    return { data: result, error: null };
  } catch (error) {
    console.error('Error in enrichNodeAction:', error);
    return {
      data: null,
      error: toSafeActionError(error, 'Failed to enrich node.'),
    };
  }
}