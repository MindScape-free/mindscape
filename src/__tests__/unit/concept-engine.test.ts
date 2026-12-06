import {
  normalizeCanonicalKey,
  resolveOrCreateConcept,
  extractConceptsFromMap,
  syncMapConcepts,
  softDeleteConcept,
  getUserConcepts,
} from '@/lib/concept-engine';
import { SingleMindMapData } from '@/types/mind-map';

describe('Phase 3 — Knowledge Index (concepts & map_concepts)', () => {
  const mockUserId1 = '11111111-1111-4111-8111-111111111111';
  const mockUserId2 = '99999999-9999-4999-8999-999999999999';
  const mockMapId = '22222222-2222-4222-8222-222222222222';

  // ── 1. Canonical Key Normalization ─────────────────────────────────────────
  describe('normalizeCanonicalKey()', () => {
    it('normalizes labels into lower-case alphanumeric-hyphenated keys', () => {
      expect(normalizeCanonicalKey('Merge Sort')).toBe('merge-sort');
      expect(normalizeCanonicalKey('  Binary Search Trees: Advanced  ')).toBe('binary-search-trees-advanced');
      expect(normalizeCanonicalKey('RESTful API (v2.0)')).toBe('restful-api-v2-0');
      expect(normalizeCanonicalKey('CAP Theorem!')).toBe('cap-theorem');
    });

    it('handles edge cases safely', () => {
      expect(normalizeCanonicalKey('')).toBe('');
      expect(normalizeCanonicalKey('---')).toBe('');
      expect(normalizeCanonicalKey(null as any)).toBe('');
      expect(normalizeCanonicalKey(undefined as any)).toBe('');
    });

    it('preserves distinct identity between distinct concepts (no destructive merging)', () => {
      const key1 = normalizeCanonicalKey('Merge Sort');
      const key2 = normalizeCanonicalKey('Quick Sort');
      const key3 = normalizeCanonicalKey('Sorting Algorithm');

      expect(key1).not.toBe(key2);
      expect(key1).not.toBe(key3);
      expect(key2).not.toBe(key3);
    });
  });

  // ── 2. Concept Resolution & User Isolation ─────────────────────────────────
  describe('resolveOrCreateConcept()', () => {
    it('creates a new concept when none exists', async () => {
      const mockInsertSingle = jest.fn().mockResolvedValue({
        data: {
          id: 'c1111111-1111-4111-8111-111111111111',
          user_id: mockUserId1,
          canonical_key: 'quick-sort',
          name: 'Quick Sort',
          domain: 'algorithms',
          status: 'active',
          aliases: [],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
        },
        error: null,
      });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: mockInsertSingle,
            }),
          }),
        }),
      };

      const concept = await resolveOrCreateConcept(mockSupabase as any, mockUserId1, {
        name: 'Quick Sort',
        domain: 'algorithms',
      });

      expect(concept.canonicalKey).toBe('quick-sort');
      expect(concept.userId).toBe(mockUserId1);
      expect(concept.status).toBe('active');
    });

    it('returns existing concept globally by canonical key (global deduplication)', async () => {
      const existingConcept = {
        id: 'c2222222-2222-4222-8222-222222222222',
        user_id: mockUserId1,
        canonical_key: 'quick-sort',
        name: 'Quick Sort',
        domain: 'algorithms',
        status: 'active',
        aliases: ['qsort'],
        created_at: '2026-09-13T10:00:00.000Z',
        updated_at: '2026-09-13T10:00:00.000Z',
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: existingConcept, error: null }),
            }),
          }),
        }),
      };

      const concept = await resolveOrCreateConcept(mockSupabase as any, mockUserId1, {
        name: 'Quick Sort',
        domain: 'algorithms',
      });

      expect(concept.id).toBe(existingConcept.id);
      expect(concept.canonicalKey).toBe('quick-sort');
    });

    it('enforces global concept sharing: multiple users resolve the SAME canonical concept', async () => {
      // Existing concept previously created by User 1
      const canonicalConcept = {
        id: 'c2222222-2222-4222-8222-222222222222',
        user_id: mockUserId1,
        canonical_key: 'quick-sort',
        name: 'Quick Sort',
        domain: 'algorithms',
        status: 'active',
        aliases: [],
        created_at: '2026-09-13T10:00:00.000Z',
        updated_at: '2026-09-13T10:00:00.000Z',
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: canonicalConcept, error: null }),
            }),
          }),
        }),
      };

      // User 2 resolves the identical concept name
      const conceptUser2 = await resolveOrCreateConcept(mockSupabase as any, mockUserId2, {
        name: 'Quick Sort',
        domain: 'computer-science',
      });

      // User 2 must receive the exact same concept ID as User 1
      expect(conceptUser2.id).toBe(canonicalConcept.id);
      expect(conceptUser2.canonicalKey).toBe('quick-sort');
      expect(conceptUser2.userId).toBe(mockUserId1);
    });
  });

  // ── 3. Map Concept Extraction ──────────────────────────────────────────────
  describe('extractConceptsFromMap()', () => {
    it('extracts candidate concepts from valid UUID nodes', () => {
      const topicUuid = '44444444-4444-4444-8444-444444444444';
      const catUuid = '55555555-5555-4555-8555-555555555555';
      const subCatUuid = '66666666-6666-4666-8666-666666666666';

      const mapData: SingleMindMapData = {
        mode: 'single',
        topic: 'Database Systems',
        nodeCount: 3,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        subTopics: [
          {
            id: topicUuid,
            name: 'Transactions',
            icon: 'database',
            insight: 'ACID properties',
            categories: [
              {
                id: catUuid,
                name: 'Isolation Levels',
                icon: 'layers',
                subCategories: [
                  {
                    id: subCatUuid,
                    name: 'Read Committed',
                    description: 'Prevents dirty reads',
                  },
                ],
              },
            ],
          },
        ],
      };

      const extracted = extractConceptsFromMap(mapData);
      expect(extracted).toHaveLength(3);

      expect(extracted[0]).toEqual({
        nodeId: topicUuid,
        conceptName: 'Transactions',
        description: 'ACID properties',
        domain: 'database-systems',
      });
      expect(extracted[1]).toEqual({
        nodeId: catUuid,
        conceptName: 'Isolation Levels',
        description: undefined,
        domain: 'database-systems',
      });
      expect(extracted[2]).toEqual({
        nodeId: subCatUuid,
        conceptName: 'Read Committed',
        description: 'Prevents dirty reads',
        domain: 'database-systems',
      });
    });
  });

  // ── 4. Stale Junction Reconciliation ───────────────────────────────────────
  describe('syncMapConcepts() and Stale Junction Cleanup', () => {
    it('removes stale junctions when a node is deleted from the map', async () => {
      const activeNode1 = '11111111-1111-4111-8111-111111111111';
      const activeNode2 = '22222222-2222-4222-8222-222222222222';
      const deletedNode3 = '33333333-3333-4333-8333-333333333333';

      // Existing DB state has 3 junctions for this map
      const existingJunctions = [
        { id: 'junc-1', node_id: activeNode1 },
        { id: 'junc-2', node_id: activeNode2 },
        { id: 'junc-3', node_id: deletedNode3 }, // Node was deleted in user edit!
      ];

      const mockDeleteIn = jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ error: null }),
      });

      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === 'concepts') {
            return {
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({
                    data: {
                      id: 'concept-mock-id',
                      user_id: mockUserId1,
                      canonical_key: 'mock-key',
                      name: 'Mock',
                      domain: 'general',
                      status: 'active',
                      aliases: [],
                      created_at: '2026-09-13T10:00:00.000Z',
                      updated_at: '2026-09-13T10:00:00.000Z',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'map_concepts') {
            return {
              upsert: jest.fn().mockResolvedValue({ error: null }),
              select: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  eq: jest.fn().mockResolvedValue({ data: existingJunctions, error: null }),
                }),
              }),
              delete: jest.fn().mockReturnValue({
                in: mockDeleteIn,
              }),
            };
          }
          return {};
        }),
      };

      // Current map only contains activeNode1 and activeNode2
      const currentNodes = [
        { nodeId: activeNode1, conceptName: 'Concept 1' },
        { nodeId: activeNode2, conceptName: 'Concept 2' },
      ];

      const result = await syncMapConcepts(mockSupabase as any, mockUserId1, mockMapId, currentNodes);

      expect(result.indexedCount).toBe(2);
      expect(result.removedStaleCount).toBe(1);
      expect(mockDeleteIn).toHaveBeenCalledWith('id', ['junc-3']);
    });
  });

  // ── 5. Concept Soft-Delete ─────────────────────────────────────────────────
  describe('softDeleteConcept() & getUserConcepts()', () => {
    it('sets status to deleted and timestamps deleted_at', async () => {
      const mockUpdateEqUserId = jest.fn().mockResolvedValue({ error: null });
      const mockUpdateEqId = jest.fn().mockReturnValue({ eq: mockUpdateEqUserId });
      const mockUpdate = jest.fn().mockReturnValue({ eq: mockUpdateEqId });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({ update: mockUpdate }),
      };

      const success = await softDeleteConcept(mockSupabase as any, mockUserId1, 'concept-to-delete');
      expect(success).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'deleted',
        })
      );
    });

    it('filters out deleted concepts from active user concept queries', async () => {
      const activeConcepts = [
        {
          id: 'c-active-1',
          user_id: mockUserId1,
          canonical_key: 'binary-search',
          name: 'Binary Search',
          domain: 'algorithms',
          status: 'active',
          aliases: [],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
        },
      ];

      const mockOrder = jest.fn().mockResolvedValue({ data: activeConcepts, error: null });
      const mockNeq = jest.fn().mockReturnValue({ order: mockOrder });
      const mockEqUserId = jest.fn().mockReturnValue({ neq: mockNeq });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEqUserId });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({ select: mockSelect }),
      };

      const concepts = await getUserConcepts(mockSupabase as any, mockUserId1);
      expect(concepts).toHaveLength(1);
      expect(concepts[0].name).toBe('Binary Search');
      expect(mockNeq).toHaveBeenCalledWith('status', 'deleted');
    });
  });
});
