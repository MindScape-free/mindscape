-- ─── Migration 47: Global Concept Ownership Reconciliation ───────────────────
-- Aligns live PostgreSQL schema and RPCs with the locked architecture:
-- "CONCEPTS ARE GLOBAL CANONICAL KNOWLEDGE ENTITIES"
--
-- 1. concepts.user_id becomes nullable (creator / provenance metadata only).
-- 2. concepts RLS permits authenticated users to SELECT active concepts.
-- 3. map_concepts RLS requires map ownership, NOT concept ownership.
-- 4. learning_events RLS validates concept exists and is active, NOT user-owned.
-- 5. RPCs (complete_card_review, mastery, review_schedules, graph, search)
--    scope learning state strictly by user_id, decoupling concept identity.

-- ── 1. Nullable concepts.user_id ─────────────────────────────────────────────
ALTER TABLE public.concepts ALTER COLUMN user_id DROP NOT NULL;

-- ── 2. Concepts Table RLS ───────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users can view their own non-deleted concepts" ON public.concepts;
DROP POLICY IF EXISTS "Users can view all active concepts" ON public.concepts;
CREATE POLICY "Users can view all active concepts"
    ON public.concepts
    FOR SELECT
    TO authenticated
    USING (status != 'deleted');

DROP POLICY IF EXISTS "Users can insert their own concepts" ON public.concepts;
DROP POLICY IF EXISTS "Users can insert concepts" ON public.concepts;
CREATE POLICY "Users can insert concepts"
    ON public.concepts
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

-- ── 3. Map Concepts Junction RLS ────────────────────────────────────────────
-- Map ownership determines authorization to attach a concept; concept is global.
DROP POLICY IF EXISTS "Users can insert their own map concepts with cross-ownership" ON public.map_concepts;
CREATE POLICY "Users can insert their own map concepts with cross-ownership"
    ON public.map_concepts
    FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.mindmaps m
            WHERE m.id = map_id AND m.user_id = auth.uid()
        )
        AND EXISTS (
            SELECT 1 FROM public.concepts c
            WHERE c.id = concept_id AND c.status != 'deleted'
        )
    );

DROP POLICY IF EXISTS "Users can update their own map concepts with cross-ownership" ON public.map_concepts;
CREATE POLICY "Users can update their own map concepts with cross-ownership"
    ON public.map_concepts
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.mindmaps m
            WHERE m.id = map_id AND m.user_id = auth.uid()
        )
        AND EXISTS (
            SELECT 1 FROM public.concepts c
            WHERE c.id = concept_id AND c.status != 'deleted'
        )
    );

-- ── 4. Learning Events RLS ──────────────────────────────────────────────────
-- Append-only event ledger requires concept to exist and be active, not user-owned.
DROP POLICY IF EXISTS "Users can insert their own learning events" ON public.learning_events;
CREATE POLICY "Users can insert their own learning events"
    ON public.learning_events
    FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        AND (
            concept_id IS NULL OR EXISTS (
                SELECT 1 FROM public.concepts c
                WHERE c.id = concept_id AND c.status != 'deleted'
            )
        )
        AND (
            map_id IS NULL OR EXISTS (
                SELECT 1 FROM public.mindmaps m
                WHERE m.id = map_id AND m.user_id = auth.uid()
            )
        )
    );

-- ── 5. Concept Embeddings RLS ───────────────────────────────────────────────
-- Embeddings are read-accessible to authenticated users for active concepts.
DROP POLICY IF EXISTS "Users can view their own concept embeddings" ON public.concept_embeddings;
DROP POLICY IF EXISTS "Users can view active concept embeddings" ON public.concept_embeddings;
CREATE POLICY "Users can view active concept embeddings"
    ON public.concept_embeddings
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.concepts c
            WHERE c.id = concept_id AND c.status != 'deleted'
        )
    );

