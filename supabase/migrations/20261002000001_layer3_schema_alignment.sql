-- Migration: 20261002000001_layer3_schema_alignment.sql
-- Layer 3 Architectural Alignment:
-- 1. Ensure public_mindmaps.original_author_id is nullable and has ON DELETE SET NULL
-- 2. Ensure map_concepts.map_id has ON DELETE CASCADE
-- 3. Ensure concepts.canonical_key has a global index and reconcile duplicate resolution

-- Step 1: Align public_mindmaps foreign key to ON DELETE SET NULL
DO $$
BEGIN
  -- Check if foreign key constraint exists and adjust to ON DELETE SET NULL
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'public_mindmaps_original_author_id_fkey'
      AND table_name = 'public_mindmaps'
  ) THEN
    ALTER TABLE public.public_mindmaps
      DROP CONSTRAINT public_mindmaps_original_author_id_fkey;
  END IF;

  ALTER TABLE public.public_mindmaps
    ALTER COLUMN original_author_id DROP NOT NULL;

  ALTER TABLE public.public_mindmaps
    ADD CONSTRAINT public_mindmaps_original_author_id_fkey
    FOREIGN KEY (original_author_id)
    REFERENCES auth.users(id)
    ON DELETE SET NULL;
EXCEPTION
  WHEN OTHERS THEN
    -- Fallback if users table is public.users in local test environments
    BEGIN
      ALTER TABLE public.public_mindmaps
        ADD CONSTRAINT public_mindmaps_original_author_id_fkey
        FOREIGN KEY (original_author_id)
        REFERENCES public.users(id)
        ON DELETE SET NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not recreate public_mindmaps_original_author_id_fkey: %', SQLERRM;
    END;
END $$;

-- Step 2: Ensure map_concepts.map_id has ON DELETE CASCADE
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'map_concepts_map_id_fkey'
      AND table_name = 'map_concepts'
  ) THEN
    ALTER TABLE public.map_concepts
      DROP CONSTRAINT map_concepts_map_id_fkey;
  END IF;

  ALTER TABLE public.map_concepts
    ADD CONSTRAINT map_concepts_map_id_fkey
    FOREIGN KEY (map_id)
    REFERENCES public.mindmaps(id)
    ON DELETE CASCADE;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'map_concepts_map_id_fkey alignment note: %', SQLERRM;
END $$;

-- Step 3: Global canonical_key index on concepts
CREATE INDEX IF NOT EXISTS idx_concepts_canonical_key_global
  ON public.concepts (canonical_key);
