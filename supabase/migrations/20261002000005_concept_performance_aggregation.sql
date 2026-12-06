-- Migration: 20261002000005_concept_performance_aggregation.sql
-- Layer 4 Phase 2: Concept Performance Factual Aggregation
-- Aggregates raw, append-only learning_events into deterministic factual metrics
-- without mutating or inventing mastery or review state.

CREATE OR REPLACE FUNCTION public.get_user_concept_performance(
    p_concept_id UUID,
    p_as_of TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
    concept_id UUID,
    user_id UUID,
    attempts_count BIGINT,
    correct_count BIGINT,
    incorrect_count BIGINT,
    accuracy_rate NUMERIC,
    avg_rating NUMERIC,
    latest_rating SMALLINT,
    avg_response_time_ms NUMERIC,
    last_attempt_at TIMESTAMPTZ,
    last_success_at TIMESTAMPTZ,
    last_failure_at TIMESTAMPTZ,
    cognitive_tier_distribution JSONB
) AS $$
DECLARE
    v_uid UUID;
    v_as_of TIMESTAMPTZ;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NULL THEN
        RETURN;
    END IF;

    v_as_of := coalesce(p_as_of, clock_timestamp());

    RETURN QUERY
    WITH event_subset AS (
        SELECT
            le.id,
            le.concept_id,
            le.rating,
            le.response_time_ms,
            le.cognitive_tier,
            le.created_at
        FROM public.learning_events le
        WHERE le.user_id = v_uid
          AND le.concept_id = p_concept_id
          AND le.created_at <= v_as_of
    ),
    tier_counts AS (
        SELECT
            coalesce(es.cognitive_tier, 'unclassified') AS tier,
            count(*)::INT AS cnt
        FROM event_subset es
        GROUP BY coalesce(es.cognitive_tier, 'unclassified')
    ),
    tier_json AS (
        SELECT coalesce(jsonb_object_agg(tier, cnt), '{}'::jsonb) AS dist
        FROM tier_counts
    ),
    summary AS (
        SELECT
            count(*)::BIGINT AS total_attempts,
            count(*) FILTER (WHERE es.rating >= 3)::BIGINT AS total_correct,
            count(*) FILTER (WHERE es.rating < 3)::BIGINT AS total_incorrect,
            round(avg(es.rating)::NUMERIC, 2) AS average_rating,
            round(avg(es.response_time_ms)::NUMERIC, 2) AS average_response_time,
            max(es.created_at) AS latest_attempt,
            max(es.created_at) FILTER (WHERE es.rating >= 3) AS latest_success,
            max(es.created_at) FILTER (WHERE es.rating < 3) AS latest_failure
        FROM event_subset es
    ),
    latest_event AS (
        SELECT es.rating AS last_rat
        FROM event_subset es
        ORDER BY es.created_at DESC, es.id DESC
        LIMIT 1
    )
    SELECT
        p_concept_id AS concept_id,
        v_uid AS user_id,
        coalesce(s.total_attempts, 0) AS attempts_count,
        coalesce(s.total_correct, 0) AS correct_count,
        coalesce(s.total_incorrect, 0) AS incorrect_count,
        CASE
            WHEN coalesce(s.total_attempts, 0) = 0 THEN 0.0
            ELSE round((coalesce(s.total_correct, 0)::NUMERIC / s.total_attempts::NUMERIC), 4)
        END AS accuracy_rate,
        coalesce(s.average_rating, 0.0) AS avg_rating,
        le.last_rat AS latest_rating,
        coalesce(s.average_response_time, 0.0) AS avg_response_time_ms,
        s.latest_attempt AS last_attempt_at,
        s.latest_success AS last_success_at,
        s.latest_failure AS last_failure_at,
        coalesce((SELECT dist FROM tier_json), '{}'::jsonb) AS cognitive_tier_distribution
    FROM summary s
    LEFT JOIN latest_event le ON true;
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER;

-- Grant execution to authenticated users and service_role
GRANT EXECUTE ON FUNCTION public.get_user_concept_performance(UUID, TIMESTAMPTZ) TO authenticated, service_role;
