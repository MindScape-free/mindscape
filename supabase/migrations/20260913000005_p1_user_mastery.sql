-- ─── Phase 6: User Mastery Projection (user_mastery) ──────────────────────────
-- Implements the derived, eventually consistent, 100% rebuildable mastery projection.
--
-- Core Invariants:
-- 1. learning_events is the sole immutable, durable source of truth.
-- 2. user_mastery is an eventually consistent, rebuildable projection.
-- 3. Mastery calculation is deterministic given (events, as_of, algorithm_version).
-- 4. Ordinary users have SELECT access only; no client direct INSERT/UPDATE/DELETE.
-- 5. Stale projection overwrites are rejected via concurrency-safe upsert condition.
-- 6. Full rebuild explicitly reconciles and deletes orphaned/stale projection rows.
-- 7. Events with concept_id IS NULL are excluded from concept-level user_mastery.
-- 8. No FSRS, no review schedules, no embeddings, no concept edges.

-- 1. Create user_mastery Table
CREATE TABLE IF NOT EXISTS public.user_mastery (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    concept_id UUID REFERENCES public.concepts(id) ON DELETE CASCADE NOT NULL,
    mastery_score REAL NOT NULL DEFAULT 0.0 CHECK (mastery_score >= 0.0 AND mastery_score <= 1.0),
    attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
    correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    last_attempt_at TIMESTAMPTZ,
    last_rating SMALLINT CHECK (last_rating >= 1 AND last_rating <= 5),
    algorithm_version SMALLINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_mastery_user_concept UNIQUE(user_id, concept_id)
);

-- Indexes for efficient lookups and sorting
CREATE INDEX IF NOT EXISTS idx_user_mastery_user_id ON public.user_mastery(user_id);
CREATE INDEX IF NOT EXISTS idx_user_mastery_concept_id ON public.user_mastery(concept_id);
CREATE INDEX IF NOT EXISTS idx_user_mastery_user_score ON public.user_mastery(user_id, mastery_score);

-- 2. Row Level Security
ALTER TABLE public.user_mastery ENABLE ROW LEVEL SECURITY;

-- Service role policy: full access
DROP POLICY IF EXISTS "service_role full access on user_mastery" ON public.user_mastery;
CREATE POLICY "service_role full access on user_mastery"
    ON public.user_mastery
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated users: SELECT only (projections are computed exclusively by secure functions)
DROP POLICY IF EXISTS "Users can view their own mastery" ON public.user_mastery;
CREATE POLICY "Users can view their own mastery"
    ON public.user_mastery
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Direct client INSERT / UPDATE / DELETE are forbidden (no policies for authenticated users).


-- 3. Deterministic Concept Mastery Projection RPC
-- Computes recency-decayed mastery score from authoritative learning_events.
-- Concurrency-safe: rejects stale writes where last_attempt_at is older than existing record.
CREATE OR REPLACE FUNCTION public.project_concept_mastery(
    p_user_id UUID,
    p_concept_id UUID,
    p_as_of TIMESTAMPTZ DEFAULT now()
)
RETURNS public.user_mastery AS $$
DECLARE
    v_as_of TIMESTAMPTZ;
    v_attempts INTEGER := 0;
    v_correct INTEGER := 0;
    v_last_attempt_at TIMESTAMPTZ := NULL;
    v_last_rating SMALLINT := NULL;
    v_total_weight DOUBLE PRECISION := 0.0;
    v_weighted_score DOUBLE PRECISION := 0.0;
    v_raw_score REAL := 0.0;
    v_final_mastery REAL := 0.0;
    v_lambda DOUBLE PRECISION := 0.0231049; -- ln(2)/30.0 days
    v_record RECORD;
    v_delta_days DOUBLE PRECISION;
    v_weight DOUBLE PRECISION;
    v_event_score DOUBLE PRECISION;
    v_result public.user_mastery;
