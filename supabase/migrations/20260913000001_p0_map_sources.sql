-- ─── Phase 2: Source Separation (map_sources) ────────────────────────────────
-- Implements map-scoped raw source separation to remove large raw payloads
-- (e.g. 100k+ char originalPdfFileContent / raw website text) from mindmaps.content.

CREATE TABLE IF NOT EXISTS public.map_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    map_id UUID REFERENCES public.mindmaps(id) ON DELETE CASCADE NOT NULL,
    source_type TEXT,
    source_title TEXT,
    source_url TEXT,
    raw_content TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for fast map lookups and user isolation
CREATE INDEX IF NOT EXISTS idx_map_sources_map_id ON public.map_sources(map_id);
CREATE INDEX IF NOT EXISTS idx_map_sources_user_id ON public.map_sources(user_id);

-- Enable Row Level Security
ALTER TABLE public.map_sources ENABLE ROW LEVEL SECURITY;

-- Service role policy
DROP POLICY IF EXISTS "service_role full access on map_sources" ON public.map_sources;
CREATE POLICY "service_role full access on map_sources"
    ON public.map_sources
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated user policies with cross-table ownership validation
DROP POLICY IF EXISTS "Users can view their own map sources" ON public.map_sources;
CREATE POLICY "Users can view their own map sources"
    ON public.map_sources
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert map sources for their own maps" ON public.map_sources;
CREATE POLICY "Users can insert map sources for their own maps"
    ON public.map_sources
    FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.mindmaps m
            WHERE m.id = map_id AND m.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can update their own map sources" ON public.map_sources;
CREATE POLICY "Users can update their own map sources"
    ON public.map_sources
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.mindmaps m
            WHERE m.id = map_id AND m.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can delete their own map sources" ON public.map_sources;
CREATE POLICY "Users can delete their own map sources"
    ON public.map_sources
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
