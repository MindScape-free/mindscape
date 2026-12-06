-- ─── Phase 4: Learning Events (learning_events) ─────────────────────────
-- Implements the append-only factual learning telemetry foundation.
--
-- Core Invariants:
-- 1. learning_events is an immutable, append-only factual ledger.
-- 2. Ordinary users cannot UPDATE or DELETE individual learning events.
-- 3. Account deletion is the sole deletion path (ON DELETE CASCADE from auth.users).
-- 4. Learning events reference concepts (concept_id), maps (map_id), and canvas nodes (node_id).
-- 5. Does not store mutable mastery, FSRS, or derived review schedules.

CREATE TABLE IF NOT EXISTS public.learning_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    concept_id UUID REFERENCES public.concepts(id) ON DELETE SET NULL,
    map_id UUID REFERENCES public.mindmaps(id) ON DELETE SET NULL,
    node_id UUID,
    event_type TEXT NOT NULL,
    rating SMALLINT NOT NULL,
    response_time_ms INTEGER,
    cognitive_tier TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_learning_events_event_type CHECK (length(trim(event_type)) > 0),
    CONSTRAINT chk_learning_events_rating CHECK (rating >= 1 AND rating <= 5)
);

-- Indexes on learning_events for efficient telemetry queries and future derived projections
CREATE INDEX IF NOT EXISTS idx_learning_events_user_id ON public.learning_events(user_id);
CREATE INDEX IF NOT EXISTS idx_learning_events_concept_id ON public.learning_events(concept_id);
CREATE INDEX IF NOT EXISTS idx_learning_events_user_concept ON public.learning_events(user_id, concept_id);
CREATE INDEX IF NOT EXISTS idx_learning_events_map_id ON public.learning_events(map_id);
CREATE INDEX IF NOT EXISTS idx_learning_events_created_at ON public.learning_events(created_at);
CREATE INDEX IF NOT EXISTS idx_learning_events_event_type ON public.learning_events(event_type);

-- Enable Row Level Security
ALTER TABLE public.learning_events ENABLE ROW LEVEL SECURITY;

-- 1. Service role full access
DROP POLICY IF EXISTS "service_role full access on learning_events" ON public.learning_events;
CREATE POLICY "service_role full access on learning_events"
    ON public.learning_events
    TO service_role
    USING (true)
    WITH CHECK (true);

-- 2. Authenticated user SELECT: Users can only view their own learning events
DROP POLICY IF EXISTS "Users can view their own learning events" ON public.learning_events;
CREATE POLICY "Users can view their own learning events"
    ON public.learning_events
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- 3. Authenticated user INSERT: Users can append their own learning events
-- Cross-table ownership validation: If concept_id or map_id is provided, user must own them.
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
                WHERE c.id = concept_id AND c.user_id = auth.uid()
            )
        )
        AND (
            map_id IS NULL OR EXISTS (
                SELECT 1 FROM public.mindmaps m
                WHERE m.id = map_id AND m.user_id = auth.uid()
            )
        )
    );

-- 4. UPDATE & DELETE: NO POLICIES FOR AUTHENTICATED USERS.
-- By omitting UPDATE and DELETE policies for authenticated users, PostgreSQL RLS
-- strictly forbids authenticated users from updating or deleting any learning_events.
-- The ledger is provably append-only and immutable.
