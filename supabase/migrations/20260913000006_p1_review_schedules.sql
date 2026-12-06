-- ─── Phase 7: Spaced Retrieval Schedule (review_schedules) ─────────────────────
-- Implements the derived, eventually consistent, 100% rebuildable spaced review schedule.
--
-- Core Invariants:
-- 1. learning_events is the sole immutable, durable source of truth.
-- 2. user_mastery is the recency-decayed retention projection.
-- 3. review_schedules is a downstream derived projection consuming learning_events & mastery.
-- 4. Calculation is strictly deterministic given (events, as_of, algorithm_version).
-- 5. Zero-event concepts have NO review_schedules row (no phantom schedules).
-- 6. Failure ALWAYS resets to Box 1 / 1-day interval; mastery floor is NEVER applied on failure.
-- 7. High-mastery floor (>= Box 2 / 3 days) applies ONLY after successful outcomes.
-- 8. Mastery for modulation is evaluated over the SAME as_of-bounded events to preserve temporal consistency.
-- 9. Ordinary users have SELECT access only; direct client INSERT/UPDATE/DELETE are blocked.
-- 10. Concurrency-safe upsert condition rejects stale out-of-order writes.
-- 11. Full rebuild reconciles and deletes orphaned/stale schedule rows.
-- 12. FSRS is strictly deferred; algorithm_version = 1 denotes deterministic Leitner v1.

-- 1. Create review_schedules Table
CREATE TABLE IF NOT EXISTS public.review_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    concept_id UUID REFERENCES public.concepts(id) ON DELETE CASCADE NOT NULL,
    box_level INTEGER NOT NULL DEFAULT 1 CHECK (box_level >= 1 AND box_level <= 5),
    interval_days DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (interval_days >= 0.5),
    due_at TIMESTAMPTZ NOT NULL,
    consecutive_successes INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_successes >= 0),
    last_reviewed_at TIMESTAMPTZ NOT NULL,
    scheduled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    stability REAL,    -- Forward-compatible FSRS parameter
    difficulty REAL,   -- Forward-compatible FSRS parameter
    algorithm_version SMALLINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_review_schedules_user_concept UNIQUE(user_id, concept_id)
);

-- Indexes for efficient queue queries and lookups
CREATE INDEX IF NOT EXISTS idx_review_schedules_user_due 
    ON public.review_schedules(user_id, due_at ASC);
CREATE INDEX IF NOT EXISTS idx_review_schedules_concept_id 
    ON public.review_schedules(concept_id);
CREATE INDEX IF NOT EXISTS idx_review_schedules_user_box 
    ON public.review_schedules(user_id, box_level);

-- 2. Row Level Security
ALTER TABLE public.review_schedules ENABLE ROW LEVEL SECURITY;

-- Service role policy: full access
DROP POLICY IF EXISTS "service_role full access on review_schedules" ON public.review_schedules;
CREATE POLICY "service_role full access on review_schedules"
    ON public.review_schedules
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated users: SELECT only (schedules are managed exclusively by secure projection RPCs)
DROP POLICY IF EXISTS "Users can view their own review schedules" ON public.review_schedules;
CREATE POLICY "Users can view their own review schedules"
    ON public.review_schedules
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Direct client INSERT / UPDATE / DELETE are forbidden (no policies for authenticated users).


-- 3. Deterministic Concept Review Schedule Projection RPC
-- Replays authoritative learning_events up to p_as_of using Leitner v1 rules.
-- Evaluates concept mastery over the SAME bounded event set for temporal consistency.
CREATE OR REPLACE FUNCTION public.project_review_schedule(
    p_user_id UUID,
    p_concept_id UUID,
    p_as_of TIMESTAMPTZ DEFAULT now()
)
RETURNS public.review_schedules AS $$
DECLARE
    v_as_of TIMESTAMPTZ;
    v_record RECORD;
    v_event_count INTEGER := 0;
    v_box_level INTEGER := 1;
    v_consecutive_successes INTEGER := 0;
    v_last_reviewed_at TIMESTAMPTZ := NULL;
    v_last_is_success BOOLEAN := FALSE;
    v_interval_days DOUBLE PRECISION := 1.0;
    v_due_at TIMESTAMPTZ;

    -- Bounded mastery computation variables
    v_attempts INTEGER := 0;
    v_correct INTEGER := 0;
    v_total_weight DOUBLE PRECISION := 0.0;
    v_weighted_score DOUBLE PRECISION := 0.0;
    v_lambda DOUBLE PRECISION := 0.0231049; -- ln(2)/30.0 days
    v_delta_days DOUBLE PRECISION;
    v_weight DOUBLE PRECISION;
    v_event_score DOUBLE PRECISION;
    v_mastery_score REAL := 0.0;

    v_result public.review_schedules;
