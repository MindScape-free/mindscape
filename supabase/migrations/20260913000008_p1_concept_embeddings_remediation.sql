-- ─── Phase 8 Gate I Remediation: Enforce 1536 Dimensions Constraint ───────────
-- Enforces that dimensions in concept_embeddings must strictly equal 1536.
-- Future dimension changes will require an explicit schema migration.

ALTER TABLE public.concept_embeddings 
    DROP CONSTRAINT IF EXISTS chk_concept_embeddings_dimensions;

ALTER TABLE public.concept_embeddings 
    ADD CONSTRAINT chk_concept_embeddings_dimensions CHECK (dimensions = 1536);
