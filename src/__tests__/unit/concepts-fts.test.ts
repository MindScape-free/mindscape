import { searchUserConcepts } from '@/lib/concept-engine';

describe('Phase 5 — PostgreSQL Full-Text Search (concepts FTS)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';

  // ── 1. Query Normalization & Guardrails ────────────────────────────────────
  describe('Query Validation', () => {
    it('returns empty array immediately when query is empty or whitespace', async () => {
      const mockSupabase = {
        rpc: jest.fn(),
        from: jest.fn(),
      };

      expect(await searchUserConcepts(mockSupabase as any, '')).toEqual([]);
      expect(await searchUserConcepts(mockSupabase as any, '   ')).toEqual([]);
      expect(await searchUserConcepts(mockSupabase as any, null as any)).toEqual([]);
      expect(await searchUserConcepts(mockSupabase as any, undefined as any)).toEqual([]);

      expect(mockSupabase.rpc).not.toHaveBeenCalled();
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });
  });

  // ── 2. Primary Ranked RPC Search ──────────────────────────────────────────
  describe('RPC Ranked Search (search_user_concepts)', () => {
    it('invokes search_user_concepts RPC and maps results with rank scores', async () => {
      const mockRpcResults = [
        {
          id: 'c1',
          user_id: mockUserId,
          canonical_key: 'binary-search-tree',
          name: 'Binary Search Tree',
          domain: 'computer science',
          description: 'A node-based binary tree data structure with logarithmic lookup.',
          status: 'active',
          aliases: ['BST'],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
          rank: 0.85,
        },
        {
          id: 'c2',
          user_id: mockUserId,
          canonical_key: 'binary-search',
          name: 'Binary Search',
          domain: 'algorithms',
          description: 'Search algorithm for sorted arrays.',
          status: 'active',
          aliases: [],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
          rank: 0.62,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRpcResults, error: null }),
        from: jest.fn(),
      };

      const results = await searchUserConcepts(mockSupabase as any, 'binary search', { limit: 10 });

      expect(mockSupabase.rpc).toHaveBeenCalledWith('search_user_concepts', {
        p_query: 'binary search',
        p_limit: 10,
      });

      expect(results).toHaveLength(2);
      expect(results[0].name).toBe('Binary Search Tree');
      expect(results[0].rank).toBe(0.85);
      expect(results[1].name).toBe('Binary Search');
      expect(results[1].rank).toBe(0.62);
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it('filters results by domain if domain option is provided', async () => {
      const mockRpcResults = [
        {
          id: 'c1',
          user_id: mockUserId,
          canonical_key: 'closure-js',
          name: 'Closure',
          domain: 'javascript',
          description: 'Lexical scoping and function closures in JS.',
          status: 'active',
          aliases: [],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
          rank: 0.9,
        },
        {
          id: 'c2',
          user_id: mockUserId,
          canonical_key: 'closure-topology',
          name: 'Closure',
          domain: 'mathematics',
          description: 'Topological closure of a subset.',
          status: 'active',
          aliases: [],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
          rank: 0.88,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRpcResults, error: null }),
        from: jest.fn(),
      };

      const results = await searchUserConcepts(mockSupabase as any, 'closure', {
        domain: 'javascript',
      });

      expect(results).toHaveLength(1);
      expect(results[0].domain).toBe('javascript');
      expect(results[0].canonicalKey).toBe('closure-js');
    });
  });

  // ── 3. Graceful Fallback to Table textSearch ───────────────────────────────
  describe('Fallback to PostgREST textSearch', () => {
    it('falls back to table textSearch when the RPC returns an error or is unavailable', async () => {
      const mockTableRows = [
        {
          id: 'c1',
          user_id: mockUserId,
          canonical_key: 'quick-sort',
          name: 'Quick Sort',
          domain: 'algorithms',
          description: 'Divide and conquer sorting algorithm.',
          status: 'active',
          aliases: ['qsort'],
          created_at: '2026-09-13T10:00:00.000Z',
          updated_at: '2026-09-13T10:00:00.000Z',
        },
      ];

      const mockTextSearch = jest.fn().mockReturnValue({
        neq: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue({ data: mockTableRows, error: null }),
        }),
      });

      const mockSupabase = {
        rpc: jest.fn().mockRejectedValue(new Error('RPC search_user_concepts does not exist')),
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            textSearch: mockTextSearch,
          }),
        }),
      };

      const results = await searchUserConcepts(mockSupabase as any, 'quick sort', { limit: 5 });

      expect(mockSupabase.rpc).toHaveBeenCalled();
      expect(mockSupabase.from).toHaveBeenCalledWith('concepts');
      expect(mockTextSearch).toHaveBeenCalledWith('fts', 'quick sort', {
        type: 'websearch',
        config: 'english',
      });

      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Quick Sort');
      expect(results[0].canonicalKey).toBe('quick-sort');
    });

    it('returns empty array when both RPC and table fallback fail', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockRejectedValue(new Error('RPC error')),
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            textSearch: jest.fn().mockReturnValue({
              neq: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({ data: null, error: new Error('DB error') }),
              }),
            }),
          }),
        }),
      };

      const results = await searchUserConcepts(mockSupabase as any, 'test query');
      expect(results).toEqual([]);
    });
  });
});
