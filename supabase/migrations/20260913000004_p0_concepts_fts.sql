-- ─── Phase 5: PostgreSQL Full-Text Search (FTS on concepts) ────────────────────
-- Implements high-performance full-text search across the Knowledge Index.
--
-- Searchable Fields & Weighting:
--   Weight 'A' (Highest): name
--   Weight 'B' (High):    canonical_key (with hyphens stripped) & aliases
--   Weight 'C' (Medium):  description
--
-- Index: GIN index on tsvector
-- Security: Scoped to auth.uid(), excludes deleted concepts

-- 1. Add fts tsvector column
ALTER TABLE public.concepts ADD COLUMN IF NOT EXISTS fts tsvector;

-- 2. Trigger function to compute weighted tsvector on INSERT / UPDATE
CREATE OR REPLACE FUNCTION public.concepts_generate_fts()
RETURNS trigger AS $$
BEGIN
    NEW.fts :=
        setweight(to_tsvector('english', coalesce(NEW.name, '')), 'A') ||
        setweight(to_tsvector('english', replace(coalesce(NEW.canonical_key, ''), '-', ' ')), 'B') ||
        setweight(to_tsvector('english', coalesce(array_to_string(NEW.aliases, ' '), '')), 'B') ||
        setweight(to_tsvector('english', coalesce(NEW.description, '')), 'C');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Attach trigger
DROP TRIGGER IF EXISTS trigger_concepts_fts_update ON public.concepts;
CREATE TRIGGER trigger_concepts_fts_update
    BEFORE INSERT OR UPDATE OF name, canonical_key, aliases, description
    ON public.concepts
    FOR EACH ROW
    EXECUTE FUNCTION public.concepts_generate_fts();

-- 4. Backfill existing concepts
UPDATE public.concepts SET fts =
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', replace(coalesce(canonical_key, ''), '-', ' ')), 'B') ||
    setweight(to_tsvector('english', coalesce(array_to_string(aliases, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C')
WHERE fts IS NULL;

-- 5. GIN Index on concepts.fts
CREATE INDEX IF NOT EXISTS idx_concepts_fts ON public.concepts USING gin(fts);

-- 6. Search RPC with user isolation and cover-density ranking (ts_rank_cd)
CREATE OR REPLACE FUNCTION public.search_user_concepts(
    p_query TEXT,
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    user_id UUID,
    canonical_key TEXT,
    name TEXT,
    domain TEXT,
    description TEXT,
    status TEXT,
    aliases TEXT[],
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    rank REAL
) AS $$
DECLARE
    clean_query TEXT;
    parsed_query tsquery;
    uid UUID;
BEGIN
    uid := auth.uid();
    IF uid IS NULL THEN
        RETURN;
    END IF;

    clean_query := trim(coalesce(p_query, ''));
    IF clean_query = '' THEN
        RETURN;
    END IF;

    -- websearch_to_tsquery handles natural language, quotes, and operators safely
    parsed_query := websearch_to_tsquery('english', clean_query);

    -- Fall back to plainto_tsquery if websearch produces empty tsquery
    IF parsed_query IS NULL OR parsed_query = ''::tsquery THEN
        parsed_query := plainto_tsquery('english', clean_query);
    END IF;

    IF parsed_query IS NULL OR parsed_query = ''::tsquery THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        c.id,
        c.user_id,
        c.canonical_key,
        c.name,
        c.domain,
        c.description,
        c.status,
        c.aliases,
        c.created_at,
        c.updated_at,
        ts_rank_cd(c.fts, parsed_query) AS rank
    FROM public.concepts c
    WHERE c.user_id = uid
      AND c.status != 'deleted'
      AND c.fts @@ parsed_query
    ORDER BY rank DESC, c.updated_at DESC
    LIMIT p_limit;
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER;
