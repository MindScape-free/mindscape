-- Migration: 20261002000004_knowledge_fts.sql
-- Layer 4 Phase 1: Native PostgreSQL Full-Text Search (FTS) Foundation
-- Implements deterministic, weighted FTS across user knowledge (maps, concepts, public content).

-- 1. Add fts tsvector column to mindmaps
ALTER TABLE public.mindmaps ADD COLUMN IF NOT EXISTS fts tsvector;

-- 2. Trigger function to compute weighted tsvector on INSERT / UPDATE for mindmaps
CREATE OR REPLACE FUNCTION public.mindmaps_generate_fts()
RETURNS trigger AS $$
BEGIN
    NEW.fts :=
        setweight(to_tsvector('english', coalesce(NEW.topic, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(NEW.summary, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(NEW.ai_persona, '')), 'C');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Attach trigger to mindmaps
DROP TRIGGER IF EXISTS trigger_mindmaps_fts_update ON public.mindmaps;
CREATE TRIGGER trigger_mindmaps_fts_update
    BEFORE INSERT OR UPDATE OF topic, summary, ai_persona
    ON public.mindmaps
    FOR EACH ROW
    EXECUTE FUNCTION public.mindmaps_generate_fts();

-- 4. Backfill existing mindmaps
UPDATE public.mindmaps SET fts =
    setweight(to_tsvector('english', coalesce(topic, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(ai_persona, '')), 'C')
WHERE fts IS NULL;

-- 5. GIN Index on mindmaps.fts
CREATE INDEX IF NOT EXISTS idx_mindmaps_fts ON public.mindmaps USING gin(fts);

-- 6. Unified Knowledge Base Full-Text Search RPC
-- Respects strict multi-tenant RLS:
-- - Private mindmaps & concepts visible ONLY to auth.uid()
-- - Public mindmaps visible to everyone
-- - Deterministic ranking via ts_rank_cd with weighted field matching
-- - Paginated and bounded
CREATE OR REPLACE FUNCTION public.search_knowledge_base(
    p_query TEXT,
    p_scope TEXT DEFAULT 'all', -- 'all', 'maps', 'concepts', 'public'
    p_limit INTEGER DEFAULT 20,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    item_id UUID,
    item_type TEXT,
    title TEXT,
    snippet TEXT,
    domain TEXT,
    is_public BOOLEAN,
    rank REAL,
    created_at TIMESTAMPTZ
) AS $$
DECLARE
    v_clean_query TEXT;
    v_parsed_query tsquery;
    v_uid UUID;
    v_limit INTEGER;
    v_offset INTEGER;
BEGIN
    v_uid := auth.uid();
    v_clean_query := trim(coalesce(p_query, ''));

    IF v_clean_query = '' THEN
        RETURN;
    END IF;

    -- Bounded limits
    v_limit := GREATEST(1, LEAST(coalesce(p_limit, 20), 100));
    v_offset := GREATEST(0, coalesce(p_offset, 0));

    -- Safe query parsing: websearch handles phrases, +, -, OR
    v_parsed_query := websearch_to_tsquery('english', v_clean_query);
    IF v_parsed_query IS NULL OR v_parsed_query = ''::tsquery THEN
        v_parsed_query := plainto_tsquery('english', v_clean_query);
    END IF;

    IF v_parsed_query IS NULL OR v_parsed_query = ''::tsquery THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH candidate_items AS (
        -- 1. User's Private Mindmaps (only if authenticated and scope includes maps)
        SELECT
            m.id AS c_item_id,
            'map'::TEXT AS c_item_type,
            m.topic AS c_title,
            substring(coalesce(m.summary, '') from 1 for 300) AS c_snippet,
            coalesce(m.mode, 'general') AS c_domain,
            false AS c_is_public,
            ts_rank_cd(m.fts, v_parsed_query) AS c_rank,
            m.created_at AS c_created_at
        FROM public.mindmaps m
        WHERE v_uid IS NOT NULL
          AND m.user_id = v_uid
          AND (m.is_public IS FALSE OR m.is_public IS NULL)
          AND p_scope IN ('all', 'maps')
          AND m.fts @@ v_parsed_query

        UNION ALL

        -- 2. User's Concepts (only if authenticated and scope includes concepts)
        SELECT
            c.id AS c_item_id,
            'concept'::TEXT AS c_item_type,
            c.name AS c_title,
            substring(coalesce(c.description, '') from 1 for 300) AS c_snippet,
            c.domain AS c_domain,
            false AS c_is_public,
            ts_rank_cd(c.fts, v_parsed_query) AS c_rank,
            c.created_at AS c_created_at
        FROM public.concepts c
        WHERE v_uid IS NOT NULL
          AND c.user_id = v_uid
          AND c.status != 'deleted'
          AND p_scope IN ('all', 'concepts')
          AND c.fts @@ v_parsed_query

        UNION ALL

        -- 3. Public Mindmaps (accessible to all, including unauthenticated users)
        SELECT
            pm.id AS c_item_id,
            'public_map'::TEXT AS c_item_type,
            pm.topic AS c_title,
            substring(coalesce(pm.summary, '') from 1 for 300) AS c_snippet,
            coalesce(pm.mode, 'general') AS c_domain,
            true AS c_is_public,
            ts_rank_cd(
                setweight(to_tsvector('english', coalesce(pm.topic, '')), 'A') ||
                setweight(to_tsvector('english', coalesce(pm.summary, '')), 'B'),
                v_parsed_query
            ) AS c_rank,
            pm.created_at AS c_created_at
        FROM public.mindmaps pm
        WHERE pm.is_public = true
          AND p_scope IN ('all', 'maps', 'public')
          AND (
              setweight(to_tsvector('english', coalesce(pm.topic, '')), 'A') ||
              setweight(to_tsvector('english', coalesce(pm.summary, '')), 'B')
          ) @@ v_parsed_query
    )
    SELECT
        candidate_items.c_item_id,
        candidate_items.c_item_type,
        candidate_items.c_title,
        candidate_items.c_snippet,
        candidate_items.c_domain,
        candidate_items.c_is_public,
        candidate_items.c_rank,
        candidate_items.c_created_at
    FROM candidate_items
    ORDER BY candidate_items.c_rank DESC, candidate_items.c_created_at DESC, candidate_items.c_item_id ASC
    LIMIT v_limit
    OFFSET v_offset;
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER;

GRANT EXECUTE ON FUNCTION public.search_knowledge_base(TEXT, TEXT, INTEGER, INTEGER) TO authenticated, anon, service_role;
