-- Migration 40: 20260920000002_p19_credential_trust.sql
-- Phase 19: Credential Lifecycle, Discovery & Trust Layer
-- Architecture under Gate X Revision 14 (Contracts X-R1 to X-R40)
--
-- INVARIANT: Migration 39 (20260920000001_p18_synoptic_credentials.sql) is
-- byte-identical after this migration runs. No ALTER TABLE or DROP on Migration 39
-- objects. New AFTER INSERT / AFTER UPDATE triggers on synoptic_credentials are
-- defined in THIS file only.

-- ============================================================
-- STEP 1: Dependencies
-- ============================================================
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ============================================================
-- STEP 2: credential_schema_registry
-- Type-level registry of valid credential schema versions (X-R10, X-R33, X-R36)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.credential_schema_registry (
  credential_type   TEXT        NOT NULL,
  schema_version    TEXT        NOT NULL,
  effective_from    TIMESTAMPTZ NOT NULL,
  effective_until   TIMESTAMPTZ,
  schema_descriptor JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (credential_type, schema_version),
  CONSTRAINT chk_registry_window
    CHECK (effective_until IS NULL OR effective_until > effective_from),
  CONSTRAINT chk_schema_registry_no_overlap
    EXCLUDE USING gist (
      credential_type WITH =,
      tstzrange(
        effective_from,
        COALESCE(effective_until, 'infinity'::timestamptz),
        '[)'
      ) WITH &&
    )
);

