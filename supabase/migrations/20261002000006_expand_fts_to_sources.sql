-- Migration: 20261002000006_expand_fts_to_sources.sql
-- Layer 4 Acceptance: Expand FTS to cover map_sources metadata without raw content leakage.
-- Preserves SOURCE ≠ NODE and SOURCE ≠ CANVAS PAYLOAD.

-- 1. Create functional GIN index on map_sources metadata (title only, never raw_content)
CREATE INDEX IF NOT EXISTS idx_map_sources_title_fts 
    ON public.map_sources 
    USING gin (to_tsvector('english', coalesce(source_title, '')));

-- 2. Update search_knowledge_base RPC to include map_sources metadata
CREATE OR REPLACE FUNCTION public.search_knowledge_base(
    p_query TEXT,
    p_scope TEXT DEFAULT 'all', -- 'all', 'maps', 'concepts', 'sources', 'public'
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

        -- 3. User's Map Source Metadata (title, url, source_type - WITHOUT raw_content)
        SELECT
            s.id AS c_item_id,
            'source'::TEXT AS c_item_type,
            s.source_title AS c_title,
            substring(coalesce(s.source_url, s.source_type, '') from 1 for 300) AS c_snippet,
            coalesce(s.source_type, 'document') AS c_domain,
            false AS c_is_public,
            ts_rank_cd(to_tsvector('english', coalesce(s.source_title, '')), v_parsed_query) AS c_rank,
            s.created_at AS c_created_at
        FROM public.map_sources s
        WHERE v_uid IS NOT NULL
          AND s.user_id = v_uid
          AND p_scope IN ('all', 'sources')
          AND to_tsvector('english', coalesce(s.source_title, '')) @@ v_parsed_query

        UNION ALL

        -- 4. Public Mindmaps (accessible to all, including unauthenticated users)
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
