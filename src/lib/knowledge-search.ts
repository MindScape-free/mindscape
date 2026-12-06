/**
 * MindScape Knowledge Base Full-Text Search Engine
 *
 * Implements deterministic PostgreSQL Full-Text Search (FTS) over
 * canonical MindScape knowledge:
 * - User's private mindmaps
 * - User's concepts
 * - Public/community mindmaps
 *
 * Search ranking: Cover-density ranking (ts_rank_cd) with weighted fields:
 * - Weight 'A': Titles and Concept Names
 * - Weight 'B': Canonical keys, aliases, summaries
 * - Weight 'C': Persona, descriptions
 */

import { SupabaseClient } from '@supabase/supabase-js';

export type KnowledgeItemType = 'map' | 'concept' | 'public_map' | 'source';
export type KnowledgeSearchScope = 'all' | 'maps' | 'concepts' | 'sources' | 'public';

export interface KnowledgeSearchItem {
  id: string;
  type: KnowledgeItemType;
  title: string;
  snippet: string;
  domain: string;
  isPublic: boolean;
  rank: number;
  createdAt: string;
}

export interface KnowledgeSearchOptions {
  scope?: KnowledgeSearchScope;
  limit?: number;
  offset?: number;
}

export const MAX_SEARCH_QUERY_LENGTH = 200;
export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 100;

/**
 * Searches the user's knowledge base using PostgreSQL FTS.
 * Respects strict user isolation: private maps & concepts require auth.uid().
 */
export async function searchKnowledge(
  supabase: SupabaseClient,
  query: string,
  options: KnowledgeSearchOptions = {}
): Promise<KnowledgeSearchItem[]> {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return [];

  if (cleanQuery.length > MAX_SEARCH_QUERY_LENGTH) {
    throw new Error(`Search query exceeds maximum length of ${MAX_SEARCH_QUERY_LENGTH} characters`);
  }

  const limit = Math.min(Math.max(1, options.limit || DEFAULT_SEARCH_LIMIT), MAX_SEARCH_LIMIT);
  const offset = Math.max(0, options.offset || 0);
  const scope = options.scope || 'all';

  const { data, error } = await supabase.rpc('search_knowledge_base', {
    p_query: cleanQuery,
    p_scope: scope,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    console.error('[knowledge-search] search_knowledge_base RPC failed:', error);
    throw new Error(error.message || 'Search execution failed');
  }

  if (!Array.isArray(data)) {
    return [];
  }

  return data.map((row: any) => ({
    id: row.item_id,
    type: row.item_type as KnowledgeItemType,
    title: row.title || 'Untitled',
    snippet: row.snippet || '',
    domain: row.domain || 'general',
    isPublic: Boolean(row.is_public),
    rank: typeof row.rank === 'number' ? row.rank : 0,
    createdAt: row.created_at || new Date().toISOString(),
  }));
}
