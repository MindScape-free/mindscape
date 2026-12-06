/**
 * MindScape Embedding Engine (Phase 8: Embeddings & pgvector)
 *
 * Implements the semantic vector retrieval and hybrid search layer.
 *
 * Core Invariants:
 * 1. Embeddings are an ACCELERATED RETRIEVAL INDEX, not an independent source of truth.
 * 2. Embeddings NEVER replace canonical mind map content, node identity, concepts,
 *    source provenance, learning events, mastery projections, or review schedules.
 * 3. Dedicated table concept_embeddings keeps the core concepts table lean and avoids memory bloat.
 * 4. Single active representation: exactly one embedding row per concept (concept_id PK).
 * 5. Cache identity incorporates content_hash + model + dimensions to trigger re-embedding on model change.
 * 6. Hybrid search contract mathematically normalizes lexical FTS rank against max candidate rank.
 * 7. Zero-weight inputs are explicitly rejected with an exception.
 * 8. If query embedding is NULL, hybrid search degrades smoothly to pure PostgreSQL FTS.
 * 9. Strict tenant isolation: users can only search their own non-deleted concepts.
 * 10. Direct client writes are blocked by RLS (SELECT only for authenticated owners).
 * 11. Decoupled save path: embedding computation never blocks canvas save or user interaction.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';

export const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
export const DEFAULT_EMBEDDING_DIMENSIONS = 1536;
export const SUPPORTED_DIMENSIONS = 1536;

export interface ConceptEmbeddingRecord {
  conceptId: string;
  userId: string;
  embedding?: number[] | string;
  model: string;
  dimensions: number;
  contentHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface SemanticMatchResult {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  description: string;
  similarity: number;
}

export interface HybridSearchResult {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  description: string;
  ftsRank: number;
  similarity: number;
  combinedScore: number;
}

/**
 * Computes SHA-256 hash of concept semantic content.
 */
export function computeConceptContentHash(name: string, domain = '', description = ''): string {
  const payload = `${(name || '').trim()}\n${(domain || '').trim()}\n${(description || '').trim()}`;
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Computes comprehensive cache identity key incorporating content_hash, model, dimensions, and version.
 */
export function computeEmbeddingCacheKey(
  model: string,
  dimensions: number,
  contentHash: string,
  version = 1
): string {
  const payload = `${model}\n${dimensions}\n${contentHash}\nv${version}`;
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Cache Hit Invariant:
 * Returns true if and only if existing record matches contentHash, model, AND dimensions.
 * Changing model or dimensions immediately returns false, triggering re-embedding.
 */
export function isEmbeddingCached(
  existing: ConceptEmbeddingRecord | null | undefined,
  contentHash: string,
  model = DEFAULT_EMBEDDING_MODEL,
  dimensions = DEFAULT_EMBEDDING_DIMENSIONS
): boolean {
  if (!existing) return false;
  return (
    existing.contentHash === contentHash &&
    existing.model === model &&
    existing.dimensions === dimensions
  );
}

/**
 * Test-only deterministic unit vector generator.
 * Generates an L2-normalized 1536-dimensional float vector derived from text.
 * Strictly used for testing plumbing, dimensions, normalization, and RPC wiring offline.
 * Rejects any non-1536 dimension request.
 */
export function generateMockEmbedding(
  text: string,
  dimensions = DEFAULT_EMBEDDING_DIMENSIONS
): number[] {
  if (dimensions !== SUPPORTED_DIMENSIONS) {
    throw new Error(
      `Unsupported embedding dimensions: ${dimensions}. Phase 8 strictly supports ${SUPPORTED_DIMENSIONS} dimensions only.`
    );
  }

  const vector: number[] = new Array(dimensions);
  let seed = 0;
  for (let i = 0; i < text.length; i++) {
    seed = (seed * 31 + text.charCodeAt(i)) >>> 0;
  }

  let sumSquares = 0.0;
  for (let i = 0; i < dimensions; i++) {
    // Simple pseudo-random LCG based on seed and index
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const val = (seed / 4294967296.0) * 2.0 - 1.0;
    vector[i] = val;
    sumSquares += val * val;
  }

  // L2-normalize so Euclidean norm is exactly 1.0
  const norm = Math.sqrt(sumSquares) || 1.0;
  for (let i = 0; i < dimensions; i++) {
    vector[i] = Math.round((vector[i] / norm) * 100000) / 100000;
  }

  return vector;
}

/**
 * Generates vector embedding for text.
 * Production Contract:
 * - When real provider succeeds -> returns real embedding vector.
 * - When provider fails or is unavailable -> returns null (NEVER silently persists mock embeddings).
 * - Testing: mock embeddings must be explicitly requested via options.mock === true.
 * - Dimensions: strictly validates that dimensions === 1536.
 */
export async function generateEmbedding(
  text: string,
  options?: {
    model?: string;
    dimensions?: number;
    mock?: boolean;
    apiKey?: string;
  }
): Promise<number[] | null> {
  const model = options?.model || DEFAULT_EMBEDDING_MODEL;
  const dimensions = options?.dimensions || DEFAULT_EMBEDDING_DIMENSIONS;

  // Blocker 1: Invariant check - Phase 8 strictly supports 1536 dimensions
  if (dimensions !== SUPPORTED_DIMENSIONS) {
    throw new Error(
      `Unsupported embedding dimensions: ${dimensions}. Phase 8 strictly supports ${SUPPORTED_DIMENSIONS} dimensions only. Dimension migrations require a dedicated schema version.`
    );
  }

  // Blocker 2: Mock embeddings are strictly quarantined to explicit test invocation (mock === true)
  if (options?.mock === true) {
    return generateMockEmbedding(text, dimensions);
  }

  const apiKey = options?.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.warn(
      '[embedding-engine] No embedding API key configured. Skipping embedding generation to preserve index purity.'
    );
    return null;
  }

  try {
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        input: text,
        model,
        dimensions,
      }),
    });

    if (!response.ok) {
      console.warn(
        `[embedding-engine] Provider returned ${response.status} ${response.statusText}. Skipping embedding generation.`
      );
      return null;
    }

    const json = await response.json();
    if (json.data && json.data.length > 0 && json.data[0].embedding) {
      return json.data[0].embedding;
    }
    console.warn('[embedding-engine] Unexpected provider response structure. Skipping embedding generation.');
    return null;
  } catch (err) {
    console.warn('[embedding-engine] Embedding provider call failed; skipping embedding generation to avoid index contamination:', err);
    return null;
  }
}

