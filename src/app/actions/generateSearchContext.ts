'use server';

import { executeGoogleSearch } from '@/ai/search/google-search';
import { normalizeSearchResults, filterAuthoritativeSources } from '@/ai/search/search-normalizer';
import { SearchContext, SearchRequestSchema } from '@/ai/search/search-schema';
import { AIProvider } from '@/ai/client-dispatcher';

import { requireAuth } from '@/lib/require-auth';
import { rateLimit } from '@/lib/rate-limit';

/**
 * Server action to generate search context for a given query
 * 
 * This action:
 * 1. Authenticates caller
 * 2. Enforces per-user rate limiting
 * 3. Validates input parameters & max length
 * 4. Executes search via authoritative providers
 * 5. Normalizes and filters results
 * 
 * @param params - Search parameters
 * @returns Object with search context data or error message
 */
export async function generateSearchContext(params: {
    query: string;
    depth?: 'basic' | 'deep';
    maxResults?: number;
    apiKey?: string;
    provider?: AIProvider;
}): Promise<{ data: SearchContext | null; error: string | null }> {

    console.log(`🔍 [generateSearchContext] Starting search for: "${params?.query?.slice?.(0, 50)}"`);

    try {
        // P0 SECURITY: Require authenticated user session
        const userId = await requireAuth();

        // P0 SECURITY: Rate limit per authenticated user (shared Postgres state)
        const rateCheck = await rateLimit(userId, 'ai');
        if (!rateCheck.success) {
            return {
                data: null,
                error: 'Too many search requests. Please wait a moment before searching again.',
            };
        }

        // P0 SECURITY: Enforce maximum query length to prevent prompt exhaustion
        if (!params?.query || typeof params.query !== 'string' || params.query.trim().length === 0) {
            return { data: null, error: 'Search query is required' };
        }
        if (params.query.length > 500) {
            return { data: null, error: 'Search query exceeds maximum length of 500 characters' };
        }

        // Validate input schema
        const validatedParams = SearchRequestSchema.parse({
            query: params.query.trim(),
            depth: params.depth || 'basic',
            maxResults: Math.min(params.maxResults || 5, 10),
        });

        // Execute search
        const rawResults = await executeGoogleSearch({
            ...validatedParams,
            apiKey: params.apiKey,
        });

        // Normalize results
        let searchContext = normalizeSearchResults(rawResults, validatedParams.query);

        // Filter and prioritize authoritative sources
        if (searchContext.sources.length > 0) {
            searchContext.sources = filterAuthoritativeSources(searchContext.sources);
        }

        console.log(`✅ [generateSearchContext] Search completed: ${searchContext.sources.length} sources`);

        return {
            data: searchContext,
            error: null,
        };

    } catch (error: any) {
        console.error('❌ [generateSearchContext] Search failed:', error);

        // Return graceful error - don't fail the entire generation
        return {
            data: null,
            error: error.message || 'Search failed',
        };
    }
}
