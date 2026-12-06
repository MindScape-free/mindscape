-- ─── Phase 9: Concept Relationships (concept_edges) ───────────────────────────
-- Implements the relational knowledge graph data layer:
--   1. Enforces declarative composite foreign keys (concept_edges.user_id = source.user_id = target.user_id).
--   2. Enforces database-authoritative relation_type taxonomy.
--   3. Enforces normalized weight bounds and self-loop rejection.
--   4. Canonicalizes symmetric relation 'related_to' (source_concept_id < target_concept_id).
--   5. Implements bounded graph traversal with max_depth and max_nodes explosion protection.
--   6. Implements cycle-safe topological prerequisite resolution.
--   7. Configures strict Row Level Security with WITH CHECK guarantees.

-- 1. Add composite unique constraint to concepts for composite foreign key references
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_concepts_id_user_id'
    ) THEN
        ALTER TABLE public.concepts 
            ADD CONSTRAINT uq_concepts_id_user_id UNIQUE (id, user_id);
    END IF;
END $$;


-- 2. Create concept_edges Table
CREATE TABLE IF NOT EXISTS public.concept_edges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    source_concept_id UUID NOT NULL,
    target_concept_id UUID NOT NULL,
    relation_type TEXT NOT NULL,
    weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Invariant 1: No self-loops
    CONSTRAINT chk_concept_edges_no_self_loop 
        CHECK (source_concept_id != target_concept_id),

    -- Invariant 2: Normalized weight bounds (0.0 < weight <= 1.0)
    CONSTRAINT chk_concept_edges_weight 
        CHECK (weight > 0.0 AND weight <= 1.0),

    -- Invariant 3: Authoritative relationship taxonomy
    CONSTRAINT chk_concept_edges_relation_type 
        CHECK (relation_type IN ('prerequisite_of', 'part_of', 'derived_from', 'related_to', 'contrasts_with')),

    -- Invariant 4: Canonical min/max ordering for symmetric relation 'related_to'
    CONSTRAINT chk_concept_edges_related_to_canonical 
        CHECK (relation_type != 'related_to' OR source_concept_id < target_concept_id),

    -- Invariant 5: Unique directed edge per user and relationship type
    CONSTRAINT uq_concept_edges_directed 
        UNIQUE (user_id, source_concept_id, target_concept_id, relation_type),

    -- Invariant 6 & 7: Database-enforced composite ownership
    -- Guarantees concept_edges.user_id = source_concept.user_id = target_concept.user_id
    CONSTRAINT fk_concept_edges_source 
        FOREIGN KEY (source_concept_id, user_id) 
        REFERENCES public.concepts(id, user_id) 
        ON DELETE CASCADE,

    CONSTRAINT fk_concept_edges_target 
        FOREIGN KEY (target_concept_id, user_id) 
        REFERENCES public.concepts(id, user_id) 
        ON DELETE CASCADE
);


-- 3. Traversal Indexes
CREATE INDEX IF NOT EXISTS idx_concept_edges_source 
    ON public.concept_edges(user_id, source_concept_id, relation_type);

CREATE INDEX IF NOT EXISTS idx_concept_edges_target 
    ON public.concept_edges(user_id, target_concept_id, relation_type);

CREATE INDEX IF NOT EXISTS idx_concept_edges_user 
    ON public.concept_edges(user_id);


-- 4. Row Level Security (RLS)
ALTER TABLE public.concept_edges ENABLE ROW LEVEL SECURITY;