-- ── 6. RPC: complete_card_review ───────────────────────────────────────────
-- Authoritative write path for spaced retrieval reviews.
-- Authorization: caller owns p_user_id.
-- Concept validation: concept exists globally and is active.
-- Context validation: user owns a review schedule for this concept.
CREATE OR REPLACE FUNCTION public.complete_card_review(
    p_user_id UUID,
    p_concept_id UUID,
    p_rating INTEGER
)
RETURNS TABLE (
    event_id UUID,
    already_applied BOOLEAN,
    resulting_mastery NUMERIC,
    new_box_level INTEGER,
    event_created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_event_id UUID;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_last_rev TIMESTAMPTZ;
    v_due_at TIMESTAMPTZ;
    v_mastery NUMERIC;
    v_box INTEGER;
BEGIN
    -- Step 1: Caller authorization
    IF COALESCE(auth.role(), '') = 'service_role'
       OR (
           auth.uid() IS NOT NULL
           AND auth.uid() = p_user_id
       )
    THEN
        NULL;
    ELSE
        RAISE EXCEPTION 'unauthorized: caller does not own the supplied user_id';
    END IF;

    -- Step 2: Rating validation
    IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
        RAISE EXCEPTION 'rating must be an integer between 1 and 5, got %', p_rating;
    END IF;

    -- Step 3: Global concept existence and active status validation
    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
         WHERE id = p_concept_id AND status != 'deleted'
    ) THEN
        RAISE EXCEPTION 'unauthorized: concept not found or deleted';
    END IF;

    -- Step 4: Pre-lock user learning context & eligibility check
    SELECT due_at INTO v_due_at
      FROM public.review_schedules
     WHERE user_id = p_user_id AND concept_id = p_concept_id
     LIMIT 1;

    IF v_due_at IS NULL THEN
        RAISE EXCEPTION 'ineligible: no review schedule exists for this concept';
    END IF;

    IF v_due_at > v_now THEN
        RAISE EXCEPTION 'ineligible: review is not yet due (due_at: %, now: %)', v_due_at, v_now;
    END IF;

    -- Step 5: Advisory lock — serializes concurrent requests for (user, concept)
    PERFORM pg_advisory_xact_lock(
        hashtext(p_user_id::TEXT),
        hashtext(p_concept_id::TEXT)
    );

    -- Step 6: Authoritative post-lock re-read
    SELECT last_reviewed_at, due_at
      INTO v_last_rev, v_due_at
      FROM public.review_schedules
     WHERE user_id = p_user_id AND concept_id = p_concept_id
     LIMIT 1;

    -- Step 7: 60-second duplicate-review window
    IF v_last_rev IS NOT NULL AND v_last_rev >= (v_now - INTERVAL '60 seconds') THEN
        SELECT mastery_score INTO v_mastery FROM public.user_mastery
         WHERE user_id = p_user_id AND concept_id = p_concept_id LIMIT 1;
        SELECT box_level INTO v_box FROM public.review_schedules
         WHERE user_id = p_user_id AND concept_id = p_concept_id LIMIT 1;

        RETURN QUERY SELECT
            NULL::UUID,
            TRUE,
            COALESCE(v_mastery, 0.0),
            COALESCE(v_box, 1),
            v_last_rev;
        RETURN;
    END IF;

    -- Step 8: Post-lock eligibility re-validation
    IF v_due_at IS NULL OR v_due_at > v_now THEN
        RAISE EXCEPTION 'ineligible: review is no longer due (due_at: %, now: %)', v_due_at, v_now;
    END IF;

    -- Step 9: Insert one learning event
    INSERT INTO public.learning_events (
        user_id, concept_id, event_type, rating,
        cognitive_tier, metadata, created_at
    )
    VALUES (
        p_user_id, p_concept_id, 'card_review', p_rating,
        'remember', jsonb_build_object('source', 'study_session_v1'),
        v_now
    )
    RETURNING id INTO v_event_id;

    -- Step 10: Project mastery synchronously
    PERFORM public.project_concept_mastery(p_user_id, p_concept_id, v_now);

    -- Step 11: Project review schedule synchronously
    PERFORM public.project_review_schedule(p_user_id, p_concept_id, v_now);

    -- Step 12: Read resulting state post-projection
    SELECT mastery_score INTO v_mastery FROM public.user_mastery
     WHERE user_id = p_user_id AND concept_id = p_concept_id LIMIT 1;
    SELECT box_level INTO v_box FROM public.review_schedules
     WHERE user_id = p_user_id AND concept_id = p_concept_id LIMIT 1;

    RETURN QUERY SELECT
        v_event_id,
        FALSE,
        COALESCE(v_mastery, 0.0),
        COALESCE(v_box, 1),
        v_now;
    RETURN;
