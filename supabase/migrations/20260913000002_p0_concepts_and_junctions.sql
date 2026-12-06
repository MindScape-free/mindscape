-- ─── Phase 3: Knowledge Index (concepts & map_concepts) ───────────────────────
-- Implements the user-scoped relational knowledge foundation:
--   1. concepts: Authoritative user-scoped concept identities.
--   2. map_concepts: Junction linking mind map nodes (logical UUIDs) to concepts.

-- 1. Concepts Table
CREATE TABLE IF NOT EXISTS public.concepts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    canonical_key TEXT NOT NULL,
    name TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT 'general',
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    aliases TEXT[] NOT NULL DEFAULT '{}'::text[],
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_concepts_user_domain_key UNIQUE(user_id, domain, canonical_key)
);

-- Indexes on concepts
CREATE INDEX IF NOT EXISTS idx_concepts_user_id ON public.concepts(user_id);
CREATE INDEX IF NOT EXISTS idx_concepts_canonical_key ON public.concepts(canonical_key);
CREATE INDEX IF NOT EXISTS idx_concepts_user_status ON public.concepts(user_id, status);

-- Enable RLS on concepts
ALTER TABLE public.concepts ENABLE ROW LEVEL SECURITY;

-- Service role policy
DROP POLICY IF EXISTS "service_role full access on concepts" ON public.concepts;
CREATE POLICY "service_role full access on concepts"
    ON public.concepts
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated user policies for concepts
DROP POLICY IF EXISTS "Users can view their own non-deleted concepts" ON public.concepts;
CREATE POLICY "Users can view their own non-deleted concepts"
    ON public.concepts
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id AND status != 'deleted');

DROP POLICY IF EXISTS "Users can insert their own concepts" ON public.concepts;
CREATE POLICY "Users can insert their own concepts"
    ON public.concepts
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own concepts" ON public.concepts;
CREATE POLICY "Users can update their own concepts"
    ON public.concepts
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own concepts" ON public.concepts;
CREATE POLICY "Users can delete their own concepts"
    ON public.concepts
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);


-- 2. Map_Concepts Junction Table
-- node_id is a logical UUID reference into the canonical JSON tree (mindmaps.content)
-- concept_id uses ON DELETE RESTRICT so concepts survive map deletion when referenced elsewhere
CREATE TABLE IF NOT EXISTS public.map_concepts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    map_id UUID REFERENCES public.mindmaps(id) ON DELETE CASCADE NOT NULL,
    node_id UUID NOT NULL,
    concept_id UUID REFERENCES public.concepts(id) ON DELETE RESTRICT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_map_concepts_map_node_concept UNIQUE(map_id, node_id, concept_id)
);

-- Indexes on map_concepts
CREATE INDEX IF NOT EXISTS idx_map_concepts_map_id ON public.map_concepts(map_id);
CREATE INDEX IF NOT EXISTS idx_map_concepts_user_id ON public.map_concepts(user_id);
CREATE INDEX IF NOT EXISTS idx_map_concepts_concept_id ON public.map_concepts(concept_id);
CREATE INDEX IF NOT EXISTS idx_map_concepts_node_id ON public.map_concepts(node_id);

-- Enable RLS on map_concepts
ALTER TABLE public.map_concepts ENABLE ROW LEVEL SECURITY;

-- Service role policy
DROP POLICY IF EXISTS "service_role full access on map_concepts" ON public.map_concepts;
CREATE POLICY "service_role full access on map_concepts"
    ON public.map_concepts
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated user policies with cross-table ownership validation:
-- User must own junction AND own the map AND own the concept.
DROP POLICY IF EXISTS "Users can view their own map concepts" ON public.map_concepts;
CREATE POLICY "Users can view their own map concepts"
    ON public.map_concepts
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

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
            WHERE c.id = concept_id AND c.user_id = auth.uid()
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
            WHERE c.id = concept_id AND c.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can delete their own map concepts" ON public.map_concepts;
CREATE POLICY "Users can delete their own map concepts"
    ON public.map_concepts
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