BEGIN
    -- Security verification: Caller must own p_user_id or be service_role
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested mastery record';
    END IF;

    -- Verify concept exists and belongs to user
    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
        WHERE id = p_concept_id AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION 'Concept % not found or not owned by user %', p_concept_id, p_user_id;
    END IF;

    v_as_of := coalesce(p_as_of, now());

    -- Scan authoritative learning_events (excluding NULL concept_id)
    FOR v_record IN
        SELECT rating, event_type, created_at
        FROM public.learning_events
        WHERE user_id = p_user_id
          AND concept_id = p_concept_id
          AND created_at <= v_as_of
        ORDER BY created_at ASC
    LOOP
        v_attempts := v_attempts + 1;
        v_last_attempt_at := v_record.created_at;
        v_last_rating := v_record.rating;

        -- Rate correctness:
        IF v_record.event_type = 'quiz_attempt' THEN
            IF v_record.rating >= 3 THEN
                v_correct := v_correct + 1;
                v_event_score := 1.0;
            ELSE
                v_event_score := 0.0;
            END IF;
        ELSE
            -- Graded recall scale
            IF v_record.rating >= 3 THEN
                v_correct := v_correct + 1;
            END IF;
            v_event_score := CASE v_record.rating
                WHEN 5 THEN 1.00
                WHEN 4 THEN 0.85
                WHEN 3 THEN 0.65
                WHEN 2 THEN 0.30
                ELSE 0.00
            END;
        END IF;

        -- Recency decay:
        v_delta_days := GREATEST(0.0, EXTRACT(EPOCH FROM (v_as_of - v_record.created_at)) / 86400.0);
        v_weight := exp(-v_lambda * v_delta_days);

        v_weighted_score := v_weighted_score + (v_event_score * v_weight);
        v_total_weight := v_total_weight + v_weight;
    END LOOP;

    -- Compute raw score and apply cold-start damping
    IF v_attempts > 0 AND v_total_weight > 0.0 THEN
        v_raw_score := (v_weighted_score / v_total_weight)::REAL;
        -- Volume damping: requires at least 3 attempts to unattenuate fully
        v_final_mastery := LEAST(1.0, GREATEST(0.0, v_raw_score * LEAST(1.0, v_attempts / 3.0)));
    ELSE
        v_final_mastery := 0.0;
    END IF;

    -- Concurrency-safe upsert with timestamp & attempt gating
    INSERT INTO public.user_mastery (
        user_id,
        concept_id,
        mastery_score,
        attempts_count,
        correct_count,
        last_attempt_at,
        last_rating,
        algorithm_version,
        updated_at
    )
    VALUES (
        p_user_id,
        p_concept_id,
        v_final_mastery,
        v_attempts,
        v_correct,
        v_last_attempt_at,
        v_last_rating,
        1,
        now()
    )
    ON CONFLICT (user_id, concept_id) DO UPDATE
    SET
        mastery_score = EXCLUDED.mastery_score,
        attempts_count = EXCLUDED.attempts_count,
        correct_count = EXCLUDED.correct_count,
        last_attempt_at = EXCLUDED.last_attempt_at,
        last_rating = EXCLUDED.last_rating,
        algorithm_version = EXCLUDED.algorithm_version,
        updated_at = EXCLUDED.updated_at
    WHERE EXCLUDED.last_attempt_at > user_mastery.last_attempt_at
       OR (EXCLUDED.last_attempt_at = user_mastery.last_attempt_at AND EXCLUDED.attempts_count >= user_mastery.attempts_count)
       OR user_mastery.last_attempt_at IS NULL
    RETURNING * INTO v_result;

    -- If the upsert condition dropped the write due to a newer record existing, fetch current state
    IF v_result.id IS NULL THEN
        SELECT * INTO v_result
        FROM public.user_mastery
        WHERE user_id = p_user_id AND concept_id = p_concept_id;
    END IF;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;


-- 4. Full Rebuild & Stale-Row Reconciliation RPC
-- Recomputes mastery for all concepts with events and purges stale/orphaned mastery rows.
CREATE OR REPLACE FUNCTION public.rebuild_all_user_mastery(
    p_user_id UUID,
    p_as_of TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
    rebuilt_count INTEGER,
    deleted_stale_count INTEGER
) AS $$
DECLARE
    v_concept_id UUID;
    v_rebuilt_count INTEGER := 0;
    v_deleted_stale_count INTEGER := 0;
BEGIN
    -- Security verification
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested user data';
    END IF;

    -- 1. Project all concepts that have active events in learning_events
    FOR v_concept_id IN
        SELECT DISTINCT concept_id
        FROM public.learning_events
        WHERE user_id = p_user_id
          AND concept_id IS NOT NULL
    LOOP
        -- Only project if concept still exists for this user
        IF EXISTS (SELECT 1 FROM public.concepts WHERE id = v_concept_id AND user_id = p_user_id) THEN
            PERFORM public.project_concept_mastery(p_user_id, v_concept_id, p_as_of);
            v_rebuilt_count := v_rebuilt_count + 1;
        END IF;
    END LOOP;

    -- 2. Stale reconciliation: Delete any mastery row that no longer has active events or concept
    WITH deleted_rows AS (
        DELETE FROM public.user_mastery
        WHERE user_id = p_user_id
          AND (
              concept_id NOT IN (
                  SELECT DISTINCT concept_id
                  FROM public.learning_events
                  WHERE user_id = p_user_id
                    AND concept_id IS NOT NULL
              )
              OR concept_id NOT IN (
                  SELECT id
                  FROM public.concepts
                  WHERE user_id = p_user_id
              )
          )
        RETURNING id
    )
    SELECT count(*)::INTEGER INTO v_deleted_stale_count FROM deleted_rows;

    RETURN QUERY SELECT v_rebuilt_count, v_deleted_stale_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