BEGIN
    -- Security verification: Caller must own p_user_id or be service_role
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested review schedule';
    END IF;

    -- Verify concept exists and belongs to user
    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
        WHERE id = p_concept_id AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION 'Concept % not found or not owned by user %', p_concept_id, p_user_id;
    END IF;

    v_as_of := coalesce(p_as_of, now());

    -- Scan authoritative learning_events strictly up to v_as_of in chronological order
    FOR v_record IN
        SELECT rating, event_type, created_at
        FROM public.learning_events
        WHERE user_id = p_user_id
          AND concept_id = p_concept_id
          AND created_at <= v_as_of
        ORDER BY created_at ASC
    LOOP
        v_event_count := v_event_count + 1;
        v_last_reviewed_at := v_record.created_at;

        -- 1. Determine event correctness
        IF v_record.event_type = 'quiz_attempt' THEN
            v_last_is_success := (v_record.rating >= 3);
            v_event_score := CASE WHEN v_record.rating >= 3 THEN 1.0 ELSE 0.0 END;
        ELSE
            -- Graded recall / Socratic
            v_last_is_success := (v_record.rating >= 3);
            v_event_score := CASE v_record.rating
                WHEN 5 THEN 1.00
                WHEN 4 THEN 0.85
                WHEN 3 THEN 0.65
                WHEN 2 THEN 0.30
                ELSE 0.00
            END;
        END IF;

        -- 2. Leitner Box Transition:
        IF v_last_is_success THEN
            v_consecutive_successes := v_consecutive_successes + 1;
            v_box_level := LEAST(5, v_box_level + 1);
        ELSE
            -- FAILURE ALWAYS resets to Box 1 / 1 day; mastery floor is NEVER applied on failure
            v_consecutive_successes := 0;
            v_box_level := 1;
        END IF;

        -- 3. Accumulate recency-decayed mastery over the same bounded stream
        v_attempts := v_attempts + 1;
        IF v_last_is_success THEN
            v_correct := v_correct + 1;
        END IF;
        v_delta_days := GREATEST(0.0, EXTRACT(EPOCH FROM (v_as_of - v_record.created_at)) / 86400.0);
        v_weight := exp(-v_lambda * v_delta_days);
        v_weighted_score := v_weighted_score + (v_event_score * v_weight);
        v_total_weight := v_total_weight + v_weight;
    END LOOP;

    -- Zero-event concepts: no schedule row is created. Delete any existing stale row and return NULL.
    IF v_event_count = 0 THEN
        DELETE FROM public.review_schedules
        WHERE user_id = p_user_id AND concept_id = p_concept_id;
        RETURN NULL;
    END IF;

    -- 4. Calculate bounded mastery score at v_as_of
    IF v_attempts > 0 AND v_total_weight > 0.0 THEN
        v_mastery_score := LEAST(1.0, GREATEST(0.0, ((v_weighted_score / v_total_weight)::REAL) * LEAST(1.0, v_attempts / 3.0)));
    ELSE
        v_mastery_score := 0.0;
    END IF;

    -- 5. High-mastery modulation: ONLY if last outcome was SUCCESS and mastery >= 0.85
    IF v_last_is_success AND v_mastery_score >= 0.85 THEN
        v_box_level := GREATEST(2, v_box_level);
    END IF;

    -- 6. Map box level to interval days:
    -- Box 1: 1 day | Box 2: 3 days | Box 3: 7 days | Box 4: 21 days | Box 5: 60 days
    v_interval_days := CASE v_box_level
        WHEN 1 THEN 1.0
        WHEN 2 THEN 3.0
        WHEN 3 THEN 7.0
        WHEN 4 THEN 21.0
        WHEN 5 THEN 60.0
        ELSE 1.0
    END;

    -- 7. Compute due_at: last_reviewed_at + interval
    v_due_at := v_last_reviewed_at + (v_interval_days * INTERVAL '1 day');

    -- 8. Concurrency-safe upsert with timestamp gating
    INSERT INTO public.review_schedules (
        user_id,
        concept_id,
        box_level,
        interval_days,
        due_at,
        consecutive_successes,
        last_reviewed_at,
        scheduled_at,
        algorithm_version,
        updated_at
    )
    VALUES (
        p_user_id,
        p_concept_id,
        v_box_level,
        v_interval_days,
        v_due_at,
        v_consecutive_successes,
        v_last_reviewed_at,
        now(),
        1,
        now()
    )
    ON CONFLICT (user_id, concept_id) DO UPDATE
    SET
        box_level = EXCLUDED.box_level,
        interval_days = EXCLUDED.interval_days,
        due_at = EXCLUDED.due_at,
        consecutive_successes = EXCLUDED.consecutive_successes,
        last_reviewed_at = EXCLUDED.last_reviewed_at,
        scheduled_at = EXCLUDED.scheduled_at,
        algorithm_version = EXCLUDED.algorithm_version,
        updated_at = EXCLUDED.updated_at
    WHERE EXCLUDED.last_reviewed_at > review_schedules.last_reviewed_at
       OR (EXCLUDED.last_reviewed_at = review_schedules.last_reviewed_at AND EXCLUDED.scheduled_at >= review_schedules.scheduled_at)
       OR review_schedules.last_reviewed_at IS NULL
    RETURNING * INTO v_result;

    -- If upsert condition dropped the write due to a newer record, return current row
    IF v_result.id IS NULL THEN
        SELECT * INTO v_result
        FROM public.review_schedules
        WHERE user_id = p_user_id AND concept_id = p_concept_id;
    END IF;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;


