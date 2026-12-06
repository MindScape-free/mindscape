-- Migration: 20261002000003_stateless_rate_limiter.sql
-- Layer 3: Shared PostgreSQL-backed sliding window rate limiter
-- Fulfills RULE-16 (Stateless Compute) without paid infrastructure (Redis).

CREATE TABLE IF NOT EXISTS public.rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 1,
    reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON public.rate_limits (reset_at);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Service role full access
DROP POLICY IF EXISTS "service_role full access on rate_limits" ON public.rate_limits;
CREATE POLICY "service_role full access on rate_limits"
    ON public.rate_limits
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Atomic sliding window rate-check RPC
CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_key TEXT,
    p_max_requests INTEGER,
    p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    v_now TIMESTAMPTZ := clock_timestamp();
    v_row public.rate_limits%ROWTYPE;
    v_allowed BOOLEAN;
    v_remaining INTEGER;
    v_reset_at TIMESTAMPTZ;
BEGIN
    -- Opportunistic cleanup of expired keys (1% chance per invocation to prevent table bloat)
    IF (random() < 0.05) THEN
        DELETE FROM public.rate_limits WHERE reset_at < v_now;
    END IF;

    SELECT * INTO v_row
    FROM public.rate_limits
    WHERE key = p_key
    FOR UPDATE;

    IF NOT FOUND OR v_now > v_row.reset_at THEN
        v_reset_at := v_now + (p_window_seconds || ' seconds')::INTERVAL;
        INSERT INTO public.rate_limits (key, count, reset_at)
        VALUES (p_key, 1, v_reset_at)
        ON CONFLICT (key) DO UPDATE
            SET count = 1, reset_at = EXCLUDED.reset_at;
        
        RETURN jsonb_build_object(
            'allowed', true,
            'remaining', p_max_requests - 1,
            'reset', extract(epoch from v_reset_at) * 1000
        );
    END IF;

    IF v_row.count >= p_max_requests THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'remaining', 0,
            'reset', extract(epoch from v_row.reset_at) * 1000
        );
    END IF;

    UPDATE public.rate_limits
    SET count = count + 1
    WHERE key = p_key;

    RETURN jsonb_build_object(
        'allowed', true,
        'remaining', p_max_requests - (v_row.count + 1),
        'reset', extract(epoch from v_row.reset_at) * 1000
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO authenticated, service_role, anon;