/**
 * Synchronizes embedding for a single concept.
 * Checks cache identity (content_hash + model + dimensions); skips generation if unchanged.
 * Asynchronous and decoupled: never throws unhandled errors to avoid blocking callers.
 */
export async function syncConceptEmbedding(
  supabase: SupabaseClient,
  userId: string,
  concept: {
    id: string;
    name: string;
    domain?: string | null;
    description?: string | null;
  },
  options?: {
    model?: string;
    dimensions?: number;
    force?: boolean;
    mock?: boolean;
  }
): Promise<ConceptEmbeddingRecord | null> {
  if (!supabase || !userId || !concept || !concept.id) return null;

  const model = options?.model || DEFAULT_EMBEDDING_MODEL;
  const dimensions = options?.dimensions || DEFAULT_EMBEDDING_DIMENSIONS;
  const contentHash = computeConceptContentHash(
    concept.name,
    concept.domain || '',
    concept.description || ''
  );

  try {
    // 1. Check existing record
    if (!options?.force) {
      const { data: existing } = await supabase
        .from('concept_embeddings')
        .select('concept_id, user_id, model, dimensions, content_hash, created_at, updated_at')
        .eq('concept_id', concept.id)
        .eq('user_id', userId)
        .maybeSingle();

      if (existing) {
        const record: ConceptEmbeddingRecord = {
          conceptId: existing.concept_id,
          userId: existing.user_id,
          model: existing.model,
          dimensions: existing.dimensions,
          contentHash: existing.content_hash,
          createdAt: existing.created_at,
          updatedAt: existing.updated_at,
        };

        if (isEmbeddingCached(record, contentHash, model, dimensions)) {
          // Cache hit: unchanged content, model, and dimensions
          return record;
        }
      }
    }

    // 2. Generate embedding over text payload
    const textToEmbed = `${concept.name}\n${concept.domain || ''}\n${concept.description || ''}`;
    const embeddingVector = await generateEmbedding(textToEmbed, {
      model,
      dimensions,
      mock: options?.mock,
    });

    // Blocker 2: If provider failed or returned null, do NOT persist mock embeddings
    if (!embeddingVector) {
      console.warn(
        `[embedding-engine] No embedding vector generated for concept ${concept.id}; skipping persistence to preserve index purity.`
      );
      return null;
    }

    const vectorString = `[${embeddingVector.join(',')}]`;

    // 3. Upsert into concept_embeddings (Option A: single active representation per concept)
    const { data: upserted, error: upsertError } = await supabase
      .from('concept_embeddings')
      .upsert(
        {
          concept_id: concept.id,
          user_id: userId,
          embedding: vectorString,
          model,
          dimensions,
          content_hash: contentHash,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'concept_id' }
      )
      .select('concept_id, user_id, model, dimensions, content_hash, created_at, updated_at')
      .single();

    if (upsertError) {
      console.warn('[embedding-engine] Failed to upsert concept embedding:', upsertError);
      return null;
    }

    return {
      conceptId: upserted.concept_id,
      userId: upserted.user_id,
      model: upserted.model,
      dimensions: upserted.dimensions,
      contentHash: upserted.content_hash,
      createdAt: upserted.created_at,
      updatedAt: upserted.updated_at,
    };
  } catch (err) {
    console.warn('[embedding-engine] syncConceptEmbedding error:', err);
    return null;
  }
}

/**
 * Searches concepts semantically using cosine similarity via match_user_concepts RPC.
 */