END;
$$;

-- ── 7. RPC: project_concept_mastery ─────────────────────────────────────────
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

    -- Verify concept exists globally and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
        WHERE id = p_concept_id AND status != 'deleted'
    ) THEN
        RAISE EXCEPTION 'Concept % not found or deleted', p_concept_id;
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

        IF v_record.event_type = 'quiz_attempt' THEN
            IF v_record.rating >= 3 THEN
                v_correct := v_correct + 1;
                v_event_score := 1.0;
            ELSE
                v_event_score := 0.0;
            END IF;
        ELSE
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

        v_delta_days := GREATEST(0.0, EXTRACT(EPOCH FROM (v_as_of - v_record.created_at)) / 86400.0);
        v_weight := exp(-v_lambda * v_delta_days);

        v_weighted_score := v_weighted_score + (v_event_score * v_weight);
        v_total_weight := v_total_weight + v_weight;
    END LOOP;

    IF v_attempts > 0 AND v_total_weight > 0.0 THEN
        v_raw_score := (v_weighted_score / v_total_weight)::REAL;
        v_final_mastery := LEAST(1.0, GREATEST(0.0, v_raw_score * LEAST(1.0, v_attempts / 3.0)));
    ELSE
        v_final_mastery := 0.0;
    END IF;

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
    ON CONFLICT (user_id, concept_id) DO UPDATE SET
        mastery_score = EXCLUDED.mastery_score,
        attempts_count = EXCLUDED.attempts_count,
        correct_count = EXCLUDED.correct_count,
        last_attempt_at = EXCLUDED.last_attempt_at,
        last_rating = EXCLUDED.last_rating,
        algorithm_version = EXCLUDED.algorithm_version,
        updated_at = EXCLUDED.updated_at
    WHERE public.user_mastery.last_attempt_at IS NULL
       OR EXCLUDED.last_attempt_at >= public.user_mastery.last_attempt_at;

    SELECT * INTO v_result
    FROM public.user_mastery
    WHERE user_id = p_user_id AND concept_id = p_concept_id;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 8. RPC: rebuild_all_user_mastery ────────────────────────────────────────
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
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested user data';
    END IF;

    FOR v_concept_id IN
        SELECT DISTINCT concept_id
        FROM public.learning_events
        WHERE user_id = p_user_id
          AND concept_id IS NOT NULL
    LOOP
        IF EXISTS (SELECT 1 FROM public.concepts WHERE id = v_concept_id AND status != 'deleted') THEN
            PERFORM public.project_concept_mastery(p_user_id, v_concept_id, p_as_of);
            v_rebuilt_count := v_rebuilt_count + 1;
        END IF;
    END LOOP;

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
                  WHERE status != 'deleted'
              )
          )
        RETURNING id
    )
    SELECT count(*)::INTEGER INTO v_deleted_stale_count FROM deleted_rows;

    RETURN QUERY SELECT v_rebuilt_count, v_deleted_stale_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 9. RPC: project_review_schedule ─────────────────────────────────────────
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

    v_attempts INTEGER := 0;
    v_correct INTEGER := 0;
    v_total_weight DOUBLE PRECISION := 0.0;
    v_weighted_score DOUBLE PRECISION := 0.0;
    v_lambda DOUBLE PRECISION := 0.0231049;
    v_delta_days DOUBLE PRECISION;
    v_weight DOUBLE PRECISION;
    v_event_score DOUBLE PRECISION;
    v_mastery_score REAL := 0.0;

    v_result public.review_schedules;
