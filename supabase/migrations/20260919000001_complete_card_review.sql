-- ─── Phase 13: Complete Card Review RPC ─────────────────────────────────────
-- Authoritative write path for spaced retrieval card_review events.
-- Contract C16: Concept Ownership & Review Eligibility (Gate N Revision 6 locked spec)
--
-- R6 Architecture (12-step sequence):
-- 1. Caller authorization: COALESCE(auth.role(), '') = 'service_role' OR (auth.uid() IS NOT NULL AND auth.uid() = p_user_id)
-- 2. Rating validation: p_rating BETWEEN 1 AND 5
-- 3. Concept ownership validation: concepts.user_id = p_user_id
-- 4. Pre-lock eligibility check: review_schedules row exists AND due_at <= v_now
-- 5. Two-key advisory lock: pg_advisory_xact_lock(hashtext(p_user_id::TEXT), hashtext(p_concept_id::TEXT))
-- 6. Authoritative post-lock re-read of last_reviewed_at AND due_at under transaction lock
-- 7. 60-second retry absorption: returns already_applied = TRUE, no duplicate event
-- 8. Post-lock eligibility re-validation: raises exception if due_at > v_now
-- 9. Insert exactly one learning_events row with event_type = 'card_review'
-- 10. Synchronous mastery projection (project_concept_mastery)
-- 11. Synchronous review schedule projection (project_review_schedule)
-- 12. Return resulting state (event_id, already_applied, resulting_mastery, new_box_level, event_created_at)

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
    -- ── Step 1: Caller authorization (R6 contract) ───────────────────────────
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

    -- ── Step 2: Rating validation ────────────────────────────────────────────
    IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
        RAISE EXCEPTION 'rating must be an integer between 1 and 5, got %', p_rating;
    END IF;

    -- ── Step 3: Concept ownership validation ─────────────────────────────────
    IF NOT EXISTS (
        SELECT 1 FROM public.concepts
         WHERE id = p_concept_id AND user_id = p_user_id
    ) THEN
        RAISE EXCEPTION 'unauthorized: concept does not belong to the authenticated user';
    END IF;

    -- ── Step 4: Pre-lock eligibility check (fast rejection) ──────────────────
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

    -- ── Step 5: Advisory lock — serializes concurrent requests for (user, concept) ──
    PERFORM pg_advisory_xact_lock(
        hashtext(p_user_id::TEXT),
        hashtext(p_concept_id::TEXT)
    );

    -- ── Step 6: Authoritative post-lock re-read (R6 TOCTOU fix) ──────────────
    SELECT last_reviewed_at, due_at
      INTO v_last_rev, v_due_at
      FROM public.review_schedules
     WHERE user_id = p_user_id AND concept_id = p_concept_id
     LIMIT 1;

    -- ── Step 7: 60-second duplicate-review window (product semantic) ─────────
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

    -- ── Step 8: Post-lock eligibility re-validation ──────────────────────────
    IF v_due_at IS NULL OR v_due_at > v_now THEN
        RAISE EXCEPTION 'ineligible: review is no longer due (due_at: %, now: %)', v_due_at, v_now;
    END IF;

    -- ── Step 9: Insert one learning event (within lock; server timestamp) ─────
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

    -- ── Step 10: Project mastery synchronously (within lock) ───────────────────
    PERFORM public.project_concept_mastery(p_user_id, p_concept_id, v_now);

    -- ── Step 11: Project review schedule synchronously (within lock) ─────────
    PERFORM public.project_review_schedule(p_user_id, p_concept_id, v_now);

    -- ── Step 12: Read resulting state post-projection (within lock) ───────────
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

-- Grant execute to authenticated users (anon is rejected inside the function)
GRANT EXECUTE ON FUNCTION public.complete_card_review(UUID, UUID, INTEGER)
    TO authenticated;

-- Grant to service_role for internal/admin usage
GRANT EXECUTE ON FUNCTION public.complete_card_review(UUID, UUID, INTEGER)
    TO service_role;

-- Revoke from anon explicitly for defense-in-depth
REVOKE EXECUTE ON FUNCTION public.complete_card_review(UUID, UUID, INTEGER)
    FROM anon;

COMMENT ON FUNCTION public.complete_card_review IS
'Phase 13 / Contract C16: Atomic card review completion with ownership validation, '
'two-key advisory locking, TOCTOU-safe due_at gating, 60-second retry absorption, '
'and synchronous mastery + review schedule projections. '
'Returns TABLE (event_id UUID, already_applied BOOLEAN, resulting_mastery NUMERIC, new_box_level INTEGER, event_created_at TIMESTAMPTZ).';
