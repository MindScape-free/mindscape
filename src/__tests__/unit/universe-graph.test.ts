/**
 * Unit tests for Knowledge Universe Data Loader & Ranking Contract (Phase 10)
 */

import {
  getUniverseGraph,
  MAX_INITIAL_LOAD_NODES,
  MAX_BACKEND_TRAVERSAL_NODES,
} from '@/lib/concept-graph';

describe('Knowledge Universe Data Loader (getUniverseGraph)', () => {
  const mockUserId = '11111111-2222-4000-a000-333333333333';

  it('returns empty nodes and edges when user has 0 active concepts', async () => {
    const mockSupabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            neq: jest.fn().mockResolvedValue({ count: 0, error: null }),
          }),
        }),
      }),
    };

    const result = await getUniverseGraph(mockSupabase as any, mockUserId);
    expect(result.nodes).toEqual([]);
    expect(result.edges).toEqual([]);
    expect(result.totalActiveConcepts).toBe(0);
  });

  it('returns single node without edges when user has exactly 1 concept', async () => {
    const mockConcepts = [
      {
        id: 'c-1',
        name: 'Single Star',
        canonical_key: 'single-star',
        domain: 'Astronomy',
        description: 'Lone celestial concept',
        status: 'active',
        updated_at: '2026-09-14T10:00:00Z',
        user_mastery: [{ mastery_score: 0.9 }],
      },
    ];

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === 'concepts') {
          return {
            select: jest.fn().mockImplementation((_cols: string, opts?: any) => {
              if (opts?.head) {
                return {
                  eq: jest.fn().mockReturnValue({
                    neq: jest.fn().mockResolvedValue({ count: 1, error: null }),
                  }),
                };
              }
              return {
                eq: jest.fn().mockReturnValue({
                  neq: jest.fn().mockResolvedValue({ data: mockConcepts, error: null }),
                }),
              };
            }),
          };
        }
        return {};
      }),
    };

    const result = await getUniverseGraph(mockSupabase as any, mockUserId);
    expect(result.nodes.length).toBe(1);
    expect(result.nodes[0].name).toBe('Single Star');
    expect(result.nodes[0].masteryScore).toBe(0.9);
    expect(result.edges).toEqual([]);
    expect(result.totalActiveConcepts).toBe(1);
  });

  it('orders concepts by deterministic ranking: mastery DESC, updated_at DESC, canonical_key ASC', async () => {
    const mockConcepts = [
      {
        id: 'c-low-mastery',
        name: 'Novice Concept',
        canonical_key: 'novice-concept',
        domain: 'CS',
        updated_at: '2026-09-14T12:00:00Z',
        user_mastery: [{ mastery_score: 0.2 }],
      },
      {
        id: 'c-high-mastery',
        name: 'Mastered Concept',
        canonical_key: 'mastered-concept',
        domain: 'CS',
        updated_at: '2026-09-14T10:00:00Z',
        user_mastery: [{ mastery_score: 0.95 }],
      },
      {
        id: 'c-tied-mastery-recent',
        name: 'Tied Recent',
        canonical_key: 'b-tied-recent',
        domain: 'CS',
        updated_at: '2026-09-14T11:00:00Z',
        user_mastery: [{ mastery_score: 0.5 }],
      },
      {
        id: 'c-tied-mastery-older',
        name: 'Tied Older',
        canonical_key: 'a-tied-older',
        domain: 'CS',
        updated_at: '2026-09-14T08:00:00Z',
        user_mastery: [{ mastery_score: 0.5 }],
      },
      {
        id: 'c-tied-mastery-same-time-a',
        name: 'Same Time A',
        canonical_key: 'alpha-concept',
        domain: 'CS',
        updated_at: '2026-09-14T05:00:00Z',
        user_mastery: [{ mastery_score: 0.4 }],
      },
      {
        id: 'c-tied-mastery-same-time-b',
        name: 'Same Time B',
        canonical_key: 'beta-concept',
        domain: 'CS',
        updated_at: '2026-09-14T05:00:00Z',
        user_mastery: [{ mastery_score: 0.4 }],
      },
    ];

    const mockEdges = [
      {
        id: 'edge-1',
        user_id: mockUserId,
        source_concept_id: 'c-high-mastery',
        target_concept_id: 'c-low-mastery',
        relation_type: 'prerequisite_of',
        weight: 1.0,
        metadata: {},
        created_at: '2026-09-14T00:00:00Z',
        updated_at: '2026-09-14T00:00:00Z',
      },
    ];

    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === 'concepts') {
          return {
            select: jest.fn().mockImplementation((_cols: string, opts?: any) => {
              if (opts?.head) {
                return {
                  eq: jest.fn().mockReturnValue({
                    neq: jest.fn().mockResolvedValue({ count: mockConcepts.length, error: null }),
                  }),
                };
              }
              return {
                eq: jest.fn().mockReturnValue({
                  neq: jest.fn().mockResolvedValue({ data: mockConcepts, error: null }),
                }),
              };
            }),
          };
        }
        if (table === 'concept_edges') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                in: jest.fn().mockReturnValue({
                  in: jest.fn().mockResolvedValue({ data: mockEdges, error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    const result = await getUniverseGraph(mockSupabase as any, mockUserId, { limit: 10 });
    expect(result.nodes.length).toBe(6);

    // 1st: Mastered (0.95)
    expect(result.nodes[0].id).toBe('c-high-mastery');
    // 2nd: Tied Recent (0.5, 11:00)
    expect(result.nodes[1].id).toBe('c-tied-mastery-recent');
    // 3rd: Tied Older (0.5, 08:00)
    expect(result.nodes[2].id).toBe('c-tied-mastery-older');
    // 4th & 5th: Mastery 0.4, same time (05:00), tie broken by canonical_key: 'alpha-concept' < 'beta-concept'
    expect(result.nodes[3].canonicalKey).toBe('alpha-concept');
    expect(result.nodes[4].canonicalKey).toBe('beta-concept');
    // 6th: Novice (0.2)
    expect(result.nodes[5].id).toBe('c-low-mastery');

    // Edges connecting top nodes are hydrated
    expect(result.edges.length).toBe(1);
    expect(result.edges[0].relationType).toBe('prerequisite_of');
  });

  it('clamps request limit to MAX_BACKEND_TRAVERSAL_NODES (200)', async () => {
    const mockSupabase = {
      from: jest.fn().mockImplementation((table: string) => {
        if (table === 'concepts') {
          return {
            select: jest.fn().mockImplementation((_cols: string, opts?: any) => {
              if (opts?.head) {
                return {
                  eq: jest.fn().mockReturnValue({
                    neq: jest.fn().mockResolvedValue({ count: 500, error: null }),
                  }),
                };
              }
              return {
                eq: jest.fn().mockReturnValue({
                  neq: jest.fn().mockResolvedValue({
                    data: Array.from({ length: 300 }, (_, i) => ({
                      id: `c-${i}`,
                      name: `Concept ${i}`,
                      canonical_key: `c-${i}`,
                      domain: 'CS',
                      updated_at: '2026-09-14T00:00:00Z',
                      user_mastery: [{ mastery_score: 0.5 }],
                    })),
                    error: null,
                  }),
                }),
              };
            }),
          };
        }
        if (table === 'concept_edges') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                in: jest.fn().mockReturnValue({
                  in: jest.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          };
        }
        return {};
      }),
    };

    // Pass limit of 9999
    const result = await getUniverseGraph(mockSupabase as any, mockUserId, { limit: 9999 });
    // Must be clamped to MAX_BACKEND_TRAVERSAL_NODES (200)
    expect(result.nodes.length).toBe(MAX_BACKEND_TRAVERSAL_NODES);
    expect(result.totalActiveConcepts).toBe(500);
  });
});
