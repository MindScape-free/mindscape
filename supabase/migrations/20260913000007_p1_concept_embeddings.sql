-- ─── Phase 8: Semantic Vector Index (concept_embeddings) ──────────────────────
-- Implements the semantic vector retrieval and hybrid search layer.
--
-- Core Invariants:
-- 1. Embeddings are an ACCELERATED RETRIEVAL INDEX, not an independent source of truth.
-- 2. Embeddings NEVER replace canonical mind map content, node identity, concepts,
--    source provenance, learning events, mastery projections, or review schedules.
-- 3. Dedicated table concept_embeddings keeps the core concepts table lean and avoids memory bloat.
-- 4. Single active representation: exactly one embedding row per concept (concept_id PK).
-- 5. Cache identity incorporates content_hash + model + dimensions to trigger re-embedding on model change.
-- 6. Hybrid search contract mathematically normalizes lexical FTS rank against max candidate rank.
-- 7. Zero-weight inputs are explicitly rejected with an exception.
-- 8. If query embedding is NULL, hybrid search degrades smoothly to pure PostgreSQL FTS.
-- 9. Strict tenant isolation: users can only search their own non-deleted concepts.
-- 10. Direct client writes are blocked by RLS (SELECT only for authenticated owners).

-- 1. Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Create concept_embeddings Table
CREATE TABLE IF NOT EXISTS public.concept_embeddings (
    concept_id UUID PRIMARY KEY REFERENCES public.concepts(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    embedding vector(1536) NOT NULL,
    model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
    dimensions INTEGER NOT NULL DEFAULT 1536,
    content_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- User isolation index
CREATE INDEX IF NOT EXISTS idx_concept_embeddings_user_id 
    ON public.concept_embeddings(user_id);

-- HNSW Vector Cosine Index for fast approximate nearest neighbor search
CREATE INDEX IF NOT EXISTS idx_concept_embeddings_hnsw 
    ON public.concept_embeddings 
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- 3. Row Level Security
ALTER TABLE public.concept_embeddings ENABLE ROW LEVEL SECURITY;

-- Service role policy: full access
DROP POLICY IF EXISTS "service_role full access on concept_embeddings" ON public.concept_embeddings;
CREATE POLICY "service_role full access on concept_embeddings"
    ON public.concept_embeddings
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated users: SELECT only (embeddings are managed exclusively by secure server functions)
DROP POLICY IF EXISTS "Users can view their own concept embeddings" ON public.concept_embeddings;
CREATE POLICY "Users can view their own concept embeddings"
    ON public.concept_embeddings
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Direct client INSERT / UPDATE / DELETE are forbidden (no policies for authenticated users).


-- 4. Semantic Search RPC: match_user_concepts
-- Finds concepts closest in cosine similarity to the query embedding.
CREATE OR REPLACE FUNCTION public.match_user_concepts(
    p_user_id UUID,
    p_query_embedding vector(1536),
    p_match_threshold DOUBLE PRECISION DEFAULT 0.5,
    p_match_count INTEGER DEFAULT 10
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    description TEXT,
    similarity DOUBLE PRECISION
) AS $$
BEGIN
    -- Security verification: Caller must own p_user_id or be service_role
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested concept embeddings';
    END IF;

    RETURN QUERY
    SELECT
        c.id AS concept_id,
        c.name AS concept_name,
        c.canonical_key,
        c.domain,
        c.description,
        GREATEST(0.0, LEAST(1.0, 1.0 - (ce.embedding <=> p_query_embedding))) AS similarity
    FROM public.concept_embeddings ce
    JOIN public.concepts c ON c.id = ce.concept_id AND c.user_id = p_user_id
    WHERE ce.user_id = p_user_id
      AND c.status != 'deleted'
      AND (1.0 - (ce.embedding <=> p_query_embedding)) >= p_match_threshold
    ORDER BY ce.embedding <=> p_query_embedding ASC
    LIMIT GREATEST(1, coalesce(p_match_count, 10));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;


-- 5. Hybrid Search RPC: hybrid_search_user_concepts
-- Fuses lexical full-text search (Phase 5) and semantic vector search.
-- Mathematically normalizes FTS rank and enforces non-negative weights.
CREATE OR REPLACE FUNCTION public.hybrid_search_user_concepts(
    p_user_id UUID,
    p_query TEXT,
    p_query_embedding vector(1536) DEFAULT NULL,
    p_limit INTEGER DEFAULT 10,
    p_fts_weight DOUBLE PRECISION DEFAULT 0.5,
    p_vector_weight DOUBLE PRECISION DEFAULT 0.5
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    description TEXT,
    fts_rank REAL,
    similarity DOUBLE PRECISION,
    combined_score DOUBLE PRECISION
) AS $$
DECLARE
    v_clean_query TEXT;
    v_tsquery tsquery;
    v_total_weight DOUBLE PRECISION;
BEGIN
    -- Security verification
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested search scope';
    END IF;

    -- Weight validation: non-negative and non-zero sum
    IF p_fts_weight < 0.0 OR p_vector_weight < 0.0 OR (p_fts_weight + p_vector_weight) <= 0.0 THEN
        RAISE EXCEPTION 'Invalid search weights: weights must be non-negative and sum to greater than 0';
    END IF;

    v_total_weight := p_fts_weight + p_vector_weight;
    v_clean_query := trim(coalesce(p_query, ''));

    -- Prepare FTS query if text provided
    IF length(v_clean_query) > 0 THEN
        v_tsquery := plainto_tsquery('english', v_clean_query);
    ELSE
        v_tsquery := NULL;
    END IF;

    -- Candidate CTE: matches either via FTS or vector similarity
    RETURN QUERY
    WITH candidate_pool AS (
        SELECT
            c.id AS cid,
            c.name AS cname,
            c.canonical_key AS ckey,
            c.domain AS cdomain,
            c.description AS cdesc,
            CASE
                WHEN v_tsquery IS NOT NULL AND c.fts @@ v_tsquery THEN ts_rank_cd(c.fts, v_tsquery)
                ELSE 0.0::REAL
            END AS raw_fts_rank,
            CASE
                WHEN p_query_embedding IS NOT NULL AND ce.embedding IS NOT NULL THEN
                    GREATEST(0.0, LEAST(1.0, 1.0 - (ce.embedding <=> p_query_embedding)))
                ELSE 0.0::DOUBLE PRECISION
            END AS raw_similarity
        FROM public.concepts c
        LEFT JOIN public.concept_embeddings ce ON ce.concept_id = c.id AND ce.user_id = p_user_id
        WHERE c.user_id = p_user_id
          AND c.status != 'deleted'
          AND (
              (v_tsquery IS NOT NULL AND c.fts @@ v_tsquery)
              OR (p_query_embedding IS NOT NULL AND ce.embedding IS NOT NULL AND (1.0 - (ce.embedding <=> p_query_embedding)) >= 0.3)
              OR (v_tsquery IS NULL AND p_query_embedding IS NULL)
          )
    ),
    stats AS (
        SELECT COALESCE(MAX(raw_fts_rank), 0.0::REAL) AS max_fts FROM candidate_pool
    )
    SELECT
        cp.cid AS concept_id,
        cp.cname AS concept_name,
        cp.ckey AS canonical_key,
        cp.cdomain AS domain,
        cp.cdesc AS description,
        cp.raw_fts_rank AS fts_rank,
        cp.raw_similarity AS similarity,
        CASE
            -- Pure FTS fallback when no embedding is provided
            WHEN p_query_embedding IS NULL THEN
                CASE WHEN s.max_fts > 0 THEN (cp.raw_fts_rank / s.max_fts)::DOUBLE PRECISION ELSE 0.0::DOUBLE PRECISION END
            -- Pure Vector search when query text is empty
            WHEN length(v_clean_query) = 0 THEN
                cp.raw_similarity
            -- Blended hybrid score
            ELSE
                (
                    p_fts_weight * (CASE WHEN s.max_fts > 0 THEN (cp.raw_fts_rank / s.max_fts) ELSE 0.0 END)
                    + p_vector_weight * cp.raw_similarity
                ) / v_total_weight
        END AS combined_score
    FROM candidate_pool cp
    CROSS JOIN stats s
    ORDER BY combined_score DESC
    LIMIT GREATEST(1, coalesce(p_limit, 10));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
