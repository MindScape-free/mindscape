-- Migration 39: 20260920000001_p18_synoptic_credentials.sql
-- Phase 18: Synoptic Credentialing & Verification Layer
-- Authoritative locked architecture under Gate W Revision 3 (Contracts W-R1 to W-R30)

CREATE TABLE IF NOT EXISTS public.synoptic_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    target_concept_id UUID NOT NULL, -- Historical provenance identifier (no FK cascade, W-R23)
    target_concept_name TEXT NOT NULL,
    assessment_session_id UUID NOT NULL UNIQUE, -- Idempotency boundary (W-R11)
    credential_type TEXT NOT NULL DEFAULT 'synoptic_verification_badge',
    verification_status TEXT NOT NULL CHECK (verification_status = 'verified'),
    synoptic_score NUMERIC(5,2) NOT NULL, -- Private owner field
    target_concept_score NUMERIC(5,2) NOT NULL, -- Private owner field
    prerequisite_floor_score NUMERIC(5,2) NOT NULL, -- Private owner field
    total_questions SMALLINT NOT NULL,
    concepts_verified_count SMALLINT NOT NULL,
    evidence_as_of TIMESTAMPTZ NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    revoked_at TIMESTAMPTZ,
    revocation_reason TEXT,
    public_subject_handle TEXT NOT NULL,
    kid TEXT NOT NULL,
    signature TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- W-R30: Enforce revocation state consistency
    CONSTRAINT chk_synoptic_credentials_revocation_consistency CHECK (
        (status = 'active' AND revoked_at IS NULL AND revocation_reason IS NULL) OR
        (status = 'revoked' AND revoked_at IS NOT NULL)
    )
);

-- Performance indexes for lookup, provenance, and verification
CREATE INDEX IF NOT EXISTS idx_synoptic_credentials_user_id ON public.synoptic_credentials(user_id);
CREATE INDEX IF NOT EXISTS idx_synoptic_credentials_target_concept_id ON public.synoptic_credentials(target_concept_id);
CREATE INDEX IF NOT EXISTS idx_synoptic_credentials_assessment_session_id ON public.synoptic_credentials(assessment_session_id);
CREATE INDEX IF NOT EXISTS idx_synoptic_credentials_public_handle ON public.synoptic_credentials(public_subject_handle);

-- Trigger enforcing claim immutability and frozen lifecycle
CREATE OR REPLACE FUNCTION public.enforce_credential_immutability()
RETURNS TRIGGER AS $$
BEGIN
    -- W-R22 & W-R29: Forbid modification of immutable signed claims and created_at
    IF NEW.id <> OLD.id OR
       NEW.user_id <> OLD.user_id OR
       NEW.target_concept_id <> OLD.target_concept_id OR
       NEW.target_concept_name <> OLD.target_concept_name OR
       NEW.assessment_session_id <> OLD.assessment_session_id OR
       NEW.credential_type <> OLD.credential_type OR
       NEW.verification_status <> OLD.verification_status OR
       NEW.synoptic_score <> OLD.synoptic_score OR
       NEW.target_concept_score <> OLD.target_concept_score OR
       NEW.prerequisite_floor_score <> OLD.prerequisite_floor_score OR
       NEW.total_questions <> OLD.total_questions OR
       NEW.concepts_verified_count <> OLD.concepts_verified_count OR
       NEW.evidence_as_of <> OLD.evidence_as_of OR
       NEW.issued_at <> OLD.issued_at OR
       NEW.public_subject_handle <> OLD.public_subject_handle OR
       NEW.signature <> OLD.signature OR
       NEW.kid <> OLD.kid OR
       NEW.created_at <> OLD.created_at THEN
        RAISE EXCEPTION 'Credential claims and creation metadata are cryptographically immutable.';
    END IF;

    -- W-R22 & W-R30: Frozen lifecycle (revoked credentials cannot be altered or re-revoked)
    IF OLD.status = 'revoked' THEN
        RAISE EXCEPTION 'Revoked credentials cannot be modified or reactivated.';
    END IF;

    -- Authoritative server-side timestamp upon revocation
    IF OLD.status = 'active' AND NEW.status = 'revoked' THEN
        NEW.revoked_at = now();
    END IF;

    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Forbid row deletion entirely (W-R22)
CREATE OR REPLACE FUNCTION public.forbid_credential_deletion()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Credential records are permanent and cannot be deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_credential_immutability ON public.synoptic_credentials;
CREATE TRIGGER trg_enforce_credential_immutability
    BEFORE UPDATE ON public.synoptic_credentials
    FOR EACH ROW EXECUTE FUNCTION public.enforce_credential_immutability();

DROP TRIGGER IF EXISTS trg_forbid_credential_deletion ON public.synoptic_credentials;
CREATE TRIGGER trg_forbid_credential_deletion
    BEFORE DELETE ON public.synoptic_credentials
    FOR EACH ROW EXECUTE FUNCTION public.forbid_credential_deletion();

-- RLS: Authenticated users have ZERO direct INSERT/UPDATE/DELETE (W-R21)
-- Only owner SELECT is permitted; issuance & lifecycle managed via server authority
ALTER TABLE public.synoptic_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own credentials" ON public.synoptic_credentials;
CREATE POLICY "Users can view own credentials"
    ON public.synoptic_credentials FOR SELECT
    USING (auth.uid() = user_id);
