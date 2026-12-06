-- Migration: 20261002000002_enforce_canonical_key_uniqueness.sql
-- Layer 3: Enforce global canonical_key uniqueness on public.concepts

DO $$
DECLARE
  dup_count INTEGER;
BEGIN
  -- 1. Check for any duplicate canonical_keys
  SELECT COUNT(*) INTO dup_count
  FROM (
    SELECT canonical_key
    FROM public.concepts
    WHERE canonical_key IS NOT NULL
    GROUP BY canonical_key
    HAVING COUNT(*) > 1
  ) dups;

  RAISE NOTICE 'Detected duplicate canonical_keys: %', dup_count;

  -- 2. If duplicates existed, merge map_concepts to the oldest concept before deleting duplicates
  IF dup_count > 0 THEN
    -- Repoint map_concepts to the keeper (earliest created concept for each canonical_key)
    WITH keepers AS (
      SELECT DISTINCT ON (canonical_key) id AS keeper_id, canonical_key
      FROM public.concepts
      ORDER BY canonical_key, created_at ASC
    ),
    duplicates AS (
      SELECT c.id AS duplicate_id, k.keeper_id
      FROM public.concepts c
      JOIN keepers k ON c.canonical_key = k.canonical_key
      WHERE c.id != k.keeper_id
    )
    UPDATE public.map_concepts mc
    SET concept_id = d.keeper_id
    FROM duplicates d
    WHERE mc.concept_id = d.duplicate_id
      -- Avoid violating uq_map_concepts_map_node_concept if keeper already linked
      AND NOT EXISTS (
        SELECT 1 FROM public.map_concepts mc_existing
        WHERE mc_existing.map_id = mc.map_id
          AND mc_existing.node_id = mc.node_id
          AND mc_existing.concept_id = d.keeper_id
      );

    -- Delete any redundant junction rows that couldn't be updated due to unique constraint
    WITH keepers AS (
      SELECT DISTINCT ON (canonical_key) id AS keeper_id, canonical_key
      FROM public.concepts
      ORDER BY canonical_key, created_at ASC
    ),
    duplicates AS (
      SELECT c.id AS duplicate_id, k.keeper_id
      FROM public.concepts c
      JOIN keepers k ON c.canonical_key = k.canonical_key
      WHERE c.id != k.keeper_id
    )
    DELETE FROM public.map_concepts mc
    USING duplicates d
    WHERE mc.concept_id = d.duplicate_id;

    -- Delete the duplicate concepts now that junction links are repointed
    WITH keepers AS (
      SELECT DISTINCT ON (canonical_key) id AS keeper_id, canonical_key
      FROM public.concepts
      ORDER BY canonical_key, created_at ASC
    )
    DELETE FROM public.concepts c
    WHERE NOT EXISTS (
      SELECT 1 FROM keepers k WHERE k.keeper_id = c.id
    );
  END IF;

  -- 3. Create unique index on canonical_key
  DROP INDEX IF EXISTS public.idx_concepts_canonical_key_global;
  CREATE UNIQUE INDEX IF NOT EXISTS uq_concepts_canonical_key_global
    ON public.concepts (canonical_key);

  RAISE NOTICE 'Successfully established UNIQUE index uq_concepts_canonical_key_global.';
END $$;