-- 4. Full Rebuild & Stale-Row Reconciliation RPC
-- Recomputes review schedules for all concepts with events and purges stale/orphaned rows.
CREATE OR REPLACE FUNCTION public.rebuild_all_review_schedules(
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
            PERFORM public.project_review_schedule(p_user_id, v_concept_id, p_as_of);
            v_rebuilt_count := v_rebuilt_count + 1;
        END IF;
    END LOOP;

    -- 2. Stale reconciliation: Delete any review_schedules row that no longer has active events or concept
    WITH deleted_rows AS (
        DELETE FROM public.review_schedules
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


-- 5. Review Queue Retrieval RPC
-- Returns concepts due for review at p_as_of, sorted by due_at ASC (most overdue first).
CREATE OR REPLACE FUNCTION public.get_user_review_queue(
    p_user_id UUID,
    p_as_of TIMESTAMPTZ DEFAULT now(),
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    box_level INTEGER,
    interval_days DOUBLE PRECISION,
    due_at TIMESTAMPTZ,
    last_reviewed_at TIMESTAMPTZ,
    mastery_score REAL,
    is_overdue BOOLEAN
) AS $$
BEGIN
    -- Security verification
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested review queue';
    END IF;

    RETURN QUERY
    SELECT
        rs.concept_id,
        c.name AS concept_name,
        c.canonical_key,
        c.domain,
        rs.box_level,
        rs.interval_days,
        rs.due_at,
        rs.last_reviewed_at,
        coalesce(um.mastery_score, 0.0::REAL) AS mastery_score,
        (rs.due_at <= coalesce(p_as_of, now())) AS is_overdue
    FROM public.review_schedules rs
    JOIN public.concepts c ON c.id = rs.concept_id AND c.user_id = p_user_id
    LEFT JOIN public.user_mastery um ON um.concept_id = rs.concept_id AND um.user_id = p_user_id
    WHERE rs.user_id = p_user_id
      AND rs.due_at <= coalesce(p_as_of, now())
      AND c.status != 'deleted'
    ORDER BY rs.due_at ASC
    LIMIT GREATEST(1, coalesce(p_limit, 20));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