BEGIN
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested review schedule';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
        WHERE id = p_concept_id AND status != 'deleted'
    ) THEN
        RAISE EXCEPTION 'Concept % not found or deleted', p_concept_id;
    END IF;

    v_as_of := coalesce(p_as_of, now());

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

        IF v_record.event_type = 'quiz_attempt' THEN
            v_last_is_success := (v_record.rating >= 3);
            v_event_score := CASE WHEN v_record.rating >= 3 THEN 1.0 ELSE 0.0 END;
        ELSE
            v_last_is_success := (v_record.rating >= 3);
            v_event_score := CASE v_record.rating
                WHEN 5 THEN 1.00
                WHEN 4 THEN 0.85
                WHEN 3 THEN 0.65
                WHEN 2 THEN 0.30
                ELSE 0.00
            END;
        END IF;

        IF v_last_is_success THEN
            v_consecutive_successes := v_consecutive_successes + 1;
            v_box_level := LEAST(5, v_box_level + 1);
        ELSE
            v_consecutive_successes := 0;
            v_box_level := 1;
        END IF;

        v_attempts := v_attempts + 1;
        IF v_last_is_success THEN
            v_correct := v_correct + 1;
        END IF;
        v_delta_days := GREATEST(0.0, EXTRACT(EPOCH FROM (v_as_of - v_record.created_at)) / 86400.0);
        v_weight := exp(-v_lambda * v_delta_days);
        v_weighted_score := v_weighted_score + (v_event_score * v_weight);
        v_total_weight := v_total_weight + v_weight;
    END LOOP;

    IF v_event_count = 0 THEN
        v_due_at := v_as_of;
        v_interval_days := 1.0;
        v_box_level := 1;
    ELSE
        IF v_attempts > 0 AND v_total_weight > 0.0 THEN
            v_mastery_score := LEAST(1.0, GREATEST(0.0, ((v_weighted_score / v_total_weight)::REAL) * LEAST(1.0, v_attempts / 3.0)));
        ELSE
            v_mastery_score := 0.0;
        END IF;

        v_interval_days := CASE v_box_level
            WHEN 1 THEN 1.0
            WHEN 2 THEN 3.0
            WHEN 3 THEN 7.0
            WHEN 4 THEN 14.0
            WHEN 5 THEN 30.0
            ELSE 1.0
        END;

        IF v_last_is_success AND v_mastery_score >= 0.85 THEN
            v_interval_days := v_interval_days * 1.5;
        END IF;

        v_due_at := v_last_reviewed_at + (v_interval_days * INTERVAL '1 day');
    END IF;

    INSERT INTO public.review_schedules (
        user_id,
        concept_id,
        box_level,
        interval_days,
        due_at,
        last_reviewed_at,
        consecutive_successes,
        algorithm_version,
        updated_at
    )
    VALUES (
        p_user_id,
        p_concept_id,
        v_box_level,
        v_interval_days,
        v_due_at,
        v_last_reviewed_at,
        v_consecutive_successes,
        1,
        now()
    )
    ON CONFLICT (user_id, concept_id) DO UPDATE SET
        box_level = EXCLUDED.box_level,
        interval_days = EXCLUDED.interval_days,
        due_at = EXCLUDED.due_at,
        last_reviewed_at = EXCLUDED.last_reviewed_at,
        consecutive_successes = EXCLUDED.consecutive_successes,
        algorithm_version = EXCLUDED.algorithm_version,
        updated_at = EXCLUDED.updated_at
    WHERE public.review_schedules.last_reviewed_at IS NULL
       OR EXCLUDED.last_reviewed_at IS NULL
       OR EXCLUDED.last_reviewed_at >= public.review_schedules.last_reviewed_at;

    SELECT * INTO v_result
    FROM public.review_schedules
    WHERE user_id = p_user_id AND concept_id = p_concept_id;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 10. RPC: rebuild_all_review_schedules ───────────────────────────────────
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
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested user data';
    END IF;

    FOR v_concept_id IN
        SELECT DISTINCT concept_id
        FROM public.learning_events
        WHERE user_id = p_user_id
          AND concept_id IS NOT NULL
    LOOP
        IF EXISTS (SELECT 1 FROM public.concepts WHERE id = v_concept_id AND status != 'deleted') THEN
            PERFORM public.project_review_schedule(p_user_id, v_concept_id, p_as_of);
            v_rebuilt_count := v_rebuilt_count + 1;
        END IF;
    END LOOP;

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
                  WHERE status != 'deleted'
              )
          )
        RETURNING id
    )
    SELECT count(*)::INTEGER INTO v_deleted_stale_count FROM deleted_rows;

    RETURN QUERY SELECT v_rebuilt_count, v_deleted_stale_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 11. RPC: get_user_review_queue ──────────────────────────────────────────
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
    JOIN public.concepts c ON c.id = rs.concept_id AND c.status != 'deleted'
    LEFT JOIN public.user_mastery um ON um.concept_id = rs.concept_id AND um.user_id = p_user_id
    WHERE rs.user_id = p_user_id
      AND rs.due_at <= coalesce(p_as_of, now())
    ORDER BY rs.due_at ASC
    LIMIT GREATEST(1, coalesce(p_limit, 20));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 12. RPC: get_concept_subgraph ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_concept_subgraph(
    p_user_id UUID,
    p_root_concept_id UUID,
    p_max_depth INTEGER DEFAULT 2,
    p_max_nodes INTEGER DEFAULT 50
)
RETURNS JSONB AS $$
DECLARE
    v_max_depth INTEGER;
    v_max_nodes INTEGER;
    v_result JSONB;