-- Service role policy: full access
DROP POLICY IF EXISTS "service_role full access on concept_edges" ON public.concept_edges;
CREATE POLICY "service_role full access on concept_edges"
    ON public.concept_edges
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Authenticated users: SELECT
DROP POLICY IF EXISTS "Users can view their own concept edges" ON public.concept_edges;
CREATE POLICY "Users can view their own concept edges"
    ON public.concept_edges
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Authenticated users: INSERT (composite FKs enforce endpoint ownership)
DROP POLICY IF EXISTS "Users can insert their own concept edges" ON public.concept_edges;
CREATE POLICY "Users can insert their own concept edges"
    ON public.concept_edges
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- Authenticated users: UPDATE (validates caller owns old and new row)
DROP POLICY IF EXISTS "Users can update their own concept edges" ON public.concept_edges;
CREATE POLICY "Users can update their own concept edges"
    ON public.concept_edges
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Authenticated users: DELETE
DROP POLICY IF EXISTS "Users can delete their own concept edges" ON public.concept_edges;
CREATE POLICY "Users can delete their own concept edges"
    ON public.concept_edges
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);


-- 5. Subgraph Retrieval RPC: get_concept_subgraph
-- Retrieves bounded N-hop neighborhood surrounding a root concept with cycle safety
-- and dual max_depth (1..3) + max_nodes (1..200) graph explosion protection.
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
    v_root_exists BOOLEAN;
    v_result JSONB;
BEGIN
    -- Security verification: Caller must own p_user_id or be service_role
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested graph scope';
    END IF;

    -- Server-side bounds clamping (Explosion Protection)
    v_max_depth := LEAST(GREATEST(coalesce(p_max_depth, 2), 1), 3);
    v_max_nodes := LEAST(GREATEST(coalesce(p_max_nodes, 50), 1), 200);

    -- Verify root concept exists, belongs to user, and is not soft-deleted
    SELECT EXISTS (
        SELECT 1 FROM public.concepts 
        WHERE id = p_root_concept_id 
          AND user_id = p_user_id 
          AND status != 'deleted'
    ) INTO v_root_exists;

    IF NOT v_root_exists THEN
        RETURN jsonb_build_object(
            'root_concept_id', p_root_concept_id,
            'nodes', '[]'::jsonb,
            'edges', '[]'::jsonb,
            'node_count', 0,
            'edge_count', 0,
            'truncated', false
        );
    END IF;

    -- Recursive graph traversal with cycle and soft-delete protection
    WITH RECURSIVE graph_walk AS (
        -- Base Case: Root concept at depth 0
        SELECT 
            c.id AS concept_id,
            0 AS depth,
            ARRAY[c.id] AS path
        FROM public.concepts c
        WHERE c.id = p_root_concept_id 
          AND c.user_id = p_user_id 
          AND c.status != 'deleted'

        UNION

        -- Recursive Step: 1-hop expansion across active edges
        SELECT 
            neighbor.next_id AS concept_id,
            gw.depth + 1 AS depth,
            gw.path || neighbor.next_id AS path
        FROM graph_walk gw
        JOIN LATERAL (
            -- Outgoing edges
            SELECT e.target_concept_id AS next_id
            FROM public.concept_edges e
            JOIN public.concepts tc ON tc.id = e.target_concept_id AND tc.user_id = p_user_id AND tc.status != 'deleted'
            WHERE e.user_id = p_user_id AND e.source_concept_id = gw.concept_id

            UNION

            -- Incoming edges
            SELECT e.source_concept_id AS next_id
            FROM public.concept_edges e
            JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.user_id = p_user_id AND sc.status != 'deleted'
            WHERE e.user_id = p_user_id AND e.target_concept_id = gw.concept_id

            UNION

            -- Bidirectional match for symmetric 'related_to'
            SELECT CASE WHEN e.source_concept_id = gw.concept_id THEN e.target_concept_id ELSE e.source_concept_id END AS next_id
            FROM public.concept_edges e
            JOIN public.concepts oc ON oc.id = (CASE WHEN e.source_concept_id = gw.concept_id THEN e.target_concept_id ELSE e.source_concept_id END)
                 AND oc.user_id = p_user_id AND oc.status != 'deleted'
            WHERE e.user_id = p_user_id 
              AND e.relation_type = 'related_to'
              AND (e.source_concept_id = gw.concept_id OR e.target_concept_id = gw.concept_id)
        ) neighbor ON true
        WHERE gw.depth < v_max_depth
          AND NOT (neighbor.next_id = ANY(gw.path)) -- Cycle protection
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
        JOIN public.concepts c ON c.id = un.concept_id AND c.user_id = p_user_id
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
                'mastery_score', np.mastery_score
            )) FROM node_payload np
        ), '[]'::jsonb),
        'edges', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', ep.id,
                'source_concept_id', ep.source_concept_id,
                'target_concept_id', ep.target_concept_id,
                'relation_type', ep.relation_type,
                'weight', ep.weight,
                'metadata', ep.metadata
            )) FROM edge_payload ep
        ), '[]'::jsonb),
        'node_count', (SELECT count(*) FROM node_payload),
        'edge_count', (SELECT count(*) FROM edge_payload),
        'truncated', ((SELECT count(*) FROM unique_nodes) >= v_max_nodes)
    ) INTO v_result;

    RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;