export async function searchConceptsSemantic(
  supabase: SupabaseClient,
  userId: string,
  queryEmbedding: number[],
  options?: {
    threshold?: number;
    limit?: number;
  }
): Promise<SemanticMatchResult[]> {
  if (!supabase || !userId || !queryEmbedding || typeof supabase.rpc !== 'function') return [];

  if (queryEmbedding.length !== SUPPORTED_DIMENSIONS) {
    console.warn(
      `[embedding-engine] Query embedding dimension mismatch: got ${queryEmbedding.length}, expected ${SUPPORTED_DIMENSIONS}`
    );
    return [];
  }

  try {
    const vectorString = `[${queryEmbedding.join(',')}]`;
    const { data, error } = await supabase.rpc('match_user_concepts', {
      p_user_id: userId,
      p_query_embedding: vectorString,
      p_match_threshold: options?.threshold ?? 0.5,
      p_match_count: options?.limit ?? 10,
    });

    if (error) {
      console.warn('[embedding-engine] match_user_concepts RPC error:', error);
      return [];
    }

    return (data || []).map((row: any) => ({
      conceptId: row.concept_id,
      conceptName: row.concept_name,
      canonicalKey: row.canonical_key,
      domain: row.domain,
      description: row.description,
      similarity: row.similarity,
    }));
  } catch (err) {
    console.warn('[embedding-engine] searchConceptsSemantic error:', err);
    return [];
  }
}

/**
 * Performs hybrid search combining lexical PostgreSQL FTS and vector cosine similarity.
 * Smoothly degrades to pure FTS if queryEmbedding is null or invalid.
 */
export async function searchConceptsHybrid(
  supabase: SupabaseClient,
  userId: string,
  queryText: string,
  queryEmbedding?: number[] | null,
  options?: {
    limit?: number;
    ftsWeight?: number;
    vectorWeight?: number;
  }
): Promise<HybridSearchResult[]> {
  if (!supabase || !userId || typeof supabase.rpc !== 'function') return [];

  const ftsWeight = options?.ftsWeight ?? 0.5;
  const vectorWeight = options?.vectorWeight ?? 0.5;

  if (ftsWeight < 0 || vectorWeight < 0 || ftsWeight + vectorWeight <= 0) {
    throw new Error('Invalid search weights: weights must be non-negative and sum to greater than 0');
  }

  // Dimension validation: if provided query embedding has mismatched dimensions, gracefully degrade to pure FTS
  let validatedEmbedding = queryEmbedding;
  if (validatedEmbedding && validatedEmbedding.length !== SUPPORTED_DIMENSIONS) {
    console.warn(
      `[embedding-engine] Hybrid search query embedding dimension mismatch: got ${validatedEmbedding.length}, expected ${SUPPORTED_DIMENSIONS}. Gracefully degrading to pure FTS.`
    );
    validatedEmbedding = null;
  }

  try {
    const vectorString = validatedEmbedding ? `[${validatedEmbedding.join(',')}]` : undefined;

    const { data, error } = await supabase.rpc('hybrid_search_user_concepts', {
      p_user_id: userId,
      p_query: queryText,
      p_query_embedding: vectorString,
      p_limit: options?.limit ?? 10,
      p_fts_weight: ftsWeight,
      p_vector_weight: vectorWeight,
    });

    if (error) {
      console.warn('[embedding-engine] hybrid_search_user_concepts RPC error:', error);
      return [];
    }

    return (data || []).map((row: any) => ({
      conceptId: row.concept_id,
      conceptName: row.concept_name,
      canonicalKey: row.canonical_key,
      domain: row.domain,
      description: row.description,
      ftsRank: row.fts_rank,
      similarity: row.similarity,
      combinedScore: row.combined_score,
    }));
  } catch (err) {
    if (err instanceof Error && err.message.includes('Invalid search weights')) {
      throw err;
    }
    console.warn('[embedding-engine] searchConceptsHybrid error:', err);
    return [];
  }
}

/**
 * Asynchronous, best-effort non-blocking background batch indexing of concept embeddings.
 *
 * Architectural Semantics & Boundaries (Phase 8 Gate I Verification 3):
 * 1. Non-blocking: never blocks canvas save or user interaction.
 * 2. Best-effort async: executes in memory on the current process context.
 * 3. Not a durable job queue: durable queueing with persistent retries is explicitly deferred
 *    to future architectural phases.
 * 4. Failure safety: errors are swallowed and logged without throwing uncaught exceptions to callers.
 */
export async function queueConceptEmbeddingsBatch(
  supabase: SupabaseClient,
  userId: string,
  concepts: Array<{
    id: string;
    name: string;
    domain?: string | null;
    description?: string | null;
  }>,
  options?: { mock?: boolean }
): Promise<void> {
  if (!supabase || !userId || !concepts || concepts.length === 0) return;

  // Process in background without awaiting in caller's critical path (best-effort async)
  Promise.resolve().then(async () => {
    for (const concept of concepts) {
      try {
        await syncConceptEmbedding(supabase, userId, concept, options);
      } catch (err) {
        // Log failure without interrupting batch or caller
        console.warn(`[embedding-engine] Best-effort background embedding failed for concept ${concept.id}:`, err);
      }
    }
  });
}
