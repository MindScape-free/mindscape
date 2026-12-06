/**
 * Unit tests for useUniverseGraph hook logic & filtering pipeline (Phase 10)
 */

import { renderHook, act, waitFor } from '@testing-library/react';
import { useUniverseGraph } from '@/hooks/use-universe-graph';
import * as conceptGraph from '@/lib/concept-graph';

const mockSupabase = {};
const mockUser = { id: 'test-user-uuid', email: 'test@example.com' };

// Mock useAuth
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    supabase: mockSupabase,
    user: mockUser,
    isUserLoading: false,
  }),
}));

// Mock concept-graph
const mockGetUniverseGraph = jest.fn();

jest.mock('@/lib/concept-graph', () => {
  const actual = jest.requireActual('@/lib/concept-graph');
  return {
    ...actual,
    getUniverseGraph: (...args: any[]) => mockGetUniverseGraph(...args),
  };
});

describe('useUniverseGraph Hook Pipeline', () => {
  const mockNodes: conceptGraph.ConceptGraphNode[] = [
    {
      id: 'c-1',
      name: 'Neural Networks',
      canonicalKey: 'neural-networks',
      domain: 'AI',
      description: 'Deep learning function approximator',
      depth: 0,
      masteryScore: 0.9,
    },
    {
      id: 'c-2',
      name: 'Linear Algebra',
      canonicalKey: 'linear-algebra',
      domain: 'Math',
      description: 'Vector spaces and matrices',
      depth: 0,
      masteryScore: 0.5,
    },
    {
      id: 'c-3',
      name: 'Calculus',
      canonicalKey: 'calculus',
      domain: 'Math',
      description: 'Derivatives and integrals',
      depth: 0,
      masteryScore: 0.2,
    },
  ];

  const mockEdges: conceptGraph.ConceptEdge[] = [
    {
      id: 'e-1',
      userId: 'test-user-uuid',
      sourceConceptId: 'c-2',
      targetConceptId: 'c-1',
      relationType: 'prerequisite_of',
      weight: 1.0,
      metadata: {},
      createdAt: '2026-09-14T00:00:00Z',
      updatedAt: '2026-09-14T00:00:00Z',
    },
  ];

  beforeEach(() => {
    mockGetUniverseGraph.mockResolvedValue({
      nodes: mockNodes,
      edges: mockEdges,
      totalActiveConcepts: 3,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('loads universe nodes and extracts available domains', async () => {
    const { result } = renderHook(() => useUniverseGraph());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.rawNodes.length).toBe(3);
    expect(result.current.visibleNodes.length).toBe(3);
    expect(result.current.availableDomains).toEqual(['AI', 'Math']);
    expect(result.current.totalActiveConcepts).toBe(3);
  });

  it('filters visible nodes by selected domain', async () => {
    const { result } = renderHook(() => useUniverseGraph());

    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.setSelectedDomain('Math');
    });

    expect(result.current.visibleNodes.length).toBe(2);
    expect(result.current.visibleNodes.every((n) => n.domain === 'Math')).toBe(true);
  });

  it('filters visible nodes by minimum mastery threshold', async () => {
    const { result } = renderHook(() => useUniverseGraph());

    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.setMinMastery(0.6);
    });

    expect(result.current.visibleNodes.length).toBe(1);
    expect(result.current.visibleNodes[0].name).toBe('Neural Networks');
  });

  it('filters visible nodes by search query matching name or description', async () => {
    const { result } = renderHook(() => useUniverseGraph());

    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      result.current.setSearchQuery('Vector');
    });

    expect(result.current.visibleNodes.length).toBe(1);
    expect(result.current.visibleNodes[0].name).toBe('Linear Algebra');
  });

  it('switches layout modes without mutating node data', async () => {
    const { result } = renderHook(() => useUniverseGraph());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.layoutMode).toBe('force');

    act(() => {
      result.current.setLayoutMode('orbit');
    });
    expect(result.current.layoutMode).toBe('orbit');
    expect(result.current.positions.size).toBe(3);

    act(() => {
      result.current.setLayoutMode('dag');
    });
    expect(result.current.layoutMode).toBe('dag');
    expect(result.current.positions.size).toBe(3);
  });
});