-- 6. Prerequisite Traversal RPC: get_concept_prerequisites
-- Traverses transitive prerequisites in topological order (deepest prerequisites first),
-- excludes target concept, detects cycles with cycle_nodes diagnostics, and stops at soft-deleted boundaries.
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
    v_cycle_detected BOOLEAN := FALSE;
    v_cycle_path UUID[] := '{}'::uuid[];
BEGIN
    -- Security verification
    IF auth.role() != 'service_role' AND auth.uid() != p_user_id THEN
        RAISE EXCEPTION 'Unauthorized: Caller does not own the requested graph scope';
    END IF;

    -- Server-side depth clamping (1..10)
    v_max_depth := LEAST(GREATEST(coalesce(p_max_depth, 5), 1), 10);

    RETURN QUERY
    WITH RECURSIVE prereq_walk AS (
        -- Base step: Find direct prerequisites of target (A prerequisite_of target)
        SELECT 
            e.source_concept_id AS current_concept_id,
            1 AS step_depth,
            ARRAY[p_target_concept_id, e.source_concept_id] AS path,
            false AS cycle_flag
        FROM public.concept_edges e
        JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.user_id = p_user_id AND sc.status != 'deleted'
        WHERE e.user_id = p_user_id
          AND e.target_concept_id = p_target_concept_id
          AND e.relation_type = 'prerequisite_of'

        UNION ALL

        -- Recursive step: Find prerequisites of prerequisites
        SELECT 
            e.source_concept_id AS current_concept_id,
            pw.step_depth + 1 AS step_depth,
            pw.path || e.source_concept_id AS path,
            (e.source_concept_id = ANY(pw.path)) AS cycle_flag
        FROM prereq_walk pw
        JOIN public.concept_edges e ON e.user_id = p_user_id 
             AND e.target_concept_id = pw.current_concept_id 
             AND e.relation_type = 'prerequisite_of'
        JOIN public.concepts sc ON sc.id = e.source_concept_id AND sc.user_id = p_user_id AND sc.status != 'deleted'
        WHERE pw.step_depth < v_max_depth
          AND NOT pw.cycle_flag -- Terminate branch if cycle already hit
    ),
    cycle_detection AS (
        SELECT 
            COALESCE(bool_or(pw.cycle_flag), false) AS has_cycle,
            COALESCE((SELECT pw2.path FROM prereq_walk pw2 WHERE pw2.cycle_flag LIMIT 1), '{}'::uuid[]) AS detected_cycle_nodes
        FROM prereq_walk pw
    ),
    aggregated_prereqs AS (
        -- Deterministic topological ordering:
        -- In a dependency DAG, maximum distance from target defines prerequisite precedence.
        -- Deepest prerequisites have highest max_depth and MUST be mastered first.
        SELECT 
            pw.current_concept_id AS cid,
            MAX(pw.step_depth) AS max_depth
        FROM prereq_walk pw
        WHERE pw.current_concept_id != p_target_concept_id -- Exclude target itself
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
    JOIN public.concepts c ON c.id = ap.cid AND c.user_id = p_user_id
    WHERE c.status != 'deleted'
    ORDER BY ap.max_depth DESC, c.canonical_key ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
