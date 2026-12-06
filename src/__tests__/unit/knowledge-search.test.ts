import {
  searchKnowledge,
  MAX_SEARCH_QUERY_LENGTH,
} from '@/lib/knowledge-search';
import { searchUserKnowledge } from '@/app/actions/knowledge-search';
import { requireAuth } from '@/lib/require-auth';
import { rateLimit } from '@/lib/rate-limit';
import * as serverModule from '@/lib/server';

jest.mock('@/lib/require-auth', () => ({
  requireAuth: jest.fn(),
}));

jest.mock('@/lib/rate-limit', () => ({
  rateLimit: jest.fn(),
}));

jest.mock('@/lib/server', () => ({
  createClient: jest.fn(),
}));

describe('Phase 1 — Full-Text Search Foundation (FTS)', () => {
  const mockRpc = jest.fn();
  const mockSupabase = {
    rpc: mockRpc,
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('searchKnowledge (Engine)', () => {
    it('returns empty array for empty or whitespace query without calling RPC', async () => {
      const results = await searchKnowledge(mockSupabase, '   ');
      expect(results).toEqual([]);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('rejects queries exceeding MAX_SEARCH_QUERY_LENGTH', async () => {
      const hugeQuery = 'x'.repeat(MAX_SEARCH_QUERY_LENGTH + 1);
      await expect(searchKnowledge(mockSupabase, hugeQuery)).rejects.toThrow(
        `Search query exceeds maximum length of ${MAX_SEARCH_QUERY_LENGTH} characters`
      );
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('executes RPC with exact term, sanitizes query, and parses results', async () => {
      mockRpc.mockResolvedValueOnce({
        data: [
          {
            item_id: '550e8400-e29b-41d4-a716-446655440000',
            item_type: 'map',
            title: 'Quantum Computing Fundamentals',
            snippet: 'Overview of qubits, superposition, and entanglement.',
            domain: 'physics',
            is_public: false,
            rank: 0.95,
            created_at: '2026-10-02T10:00:00Z',
          },
          {
            item_id: '660e8400-e29b-41d4-a716-446655440001',
            item_type: 'concept',
            title: 'Superposition',
            snippet: 'Linear combination of basis states.',
            domain: 'physics',
            is_public: false,
            rank: 0.88,
            created_at: '2026-10-02T10:05:00Z',
          },
        ],
        error: null,
      });

      const results = await searchKnowledge(mockSupabase, 'quantum computing', {
        scope: 'all',
        limit: 10,
        offset: 0,
      });

      expect(mockRpc).toHaveBeenCalledWith('search_knowledge_base', {
        p_query: 'quantum computing',
        p_scope: 'all',
        p_limit: 10,
        p_offset: 0,
      });

      expect(results).toHaveLength(2);
      expect(results[0].title).toBe('Quantum Computing Fundamentals');
      expect(results[0].type).toBe('map');
      expect(results[0].rank).toBe(0.95);
      expect(results[1].title).toBe('Superposition');
      expect(results[1].type).toBe('concept');
    });

    it('enforces pagination bounds: clamp limit to 1..100 and offset >= 0', async () => {
      mockRpc.mockResolvedValueOnce({ data: [], error: null });

      await searchKnowledge(mockSupabase, 'neural networks', {
        limit: 250, // exceeds max limit 100
        offset: -5,  // negative offset
      });

      expect(mockRpc).toHaveBeenCalledWith('search_knowledge_base', {
        p_query: 'neural networks',
        p_scope: 'all',
        p_limit: 100,
        p_offset: 0,
      });
    });

    it('throws error when database RPC returns an error', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'relation does not exist' },
      });

      await expect(searchKnowledge(mockSupabase, 'algorithms')).rejects.toThrow(
        'relation does not exist'
      );
    });
  });

  describe('searchUserKnowledge (Server Action Boundary)', () => {
    const mockRequireAuth = requireAuth as jest.Mock;
    const mockRateLimit = rateLimit as jest.Mock;
    const mockCreateClient = serverModule.createClient as jest.Mock;

    it('enforces authentication before searching', async () => {
      mockRequireAuth.mockRejectedValueOnce(new Error('Authentication required'));

      const result = await searchUserKnowledge('entropy');

      expect(result.data).toBeNull();
      expect(result.error).toContain('Authentication required');
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('enforces per-user rate limiting', async () => {
      mockRequireAuth.mockResolvedValueOnce('user-uuid-123');
      mockRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, reset: Date.now() + 60000 });

      const result = await searchUserKnowledge('entropy');

      expect(result.data).toBeNull();
      expect(result.error).toContain('Too many search requests');
      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('returns empty array when query is empty without invoking db client', async () => {
      mockRequireAuth.mockResolvedValueOnce('user-uuid-123');
      mockRateLimit.mockResolvedValueOnce({ success: true, remaining: 50, reset: Date.now() + 60000 });

      const result = await searchUserKnowledge('   ');

      expect(result.data).toEqual([]);
      expect(result.error).toBeNull();
      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('rejects oversized queries exceeding 200 characters', async () => {
      mockRequireAuth.mockResolvedValueOnce('user-uuid-123');
      mockRateLimit.mockResolvedValueOnce({ success: true, remaining: 50, reset: Date.now() + 60000 });

      const hugeQuery = 'q'.repeat(201);
      const result = await searchUserKnowledge(hugeQuery);

      expect(result.data).toBeNull();
      expect(result.error).toContain('exceeds maximum length of 200 characters');
      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('successfully queries and returns search results for authorized user', async () => {
      mockRequireAuth.mockResolvedValueOnce('user-uuid-123');
      mockRateLimit.mockResolvedValueOnce({ success: true, remaining: 50, reset: Date.now() + 60000 });
      mockCreateClient.mockResolvedValueOnce(mockSupabase);

      mockRpc.mockResolvedValueOnce({
        data: [
          {
            item_id: '770e8400-e29b-41d4-a716-446655440002',
            item_type: 'public_map',
            title: 'World History Overview',
            snippet: 'Timeline of major civilization milestones.',
            domain: 'history',
            is_public: true,
            rank: 0.82,
            created_at: '2026-10-01T12:00:00Z',
          },
        ],
        error: null,
      });

      const result = await searchUserKnowledge('world history', { scope: 'public' });

      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(1);
      expect(result.data![0].title).toBe('World History Overview');
      expect(result.data![0].isPublic).toBe(true);
      expect(mockRpc).toHaveBeenCalledWith('search_knowledge_base', {
        p_query: 'world history',
        p_scope: 'public',
        p_limit: 20,
        p_offset: 0,
      });
    });
  });
});