BEGIN
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested concept subgraph';
    END IF;

    v_max_depth := LEAST(GREATEST(COALESCE(p_max_depth, 2), 1), 5);
    v_max_nodes := LEAST(GREATEST(COALESCE(p_max_nodes, 50), 1), 100);

    IF NOT EXISTS (
        SELECT 1 FROM public.concepts 
        WHERE id = p_root_concept_id 
          AND status != 'deleted'
    ) THEN
        RETURN NULL;
    END IF;

    WITH RECURSIVE graph_walk AS (
        SELECT 
            c.id AS concept_id,
            0 AS depth,
            ARRAY[c.id] AS path
        FROM public.concepts c
        WHERE c.id = p_root_concept_id 
          AND c.status != 'deleted'

        UNION

        SELECT 
            neighbor.next_id AS concept_id,
            gw.depth + 1 AS depth,
            gw.path || neighbor.next_id AS path
        FROM graph_walk gw
        JOIN LATERAL (
            SELECT e.target_concept_id AS next_id
            FROM public.concept_edges e
            JOIN public.concepts tc ON tc.id = e.target_concept_id AND tc.status != 'deleted'
            WHERE e.user_id = p_user_id AND e.source_concept_id = gw.concept_id

            UNION

            SELECT e.source_concept_id AS next_id
            FROM public.concept_edges e
            JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.status != 'deleted'
            WHERE e.user_id = p_user_id AND e.target_concept_id = gw.concept_id

            UNION

            SELECT CASE WHEN e.source_concept_id = gw.concept_id THEN e.target_concept_id ELSE e.source_concept_id END AS next_id
            FROM public.concept_edges e
            JOIN public.concepts oc ON oc.id = (CASE WHEN e.source_concept_id = gw.concept_id THEN e.target_concept_id ELSE e.source_concept_id END)
                 AND oc.status != 'deleted'
            WHERE e.user_id = p_user_id 
              AND e.relation_type = 'related_to'
              AND (e.source_concept_id = gw.concept_id OR e.target_concept_id = gw.concept_id)
        ) neighbor ON true
        WHERE gw.depth < v_max_depth
          AND NOT (neighbor.next_id = ANY(gw.path))
    ),
    unique_nodes AS (
        SELECT concept_id, MIN(depth) AS depth
        FROM graph_walk
        GROUP BY concept_id
        ORDER BY MIN(depth) ASC
        LIMIT v_max_nodes
    ),
    node_payload AS (
        SELECT 
            un.concept_id,
            un.depth,
            c.name,
            c.canonical_key,
            c.domain,
            c.description,
            um.mastery_score AS mastery_score
        FROM unique_nodes un
        JOIN public.concepts c ON c.id = un.concept_id
        LEFT JOIN public.user_mastery um ON um.concept_id = un.concept_id AND um.user_id = p_user_id
    ),
    edge_payload AS (
        SELECT DISTINCT
            e.id,
            e.source_concept_id,
            e.target_concept_id,
            e.relation_type,
            e.weight,
            e.metadata
        FROM public.concept_edges e
        JOIN unique_nodes un1 ON un1.concept_id = e.source_concept_id
        JOIN unique_nodes un2 ON un2.concept_id = e.target_concept_id
        WHERE e.user_id = p_user_id
    )
    SELECT jsonb_build_object(
        'root_concept_id', p_root_concept_id,
        'nodes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', np.concept_id,
                'name', np.name,
                'canonical_key', np.canonical_key,
                'domain', np.domain,
                'description', np.description,
                'depth', np.depth,
                'mastery_score', COALESCE(np.mastery_score, 0.0)
            ) ORDER BY np.depth ASC, np.name ASC)
            FROM node_payload np
        ), '[]'::jsonb),
        'edges', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', ep.id,
                'source_concept_id', ep.source_concept_id,
                'target_concept_id', ep.target_concept_id,
                'relation_type', ep.relation_type,
                'weight', ep.weight,
                'metadata', ep.metadata
            ))
            FROM edge_payload ep
        ), '[]'::jsonb)
    ) INTO v_result;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 13. RPC: get_concept_prerequisites ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_concept_prerequisites(
    p_user_id UUID,
    p_target_concept_id UUID,
    p_max_depth INTEGER DEFAULT 5
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    prerequisite_depth INTEGER,
    sort_order INTEGER,
    is_cycle BOOLEAN,
    cycle_nodes UUID[]
) AS $$
DECLARE
    v_max_depth INTEGER;
