-- Record the trusted provider; leave legacy model bindings and history intact.
-- Some environments may already have legacy TEXT IDs and a required capability
-- field; newer ones use UUID IDs. Generate new IDs at the application boundary.
ALTER TABLE public.app_agents
  ADD COLUMN IF NOT EXISTS capability TEXT,
  ADD COLUMN IF NOT EXISTS provider TEXT;

-- The legacy image-only CHECK still exists on upgraded databases. Expand
-- it without touching existing rows or the Image Studio workspace.
ALTER TABLE public.app_agents
  DROP CONSTRAINT IF EXISTS app_agents_capability_check,
  ADD CONSTRAINT app_agents_capability_check
    CHECK (capability IN ('image_studio', 'chat', 'mind_map_builder')) NOT VALID;

-- Leave ambiguous legacy rows unbound. A provider is only selected by an admin.
-- NOT VALID avoids rewriting historical rows while constraining new writes.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.app_agents'::regclass
      AND conname = 'app_agents_auto_provider_check'
  ) THEN
    ALTER TABLE public.app_agents
      ADD CONSTRAINT app_agents_auto_provider_check
      CHECK (provider IS NULL OR provider IN ('openrouter', 'pollinations')) NOT VALID;
  END IF;
END;
$$;
