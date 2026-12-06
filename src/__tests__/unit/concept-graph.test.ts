import {
  RELATION_TYPES,
  canonicalizeEdgeEndpoints,
  validateEdgeInput,
  upsertConceptEdge,
  deleteConceptEdge,
  getConceptNeighbors,
  getConceptSubgraph,
  getConceptPrerequisites,
  RelationType,
} from '@/lib/concept-graph';

describe('Phase 9 — Concept Relationships (concept_edges)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const conceptA = '11111111-0000-4000-a000-000000000001';
  const conceptB = '22222222-0000-4000-a000-000000000002';
  const conceptC = '33333333-0000-4000-a000-000000000003';

  // ── 1. Taxonomy & Parameter Validation ────────────────────────────────────
  describe('validateEdgeInput()', () => {
    it('allows all 5 authoritative relationship types', () => {
      RELATION_TYPES.forEach((type) => {
        expect(() => validateEdgeInput(conceptA, conceptB, type, 1.0)).not.toThrow();
      });
    });

    it('strictly rejects self-loops where source equals target', () => {
      expect(() =>
        validateEdgeInput(conceptA, conceptA, 'related_to', 1.0)
      ).toThrow(/Self-loops are forbidden/);
    });

    it('strictly rejects unauthorized relation_type strings', () => {
      expect(() =>
        validateEdgeInput(conceptA, conceptB, 'depends_on' as any, 1.0)
      ).toThrow(/Invalid relation_type/);

      expect(() =>
        validateEdgeInput(conceptA, conceptB, 'parent' as any, 1.0)
      ).toThrow(/Invalid relation_type/);
    });

    it('strictly rejects zero or negative weights', () => {
      expect(() =>
        validateEdgeInput(conceptA, conceptB, 'prerequisite_of', 0.0)
      ).toThrow(/Edge weight must be in range/);

      expect(() =>
        validateEdgeInput(conceptA, conceptB, 'prerequisite_of', -0.5)
      ).toThrow(/Edge weight must be in range/);
    });

    it('strictly rejects weights greater than 1.0', () => {
      expect(() =>
        validateEdgeInput(conceptA, conceptB, 'prerequisite_of', 1.5)
      ).toThrow(/Edge weight must be in range/);
    });
  });

  // ── 2. Canonicalization for Symmetric 'related_to' ─────────────────────────
  describe('canonicalizeEdgeEndpoints()', () => {
    it('swaps source and target for related_to if source > target (Option A)', () => {
      // conceptB ('2222...') > conceptA ('1111...')
      const result = canonicalizeEdgeEndpoints(conceptB, conceptA, 'related_to');
      expect(result.sourceConceptId).toBe(conceptA);
      expect(result.targetConceptId).toBe(conceptB);
    });

    it('leaves related_to untouched if source < target', () => {
      const result = canonicalizeEdgeEndpoints(conceptA, conceptB, 'related_to');
      expect(result.sourceConceptId).toBe(conceptA);
      expect(result.targetConceptId).toBe(conceptB);
    });

    it('preserves exact orientation for directional relations even if source > target', () => {
      const directionalTypes: RelationType[] = [
        'prerequisite_of',
        'part_of',
        'derived_from',
        'contrasts_with',
      ];

      directionalTypes.forEach((type) => {
        const result = canonicalizeEdgeEndpoints(conceptB, conceptA, type);
        expect(result.sourceConceptId).toBe(conceptB);
        expect(result.targetConceptId).toBe(conceptA);
      });
    });
  });

  // ── 3. Edge Upsert & Persistence ──────────────────────────────────────────
  describe('upsertConceptEdge()', () => {
    it('canonicalizes related_to and calls Supabase upsert', async () => {
      const mockRow = {
        id: 'edge-123',
        user_id: mockUserId,
        source_concept_id: conceptA,
        target_concept_id: conceptB,
        relation_type: 'related_to',
        weight: 0.9,
        metadata: { source: 'user' },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          upsert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
        }),
      };

      const result = await upsertConceptEdge(mockSupabase as any, mockUserId, {
        sourceConceptId: conceptB, // intentionally passed inverted
        targetConceptId: conceptA,
        relationType: 'related_to',
        weight: 0.9,
        metadata: { source: 'user' },
      });

      expect(mockSupabase.from).toHaveBeenCalledWith('concept_edges');
      expect(mockSupabase.from().upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: mockUserId,
          source_concept_id: conceptA, // canonicalized!
          target_concept_id: conceptB,
          relation_type: 'related_to',
          weight: 0.9,
        }),
        { onConflict: 'user_id, source_concept_id, target_concept_id, relation_type' }
      );

      expect(result).not.toBeNull();
      expect(result?.id).toBe('edge-123');
      expect(result?.sourceConceptId).toBe(conceptA);
    });

    it('returns null and logs warning when database upsert fails', async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          upsert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: new Error('Foreign key violation'),
              }),
            }),
          }),
        }),
      };

      const result = await upsertConceptEdge(mockSupabase as any, mockUserId, {
        sourceConceptId: conceptA,
        targetConceptId: conceptB,
        relationType: 'part_of',
      });

      expect(result).toBeNull();
    });
  });

  // ── 4. Edge Deletion ──────────────────────────────────────────────────────
  describe('deleteConceptEdge()', () => {
    it('deletes edge scoped to user and edge id', async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ error: null }),
            }),
          }),
        }),
      };

      const success = await deleteConceptEdge(mockSupabase as any, mockUserId, 'edge-123');
      expect(success).toBe(true);
      expect(mockSupabase.from).toHaveBeenCalledWith('concept_edges');
    });

    it('returns false when deletion fails', async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ error: new Error('Permission denied') }),
            }),
          }),
        }),
      };

      const success = await deleteConceptEdge(mockSupabase as any, mockUserId, 'edge-123');
      expect(success).toBe(false);
    });
  });

  // ── 5. Neighbor Retrieval ─────────────────────────────────────────────────
  describe('getConceptNeighbors()', () => {
    it('queries edges where concept is either source or target', async () => {
      const mockEdges = [
        {
          id: 'e1',
          user_id: mockUserId,
          source_concept_id: conceptA,
          target_concept_id: conceptB,
          relation_type: 'prerequisite_of',
          weight: 1.0,
          metadata: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'e2',
          user_id: mockUserId,
          source_concept_id: conceptC,
          target_concept_id: conceptA,
          relation_type: 'part_of',
          weight: 0.8,
          metadata: {},
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              or: jest.fn().mockResolvedValue({ data: mockEdges, error: null }),
            }),
          }),
        }),
      };

      const neighbors = await getConceptNeighbors(mockSupabase as any, mockUserId, conceptA);
      expect(neighbors).toHaveLength(2);
      expect(neighbors[0].relationType).toBe('prerequisite_of');
      expect(neighbors[1].relationType).toBe('part_of');
    });
  });

  // ── 6. Subgraph Retrieval & Clamping ──────────────────────────────────────
  describe('getConceptSubgraph()', () => {
    it('clamps maxDepth to 1..3 and maxNodes to 1..200', async () => {
      const mockSubgraphPayload = {
        root_concept_id: conceptA,
        nodes: [
          {
            id: conceptA,
            name: 'Root Concept',
            canonical_key: 'root_concept',
            domain: 'CS',
            description: null,
            depth: 0,
            mastery_score: 0.85,
          },
        ],
        edges: [],
        node_count: 1,
        edge_count: 0,
        truncated: false,
      };

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockSubgraphPayload, error: null }),
      };

      // Pass out-of-bound arguments: depth 10, nodes 1000
      const subgraph = await getConceptSubgraph(mockSupabase as any, mockUserId, conceptA, {
        maxDepth: 10,
        maxNodes: 1000,
      });

      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_concept_subgraph', {
        p_user_id: mockUserId,
        p_root_concept_id: conceptA,
        p_max_depth: 3, // clamped to 3!
        p_max_nodes: 200, // clamped to 200!
      });

      expect(subgraph).not.toBeNull();
      expect(subgraph?.nodeCount).toBe(1);
      expect(subgraph?.nodes[0].masteryScore).toBe(0.85);
      expect(subgraph?.truncated).toBe(false);
    });

    it('returns null safely when RPC fails', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: null, error: new Error('RPC failure') }),
      };

      const subgraph = await getConceptSubgraph(mockSupabase as any, mockUserId, conceptA);
      expect(subgraph).toBeNull();
    });
  });

  // ── 7. Prerequisite Resolution & Cycle Diagnostics ────────────────────────
  describe('getConceptPrerequisites()', () => {
    it('invokes get_concept_prerequisites RPC and parses topological ordering', async () => {
      const mockRows = [
        {
          concept_id: conceptC,
          concept_name: 'Variables',
          canonical_key: 'variables',
          domain: 'Programming',
          prerequisite_depth: 2,
          sort_order: 1,
          is_cycle: false,
          cycle_nodes: [],
        },
        {
          concept_id: conceptB,
          concept_name: 'Functions',
          canonical_key: 'functions',
          domain: 'Programming',
          prerequisite_depth: 1,
          sort_order: 2,
          is_cycle: false,
          cycle_nodes: [],
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
      };

      const prereqs = await getConceptPrerequisites(mockSupabase as any, mockUserId, conceptA, {
        maxDepth: 5,
      });

      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_concept_prerequisites', {
        p_user_id: mockUserId,
        p_target_concept_id: conceptA,
        p_max_depth: 5,
      });

      expect(prereqs).toHaveLength(2);
      expect(prereqs[0].conceptName).toBe('Variables');
      expect(prereqs[0].sortOrder).toBe(1);
      expect(prereqs[0].prerequisiteDepth).toBe(2);
      expect(prereqs[1].conceptName).toBe('Functions');
      expect(prereqs[1].sortOrder).toBe(2);
      expect(prereqs[0].isCycle).toBe(false);
    });

    it('correctly maps cycle detection flags when circular dependencies occur', async () => {
      const mockCycleRows = [
        {
          concept_id: conceptB,
          concept_name: 'Cycle Concept',
          canonical_key: 'cycle_concept',
          domain: 'Math',
          prerequisite_depth: 2,
          sort_order: 1,
          is_cycle: true,
          cycle_nodes: [conceptA, conceptB, conceptA],
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockCycleRows, error: null }),
      };

      const prereqs = await getConceptPrerequisites(mockSupabase as any, mockUserId, conceptA);
      expect(prereqs).toHaveLength(1);
      expect(prereqs[0].isCycle).toBe(true);
      expect(prereqs[0].cycleNodes).toEqual([conceptA, conceptB, conceptA]);
    });
  });
});