-- Function 1: Immutability trigger: blocks UPDATE/DELETE (X-R33, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.forbid_schema_registry_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'credential_schema_registry rows are immutable and cannot be updated.';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'credential_schema_registry rows are permanent and cannot be deleted.';
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION public.forbid_schema_registry_mutation() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.forbid_schema_registry_mutation() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_forbid_schema_registry_mutation ON public.credential_schema_registry;
CREATE TRIGGER trg_forbid_schema_registry_mutation
  BEFORE UPDATE OR DELETE ON public.credential_schema_registry
  FOR EACH ROW EXECUTE FUNCTION public.forbid_schema_registry_mutation();

-- Seed: Initial schema version for synoptic_verification_badge (X-B32: starts 2026-01-01)
INSERT INTO public.credential_schema_registry
  (credential_type, schema_version, effective_from, schema_descriptor)
VALUES (
  'synoptic_verification_badge',
  'v1',
  '2026-01-01T00:00:00Z',
  '{"signingAlgorithm":"Ed25519","canonicalization":"RFC 8785 JCS","fields":["credentialId","credentialType","issuer","kid","assessmentSessionId","targetConceptId","targetConceptName","verificationStatus","totalQuestions","conceptsVerifiedCount","evidenceAsOf","issuedAt","publicSubjectHandle"]}'::jsonb
)
ON CONFLICT (credential_type, schema_version) DO NOTHING;

-- ============================================================
-- STEP 3: credential_version_metadata
-- Per-credential schema version record with composite FK (X-B8, X-B15, X-B16, X-R37)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.credential_version_metadata (
  credential_id   UUID        PRIMARY KEY
                              REFERENCES public.synoptic_credentials(id)
                              ON DELETE CASCADE,
  credential_type TEXT        NOT NULL,
  schema_version  TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (credential_type, schema_version)
    REFERENCES public.credential_schema_registry(credential_type, schema_version)
);

-- Function 2: Immutability trigger: blocks manual UPDATE (X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.forbid_version_metadata_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'credential_version_metadata rows are immutable and cannot be updated.';
  RETURN NULL;
END;
$$;

ALTER FUNCTION public.forbid_version_metadata_update() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.forbid_version_metadata_update() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_forbid_version_metadata_update ON public.credential_version_metadata;
CREATE TRIGGER trg_forbid_version_metadata_update
  BEFORE UPDATE ON public.credential_version_metadata
  FOR EACH ROW EXECUTE FUNCTION public.forbid_version_metadata_update();

-- Step 3.1: Idempotent Historical Backfill for existing Phase 18 credentials (X-B31, X-B32)
INSERT INTO public.credential_version_metadata (
  credential_id,
  credential_type,
  schema_version
)
SELECT
  sc.id,
  sc.credential_type,
  csr.schema_version
FROM public.synoptic_credentials sc
JOIN LATERAL (
  SELECT schema_version
  FROM public.credential_schema_registry csr
  WHERE csr.credential_type = sc.credential_type
    AND csr.effective_from <= COALESCE(sc.issued_at, sc.created_at)
    AND (
      csr.effective_until IS NULL
      OR csr.effective_until > COALESCE(sc.issued_at, sc.created_at)
    )
  ORDER BY csr.effective_from DESC
  LIMIT 1
) csr ON true
ON CONFLICT (credential_id) DO NOTHING;

-- Step 3.2: Hard Migration Completeness Assertion (X-B32)
DO $$
DECLARE
  v_missing_count INTEGER;
BEGIN
  SELECT count(*) INTO v_missing_count
  FROM public.synoptic_credentials sc
  LEFT JOIN public.credential_version_metadata cvm
    ON cvm.credential_id = sc.id
  WHERE cvm.credential_id IS NULL;

  IF v_missing_count > 0 THEN
    RAISE EXCEPTION
      'Migration 40 failed: % existing credentials lack version metadata.',
      v_missing_count;
  END IF;
END;
$$;

-- Function 3: Dynamic Version Resolution Trigger on synoptic_credentials (X-B15, X-B19, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.auto_version_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_schema_version TEXT;
  v_effective_time TIMESTAMPTZ;
BEGIN
  v_effective_time := COALESCE(NEW.issued_at, NEW.created_at, now());

  SELECT schema_version INTO v_schema_version
  FROM public.credential_schema_registry
  WHERE credential_type = NEW.credential_type
    AND effective_from <= v_effective_time
    AND (effective_until IS NULL OR effective_until > v_effective_time)
  ORDER BY effective_from DESC
  LIMIT 1;

  IF v_schema_version IS NULL THEN
    RAISE EXCEPTION
      'No active schema version found in credential_schema_registry for credential_type "%" at timestamp %',
      NEW.credential_type, v_effective_time;
  END IF;

  INSERT INTO public.credential_version_metadata (
    credential_id,
    credential_type,
    schema_version
  ) VALUES (
    NEW.id,
    NEW.credential_type,
    v_schema_version
  );

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.auto_version_metadata() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.auto_version_metadata() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_auto_version_metadata ON public.synoptic_credentials;
CREATE TRIGGER trg_auto_version_metadata
  AFTER INSERT ON public.synoptic_credentials
  FOR EACH ROW EXECUTE FUNCTION public.auto_version_metadata();

-- ============================================================
-- STEP 4: credential_audit_log
-- Permanent append-only lifecycle event ledger (X-B9, X-B13, X-B19, X-B22, X-R30)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.credential_audit_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id   UUID NOT NULL,  -- historical identifier; NO FK, NO CASCADE
  user_id         UUID NOT NULL,  -- historical identifier; NO FK, NO CASCADE
  credential_type TEXT NOT NULL,  -- denormalized
  event_type      TEXT NOT NULL CHECK (event_type IN (
                    'ISSUED', 'VIEWED', 'EXPORTED_PDF', 'EXPORTED_JSON_LD',
                    'SHARE_TOKEN_CREATED', 'SHARE_TOKEN_USED', 'REVOKED',
                    'VERIFIED_OWNER', 'QR_GENERATED'
                  )),
  actor           TEXT NOT NULL CHECK (actor IN ('OWNER', 'SYSTEM')),
  ip_hash         TEXT,
  user_agent_hash TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Function 4: Write-time existence & ownership check (X-B22, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.validate_audit_log_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_owner UUID;
BEGIN
  SELECT user_id INTO v_owner
  FROM public.synoptic_credentials
  WHERE id = NEW.credential_id;

  -- Existence validation (X-B22)
  IF v_owner IS NULL THEN
    RAISE EXCEPTION
      'Audit log credential % does not exist.',
      NEW.credential_id;
  END IF;

  -- Ownership validation
  IF v_owner <> NEW.user_id THEN
    RAISE EXCEPTION
      'Audit log ownership violation: credential owner % does not match supplied user_id %.',
      v_owner, NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.validate_audit_log_ownership() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.validate_audit_log_ownership() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_validate_audit_log_ownership ON public.credential_audit_log;
CREATE TRIGGER trg_validate_audit_log_ownership
  BEFORE INSERT ON public.credential_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.validate_audit_log_ownership();

-- Function 5: Permanent immutability: blocks all UPDATE and DELETE (X-R3, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.forbid_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'credential_audit_log records are immutable and cannot be updated.';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'credential_audit_log records are permanent and cannot be deleted.';
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION public.forbid_audit_log_mutation() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.forbid_audit_log_mutation() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_forbid_audit_log_mutation ON public.credential_audit_log;
CREATE TRIGGER trg_forbid_audit_log_mutation
  BEFORE UPDATE OR DELETE ON public.credential_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_log_mutation();

-- Function 6: Automated ISSUED event on credential insert (X-R28, X-B19, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.auto_audit_credential_issued()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  INSERT INTO public.credential_audit_log (
    credential_id,
    user_id,
    credential_type,
    event_type,
    actor,
    metadata
  ) VALUES (
    NEW.id,
    NEW.user_id,
    NEW.credential_type,
    'ISSUED',
    'SYSTEM',
    '{}'::jsonb
  );
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.auto_audit_credential_issued() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.auto_audit_credential_issued() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_auto_audit_issued ON public.synoptic_credentials;
CREATE TRIGGER trg_auto_audit_issued
  AFTER INSERT ON public.synoptic_credentials
  FOR EACH ROW EXECUTE FUNCTION public.auto_audit_credential_issued();

-- Function 7: Automated REVOKED event on credential status change (X-R28, X-B19, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.auto_audit_credential_revoked()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'revoked' THEN
    INSERT INTO public.credential_audit_log (
      credential_id,
      user_id,
      credential_type,
      event_type,
      actor,
      metadata
    ) VALUES (
      NEW.id,
      NEW.user_id,
      NEW.credential_type,
      'REVOKED',
      'SYSTEM',
      jsonb_build_object('revocation_reason_present', NEW.revocation_reason IS NOT NULL)
    );
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.auto_audit_credential_revoked() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.auto_audit_credential_revoked() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_auto_audit_revoked ON public.synoptic_credentials;
CREATE TRIGGER trg_auto_audit_revoked
  AFTER UPDATE ON public.synoptic_credentials
  FOR EACH ROW EXECUTE FUNCTION public.auto_audit_credential_revoked();

-- ============================================================
-- STEP 5: credential_public_verification_attempts
-- Operational security telemetry (X-B13, X-B18, X-B20, X-B24, X-B25, X-R35, X-R38, X-R40)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.credential_public_verification_attempts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id   UUID,             -- NULL when credential is not found
  credential_type TEXT,             -- NULL when credential is not found
  result          TEXT NOT NULL CHECK (result IN ('valid', 'invalid', 'not_found', 'revoked', 'compromised')),
  ip_hash         TEXT,             -- HMAC-SHA256(raw_ip, AUDIT_HMAC_SALT)
  user_agent_hash TEXT,             -- HMAC-SHA256(user_agent, AUDIT_HMAC_SALT)
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Function 8: Dedicated immutability trigger function (X-B31 hardening)
CREATE OR REPLACE FUNCTION public.forbid_verification_attempts_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'credential_public_verification_attempts rows are immutable and cannot be updated.';
  RETURN NULL;
END;
$$;

ALTER FUNCTION public.forbid_verification_attempts_update() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.forbid_verification_attempts_update() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_forbid_verification_attempts_update ON public.credential_public_verification_attempts;
CREATE TRIGGER trg_forbid_verification_attempts_update
  BEFORE UPDATE ON public.credential_public_verification_attempts
  FOR EACH ROW EXECUTE FUNCTION public.forbid_verification_attempts_update();

-- Revoke direct table-level DELETE from all application roles (X-B24)
REVOKE DELETE ON public.credential_public_verification_attempts FROM service_role, authenticated, anon, PUBLIC;

-- Function 9: Retention delete guard: Context + Age validation (X-B23, X-B24, X-B28, X-B29)
CREATE OR REPLACE FUNCTION public.forbid_verification_attempts_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  -- Layer 1: Must be called inside authorized purge procedure (X-B24)
  IF current_setting('mindscape.retention_purge_in_progress', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Direct DELETE forbidden. Verification attempts can only be purged via purge_old_verification_attempts().';
  END IF;

  -- Layer 2: Only records older than 90 days may be deleted
  IF OLD.created_at >= (now() - INTERVAL '90 days') THEN
    RAISE EXCEPTION
      'credential_public_verification_attempts rows within the 90-day operational retention window cannot be deleted (age: % seconds).',
      EXTRACT(EPOCH FROM (now() - OLD.created_at));
  END IF;

  RETURN OLD;
END;
$$;

ALTER FUNCTION public.forbid_verification_attempts_delete() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.forbid_verification_attempts_delete() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_forbid_verification_attempts_delete ON public.credential_public_verification_attempts;
CREATE TRIGGER trg_forbid_verification_attempts_delete
  BEFORE DELETE ON public.credential_public_verification_attempts
  FOR EACH ROW EXECUTE FUNCTION public.forbid_verification_attempts_delete();

-- Function 10: Dedicated maintenance purge procedure (X-B24, X-B28, X-B29, X-R40)
CREATE OR REPLACE FUNCTION public.purge_old_verification_attempts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_deleted_count INTEGER;
BEGIN
  -- Caller authorization check
  IF COALESCE(auth.role(), current_user) NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Unauthorized: purge_old_verification_attempts requires service_role authority.';
  END IF;

  -- Establish transaction-scoped maintenance context
  PERFORM set_config('mindscape.retention_purge_in_progress', 'true', true);

  DELETE FROM public.credential_public_verification_attempts
  WHERE created_at < (now() - INTERVAL '90 days');

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

ALTER FUNCTION public.purge_old_verification_attempts() OWNER TO postgres;
REVOKE EXECUTE ON FUNCTION public.purge_old_verification_attempts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_old_verification_attempts() TO service_role;

-- ============================================================
-- STEP 6: credential_share_tokens
-- Time-limited pseudonymous share identifiers with lifecycle cascading (X-B2, X-B17)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.credential_share_tokens (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id UUID NOT NULL REFERENCES public.synoptic_credentials(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash    TEXT NOT NULL UNIQUE,
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days'),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ,
  use_count     INTEGER NOT NULL DEFAULT 0
);

-- ============================================================
-- STEP 7: Row Level Security (X-B27)
-- ============================================================

-- 7.1 credential_schema_registry
ALTER TABLE public.credential_schema_registry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read schema registry" ON public.credential_schema_registry;
CREATE POLICY "Public read schema registry"
  ON public.credential_schema_registry FOR SELECT
  USING (true);

-- 7.2 credential_version_metadata
ALTER TABLE public.credential_version_metadata ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view own credential version metadata" ON public.credential_version_metadata;
CREATE POLICY "Owners can view own credential version metadata"
  ON public.credential_version_metadata FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.synoptic_credentials sc
      WHERE sc.id = credential_version_metadata.credential_id
        AND sc.user_id = auth.uid()
    )
  );

-- 7.3 credential_audit_log
ALTER TABLE public.credential_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view own audit log events" ON public.credential_audit_log;
CREATE POLICY "Owners can view own audit log events"
  ON public.credential_audit_log FOR SELECT
  USING (user_id = auth.uid());

-- 7.4 credential_public_verification_attempts
-- ZERO client policies: default-deny for authenticated and anonymous clients (X-R35)
ALTER TABLE public.credential_public_verification_attempts ENABLE ROW LEVEL SECURITY;

-- 7.5 credential_share_tokens
ALTER TABLE public.credential_share_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view own share tokens" ON public.credential_share_tokens;
CREATE POLICY "Owners can view own share tokens"
  ON public.credential_share_tokens FOR SELECT
  USING (user_id = auth.uid());

-- ============================================================
-- STEP 8: Performance Indexes
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_schema_registry_lookup
  ON public.credential_schema_registry (credential_type, effective_from DESC);

CREATE INDEX IF NOT EXISTS idx_version_metadata_lookup
  ON public.credential_version_metadata (credential_type, schema_version);

CREATE INDEX IF NOT EXISTS idx_audit_log_credential_id
  ON public.credential_audit_log (credential_id);

CREATE INDEX IF NOT EXISTS idx_audit_log_user_created
  ON public.credential_audit_log (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_tokens_token_hash
  ON public.credential_share_tokens (token_hash);

CREATE INDEX IF NOT EXISTS idx_share_tokens_user_id
  ON public.credential_share_tokens (user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_verification_attempts_created_at
  ON public.credential_public_verification_attempts (created_at DESC);
