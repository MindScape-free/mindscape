'use server';

import { createClient } from '@/lib/server';
import { requireAuth } from '@/lib/require-auth';
import { rateLimit } from '@/lib/rate-limit';
import {
  searchKnowledge,
  KnowledgeSearchItem,
  KnowledgeSearchOptions,
  MAX_SEARCH_QUERY_LENGTH,
} from '@/lib/knowledge-search';

export async function searchUserKnowledge(
  query: string,
  options: KnowledgeSearchOptions = {}
): Promise<{ data: KnowledgeSearchItem[] | null; error: string | null }> {
  try {
    // 1. Authenticate caller
    const userId = await requireAuth();

    // 2. Stateless PostgreSQL rate limiting
    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return {
        data: null,
        error: 'Too many search requests. Please wait a moment before searching again.',
      };
    }

    // 3. Input validation
    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      return { data: [], error: null };
    }

    const trimmed = query.trim();
    if (trimmed.length > MAX_SEARCH_QUERY_LENGTH) {
      return {
        data: null,
        error: `Search query exceeds maximum length of ${MAX_SEARCH_QUERY_LENGTH} characters`,
      };
    }

    // 4. Server-scoped Supabase client
    const supabase = await createClient();

    // 5. Execute search
    const results = await searchKnowledge(supabase, trimmed, options);

    return {
      data: results,
      error: null,
    };
  } catch (error: any) {
    console.error('[searchUserKnowledge] action failed:', error);
    return {
      data: null,
      error: error.message || 'Failed to execute knowledge search',
    };
  }
}