BEGIN
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested concept prerequisites';
    END IF;

    v_max_depth := LEAST(GREATEST(COALESCE(p_max_depth, 5), 1), 10);

    RETURN QUERY
    WITH RECURSIVE prereq_walk AS (
        SELECT 
            e.source_concept_id AS current_concept_id,
            1 AS step_depth,
            ARRAY[p_target_concept_id, e.source_concept_id] AS path,
            false AS cycle_flag
        FROM public.concept_edges e
        JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.status != 'deleted'
        WHERE e.user_id = p_user_id
          AND e.target_concept_id = p_target_concept_id
          AND e.relation_type = 'prerequisite_of'

        UNION ALL

        SELECT 
            e.source_concept_id AS current_concept_id,
            pw.step_depth + 1 AS step_depth,
            pw.path || e.source_concept_id AS path,
            (e.source_concept_id = ANY(pw.path)) AS cycle_flag
        FROM prereq_walk pw
        JOIN public.concept_edges e ON e.user_id = p_user_id 
             AND e.target_concept_id = pw.current_concept_id 
             AND e.relation_type = 'prerequisite_of'
        JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.status != 'deleted'
        WHERE pw.step_depth < v_max_depth
          AND NOT pw.cycle_flag
    ),
    cycle_detection AS (
        SELECT 
            COALESCE(bool_or(pw.cycle_flag), false) AS has_cycle,
            COALESCE((SELECT pw2.path FROM prereq_walk pw2 WHERE pw2.cycle_flag LIMIT 1), '{}'::uuid[]) AS detected_cycle_nodes
        FROM prereq_walk pw
    ),
    aggregated_prereqs AS (
        SELECT 
            pw.current_concept_id AS cid,
            MAX(pw.step_depth) AS max_depth
        FROM prereq_walk pw
        WHERE pw.current_concept_id != p_target_concept_id
        GROUP BY pw.current_concept_id
    )
    SELECT 
        c.id AS concept_id,
        c.name AS concept_name,
        c.canonical_key,
        c.domain,
        ap.max_depth AS prerequisite_depth,
        ROW_NUMBER() OVER (ORDER BY ap.max_depth DESC, c.canonical_key ASC)::INTEGER AS sort_order,
        cd.has_cycle AS is_cycle,
        cd.detected_cycle_nodes AS cycle_nodes
    FROM aggregated_prereqs ap
    CROSS JOIN cycle_detection cd
    JOIN public.concepts c ON c.id = ap.cid
    WHERE c.status != 'deleted'
    ORDER BY ap.max_depth DESC, c.canonical_key ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 14. RPC: match_user_concepts & hybrid_search_user_concepts ──────────────
CREATE OR REPLACE FUNCTION public.match_user_concepts(
    p_user_id UUID,
    p_query_embedding vector(1536),
    p_match_threshold DOUBLE PRECISION DEFAULT 0.5,
    p_match_count INTEGER DEFAULT 10
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    description TEXT,
    similarity DOUBLE PRECISION
) AS $$
BEGIN
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested concept embeddings';
    END IF;

    RETURN QUERY
    SELECT
        c.id AS concept_id,
        c.name AS concept_name,
        c.canonical_key,
        c.domain,
        c.description,
        GREATEST(0.0, LEAST(1.0, 1.0 - (ce.embedding <=> p_query_embedding))) AS similarity
    FROM public.concept_embeddings ce
    JOIN public.concepts c ON c.id = ce.concept_id AND c.status != 'deleted'
    WHERE ce.user_id = p_user_id
      AND (1.0 - (ce.embedding <=> p_query_embedding)) >= p_match_threshold
    ORDER BY ce.embedding <=> p_query_embedding ASC
    LIMIT GREATEST(1, coalesce(p_match_count, 10));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.hybrid_search_user_concepts(
    p_user_id UUID,
    p_query TEXT,
    p_query_embedding vector(1536) DEFAULT NULL,
    p_limit INTEGER DEFAULT 10,
    p_fts_weight DOUBLE PRECISION DEFAULT 0.5,
    p_vector_weight DOUBLE PRECISION DEFAULT 0.5
)
RETURNS TABLE (
    concept_id UUID,
    concept_name TEXT,
    canonical_key TEXT,
    domain TEXT,
    description TEXT,
    fts_rank REAL,
    similarity DOUBLE PRECISION,
    combined_score DOUBLE PRECISION
) AS $$
DECLARE
    v_clean_query TEXT;
    v_tsquery tsquery;
    v_total_weight DOUBLE PRECISION;
BEGIN
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested search scope';
    END IF;

    IF p_fts_weight < 0.0 OR p_vector_weight < 0.0 OR (p_fts_weight + p_vector_weight) <= 0.0 THEN
        RAISE EXCEPTION 'Invalid search weights: weights must be non-negative and sum to greater than 0';
    END IF;

    v_total_weight := p_fts_weight + p_vector_weight;
    v_clean_query := trim(coalesce(p_query, ''));

    IF length(v_clean_query) > 0 THEN
        v_tsquery := plainto_tsquery('english', v_clean_query);
    ELSE
        v_tsquery := NULL;
    END IF;

    RETURN QUERY
    WITH candidate_pool AS (
        SELECT
            c.id AS cid,
            c.name AS cname,
            c.canonical_key AS ckey,
            c.domain AS cdomain,
            c.description AS cdesc,
            CASE
                WHEN v_tsquery IS NOT NULL AND c.fts @@ v_tsquery THEN ts_rank_cd(c.fts, v_tsquery)
                ELSE 0.0::REAL
            END AS raw_fts_rank,
            CASE
                WHEN p_query_embedding IS NOT NULL AND ce.embedding IS NOT NULL THEN
                    GREATEST(0.0, LEAST(1.0, 1.0 - (ce.embedding <=> p_query_embedding)))
                ELSE 0.0::DOUBLE PRECISION
            END AS raw_similarity
        FROM public.concepts c
        LEFT JOIN public.concept_embeddings ce ON ce.concept_id = c.id AND ce.user_id = p_user_id
        WHERE c.status != 'deleted'
          AND (
              (v_tsquery IS NOT NULL AND c.fts @@ v_tsquery)
              OR (p_query_embedding IS NOT NULL AND ce.embedding IS NOT NULL AND (1.0 - (ce.embedding <=> p_query_embedding)) >= 0.3)
              OR (v_tsquery IS NULL AND p_query_embedding IS NULL)
          )
    ),
    stats AS (
        SELECT COALESCE(MAX(raw_fts_rank), 0.0::REAL) AS max_fts FROM candidate_pool
    ),
    scored_pool AS (
        SELECT
            cp.cid,
            cp.cname,
            cp.ckey,
            cp.cdomain,
            cp.cdesc,
            cp.raw_fts_rank,
            cp.raw_similarity,
            CASE
                WHEN s.max_fts > 0.0::REAL THEN (cp.raw_fts_rank / s.max_fts)::DOUBLE PRECISION
                ELSE 0.0::DOUBLE PRECISION
            END AS norm_fts,
            cp.raw_similarity AS norm_similarity
        FROM candidate_pool cp
        CROSS JOIN stats s
    )
    SELECT
        sp.cid AS concept_id,
        sp.cname AS concept_name,
        sp.ckey AS canonical_key,
        sp.cdomain AS domain,
        sp.cdesc AS description,
        sp.raw_fts_rank AS fts_rank,
        sp.raw_similarity AS similarity,
        ((sp.norm_fts * p_fts_weight) + (sp.norm_similarity * p_vector_weight)) / v_total_weight AS combined_score
    FROM scored_pool sp
    ORDER BY ((sp.norm_fts * p_fts_weight) + (sp.norm_similarity * p_vector_weight)) / v_total_weight DESC
    LIMIT GREATEST(1, coalesce(p_limit, 10));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ── 15. RPC: search_knowledge_base ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_knowledge_base(
    p_query TEXT,
    p_limit INTEGER DEFAULT 20,
    p_scope TEXT DEFAULT 'all'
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
BEGIN
    v_clean_query := trim(coalesce(p_query, ''));
    IF v_clean_query = '' THEN
        RETURN;
    END IF;

    v_uid := auth.uid();
    p_scope := lower(coalesce(p_scope, 'all'));

    v_parsed_query := websearch_to_tsquery('english', v_clean_query);
    IF v_parsed_query IS NULL OR v_parsed_query = ''::tsquery THEN
        v_parsed_query := plainto_tsquery('english', v_clean_query);
    END IF;

    IF v_parsed_query IS NULL OR v_parsed_query = ''::tsquery THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH matches AS (
        -- 1. Mindmaps
        SELECT
            m.id AS c_item_id,
            'mindmap'::TEXT AS c_item_type,
            m.title AS c_title,
            substring(coalesce(m.summary, '') from 1 for 300) AS c_snippet,
            'mindmap'::TEXT AS c_domain,
            m.is_public AS c_is_public,
            ts_rank_cd(m.fts, v_parsed_query) AS c_rank,
            m.created_at AS c_created_at
        FROM public.mindmaps m
        WHERE (m.is_public = true OR (v_uid IS NOT NULL AND m.user_id = v_uid))
          AND p_scope IN ('all', 'mindmaps')
          AND m.fts @@ v_parsed_query

        UNION ALL

        -- 2. Global Concepts
        SELECT
            c.id AS c_item_id,
            'concept'::TEXT AS c_item_type,
            c.name AS c_title,
            substring(coalesce(c.description, '') from 1 for 300) AS c_snippet,
            c.domain AS c_domain,
            true AS c_is_public,
            ts_rank_cd(c.fts, v_parsed_query) AS c_rank,
            c.created_at AS c_created_at
        FROM public.concepts c
        WHERE v_uid IS NOT NULL
          AND c.status != 'deleted'
          AND p_scope IN ('all', 'concepts')
          AND c.fts @@ v_parsed_query

        UNION ALL

        -- 3. User's Map Source Metadata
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
    )
    SELECT
        m.c_item_id AS item_id,
        m.c_item_type AS item_type,
        m.c_title AS title,
        m.c_snippet AS snippet,
        m.c_domain AS domain,
        m.c_is_public AS is_public,
        m.c_rank AS rank,
        m.c_created_at AS created_at
    FROM matches m
    ORDER BY m.c_rank DESC, m.c_created_at DESC
    LIMIT GREATEST(1, coalesce(p_limit, 20));
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER;
