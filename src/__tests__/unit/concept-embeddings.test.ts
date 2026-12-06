import {
  computeConceptContentHash,
  computeEmbeddingCacheKey,
  isEmbeddingCached,
  generateMockEmbedding,
  generateEmbedding,
  syncConceptEmbedding,
  searchConceptsSemantic,
  searchConceptsHybrid,
  queueConceptEmbeddingsBatch,
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_EMBEDDING_DIMENSIONS,
  SUPPORTED_DIMENSIONS,
  ConceptEmbeddingRecord,
} from '@/lib/embedding-engine';

describe('Phase 8 — Semantic Vector Index (concept_embeddings)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = 'c1111111-1111-4111-8111-111111111111';

  // ── 1. Content Hashing & Cache Identity ────────────────────────────────────
  describe('Embedding Cache Identity (content_hash + model + dimensions)', () => {
    it('produces deterministic SHA-256 hash for concept content', () => {
      const hash1 = computeConceptContentHash('Merge Sort', 'Algorithms', 'Divide and conquer');
      const hash2 = computeConceptContentHash('Merge Sort', 'Algorithms', 'Divide and conquer');
      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('changes content_hash when description or name changes', () => {
      const baseHash = computeConceptContentHash('Merge Sort', 'Algorithms', 'Divide and conquer');
      const changedDescHash = computeConceptContentHash('Merge Sort', 'Algorithms', 'Updated description');
      const changedNameHash = computeConceptContentHash('Quick Sort', 'Algorithms', 'Divide and conquer');

      expect(baseHash).not.toBe(changedDescHash);
      expect(baseHash).not.toBe(changedNameHash);
    });

    it('identifies cache HIT when content_hash, model, and dimensions ALL match', () => {
      const contentHash = computeConceptContentHash('Binary Search', 'Algorithms', 'Logarithmic search');
      const existing: ConceptEmbeddingRecord = {
        conceptId: mockConceptId,
        userId: mockUserId,
        model: DEFAULT_EMBEDDING_MODEL,
        dimensions: DEFAULT_EMBEDDING_DIMENSIONS,
        contentHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const isCached = isEmbeddingCached(
        existing,
        contentHash,
        DEFAULT_EMBEDDING_MODEL,
        DEFAULT_EMBEDDING_DIMENSIONS
      );
      expect(isCached).toBe(true);
    });

    it('identifies cache MISS when model changes even if text content is identical', () => {
      // Invariant from Gate I Authorization Patch:
      // Changing the model must force re-embedding.
      const contentHash = computeConceptContentHash('Binary Search', 'Algorithms', 'Logarithmic search');
      const existing: ConceptEmbeddingRecord = {
        conceptId: mockConceptId,
        userId: mockUserId,
        model: 'text-embedding-3-small',
        dimensions: 1536,
        contentHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Querying with a different model (e.g. text-embedding-3-large)
      const isCached = isEmbeddingCached(
        existing,
        contentHash,
        'text-embedding-3-large',
        1536
      );
      expect(isCached).toBe(false);
    });

    it('identifies cache MISS when dimensions change even if text content is identical', () => {
      const contentHash = computeConceptContentHash('Binary Search', 'Algorithms', 'Logarithmic search');
      const existing: ConceptEmbeddingRecord = {
        conceptId: mockConceptId,
        userId: mockUserId,
        model: DEFAULT_EMBEDDING_MODEL,
        dimensions: 1536,
        contentHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Querying with reduced dimensions (e.g. 512)
      const isCached = isEmbeddingCached(
        existing,
        contentHash,
        DEFAULT_EMBEDDING_MODEL,
        512
      );
      expect(isCached).toBe(false);
    });
  });

  // ── 2. Dimension Contract & Mock Vector Generator ──────────────────────────
  describe('Dimension Contract (1536 Invariant) & Mock Generator', () => {
    it('generates an exact 1536-dimensional vector when dimensions = 1536', () => {
      const vec = generateMockEmbedding('Quicksort algorithm', 1536);
      expect(vec).toHaveLength(1536);
    });

    it('strictly rejects non-1536 dimensions in generateMockEmbedding', () => {
      expect(() => generateMockEmbedding('Quicksort algorithm', 512)).toThrow(
        /Phase 8 strictly supports 1536 dimensions only/
      );
      expect(() => generateMockEmbedding('Quicksort algorithm', 3072)).toThrow(
        /Phase 8 strictly supports 1536 dimensions only/
      );
    });

    it('strictly rejects non-1536 dimensions in generateEmbedding', async () => {
      await expect(
        generateEmbedding('Quicksort algorithm', { dimensions: 768, mock: true })
      ).rejects.toThrow(/Phase 8 strictly supports 1536 dimensions only/);
    });

    it('generates an L2-normalized unit vector (|v| ≈ 1.0)', () => {
      const vec = generateMockEmbedding('Neural Networks');
      const magnitudeSquared = vec.reduce((sum, val) => sum + val * val, 0);
      expect(Math.sqrt(magnitudeSquared)).toBeCloseTo(1.0, 3);
    });

    it('is 100% deterministic for identical text', () => {
      const vec1 = generateMockEmbedding('Dynamic Programming');
      const vec2 = generateMockEmbedding('Dynamic Programming');
      expect(vec1).toEqual(vec2);
    });

    it('produces different vectors for different text', () => {
      const vec1 = generateMockEmbedding('Heap Sort');
      const vec2 = generateMockEmbedding('Trie Data Structure');
      expect(vec1).not.toEqual(vec2);
    });
  });

  // ── 3. Production Mock Elimination (Blocker 2 Regression Tests) ───────────
  describe('Production Mock Fallback Elimination', () => {
    it('returns null when API key is missing and mock is NOT explicitly requested', async () => {
      const originalEnv = process.env.OPENAI_API_KEY;
      delete process.env.OPENAI_API_KEY;
      try {
        const result = await generateEmbedding('Test Concept', { mock: false });
        expect(result).toBeNull();
      } finally {
        process.env.OPENAI_API_KEY = originalEnv;
      }
    });

    it('returns null when provider fails and mock is NOT explicitly requested', async () => {
      const originalFetch = global.fetch;
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
      }) as any;

      try {
        const result = await generateEmbedding('Test Concept', {
          apiKey: 'test-key',
          mock: false,
        });
        expect(result).toBeNull();
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('generates mock embedding ONLY when mock: true is explicitly provided', async () => {
      const result = await generateEmbedding('Test Concept', { mock: true });
      expect(result).not.toBeNull();
      expect(result).toHaveLength(1536);
    });
  });

  // ── 4. Synchronization & Cache Skip ───────────────────────────────────────
  describe('syncConceptEmbedding()', () => {
    it('skips embedding computation when cache identity matches', async () => {
      const concept = {
        id: mockConceptId,
        name: 'Graph Traversal',
        domain: 'CS',
        description: 'BFS and DFS exploration',
      };
      const contentHash = computeConceptContentHash(concept.name, concept.domain, concept.description);

      const mockExistingRow = {
        concept_id: mockConceptId,
        user_id: mockUserId,
        model: DEFAULT_EMBEDDING_MODEL,
        dimensions: DEFAULT_EMBEDDING_DIMENSIONS,
        content_hash: contentHash,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: mockExistingRow, error: null }),
              }),
            }),
          }),
          upsert: jest.fn(),
        }),
      };

      const record = await syncConceptEmbedding(mockSupabase as any, mockUserId, concept);

      expect(record).not.toBeNull();
      expect(record?.contentHash).toBe(contentHash);
      // Upsert must NOT be called when cached
      expect(mockSupabase.from().upsert).not.toHaveBeenCalled();
    });

    it('computes and upserts embedding on cache miss or content change when mock is explicit', async () => {
      const concept = {
        id: mockConceptId,
        name: 'Dijkstra',
        domain: 'Graph Theory',
        description: 'Shortest path finder',
      };

      const mockUpsertedRow = {
        concept_id: mockConceptId,
        user_id: mockUserId,
        model: DEFAULT_EMBEDDING_MODEL,
        dimensions: DEFAULT_EMBEDDING_DIMENSIONS,
        content_hash: computeConceptContentHash(concept.name, concept.domain, concept.description),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }), // Cache miss
              }),
            }),
          }),
          upsert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({ data: mockUpsertedRow, error: null }),
            }),
          }),
        }),
      };

      const record = await syncConceptEmbedding(mockSupabase as any, mockUserId, concept, { mock: true });

      expect(record).not.toBeNull();
      expect(mockSupabase.from().upsert).toHaveBeenCalled();
    });

    it('does NOT persist mock embedding or call upsert when provider fails (Blocker 2 Regression)', async () => {
      const concept = {
        id: mockConceptId,
        name: 'A* Search',
        domain: 'Graph Theory',
        description: 'Heuristic shortest path',
      };

      const originalFetch = global.fetch;
      // Simulate provider failure
      global.fetch = jest.fn().mockRejectedValue(new Error('Network timeout')) as any;

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
          upsert: jest.fn(),
        }),
      };

      try {
        const record = await syncConceptEmbedding(
          mockSupabase as any,
          mockUserId,
          concept,
          { mock: false } // Production call without mock flag
        );

        // Result is null and upsert is NEVER called
        expect(record).toBeNull();
        expect(mockSupabase.from().upsert).not.toHaveBeenCalled();
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  // ── 4. Hybrid Search Normalization & FTS Fallback ──────────────────────────
  describe('Hybrid Search Normalization & FTS Fallback', () => {
    it('rejects negative weights or zero total weight with an error', async () => {
      const mockSupabase = { rpc: jest.fn() };

      await expect(
        searchConceptsHybrid(mockSupabase as any, mockUserId, 'sorting', null, {
          ftsWeight: -1,
          vectorWeight: 0.5,
        })
      ).rejects.toThrow(/Invalid search weights/);

      await expect(
        searchConceptsHybrid(mockSupabase as any, mockUserId, 'sorting', null, {
          ftsWeight: 0,
          vectorWeight: 0,
        })
      ).rejects.toThrow(/Invalid search weights/);
    });

    it('gracefully degrades to pure FTS when query embedding is null', async () => {
      const mockRows = [
        {
          concept_id: mockConceptId,
          concept_name: 'Bubble Sort',
          canonical_key: 'bubble_sort',
          domain: 'Algorithms',
          description: 'Comparison sort',
          fts_rank: 0.8,
          similarity: 0.0,
          combined_score: 0.8,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
      };

      const results = await searchConceptsHybrid(
        mockSupabase as any,
        mockUserId,
        'bubble sort',
        null // NULL embedding
      );

      expect(mockSupabase.rpc).toHaveBeenCalledWith('hybrid_search_user_concepts', {
        p_user_id: mockUserId,
        p_query: 'bubble sort',
        p_query_embedding: undefined,
        p_limit: 10,
        p_fts_weight: 0.5,
        p_vector_weight: 0.5,
      });

      expect(results).toHaveLength(1);
      expect(results[0].conceptName).toBe('Bubble Sort');
      expect(results[0].combinedScore).toBe(0.8);
    });

    it('gracefully degrades to pure FTS when query embedding dimension does not match 1536', async () => {
      const mockRows = [
        {
          concept_id: mockConceptId,
          concept_name: 'Bubble Sort',
          canonical_key: 'bubble_sort',
          domain: 'Algorithms',
          description: 'Comparison sort',
          fts_rank: 0.8,
          similarity: 0.0,
          combined_score: 0.8,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
      };

      // Mismatched vector of length 512
      const mismatchedVector = new Array(512).fill(0.1);
      const results = await searchConceptsHybrid(
        mockSupabase as any,
        mockUserId,
        'bubble sort',
        mismatchedVector
      );

      // Must call RPC with p_query_embedding as undefined (degraded to pure FTS)
      expect(mockSupabase.rpc).toHaveBeenCalledWith('hybrid_search_user_concepts', {
        p_user_id: mockUserId,
        p_query: 'bubble sort',
        p_query_embedding: undefined,
        p_limit: 10,
        p_fts_weight: 0.5,
        p_vector_weight: 0.5,
      });
      expect(results).toHaveLength(1);
    });
  });

  // ── 5. Semantic Search & RPC Client ───────────────────────────────────────
  describe('searchConceptsSemantic()', () => {
    it('invokes match_user_concepts RPC with vector string and threshold parameters', async () => {
      const mockRows = [
        {
          concept_id: mockConceptId,
          concept_name: 'Merge Sort',
          canonical_key: 'merge_sort',
          domain: 'Algorithms',
          description: 'Divide and conquer sorting algorithm',
          similarity: 0.92,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
      };

      const queryVector = generateMockEmbedding('divide and conquer', 1536);
      const results = await searchConceptsSemantic(
        mockSupabase as any,
        mockUserId,
        queryVector,
        { threshold: 0.7, limit: 5 }
      );

      expect(mockSupabase.rpc).toHaveBeenCalledWith(
        'match_user_concepts',
        expect.objectContaining({
          p_user_id: mockUserId,
          p_match_threshold: 0.7,
          p_match_count: 5,
        })
      );

      expect(results).toHaveLength(1);
      expect(results[0].similarity).toBe(0.92);
      expect(results[0].conceptName).toBe('Merge Sort');
    });

    it('returns empty array and skips RPC when query embedding dimension !== 1536', async () => {
      const mockSupabase = { rpc: jest.fn() };
      const invalidVector = new Array(768).fill(0.1);

      const results = await searchConceptsSemantic(
        mockSupabase as any,
        mockUserId,
        invalidVector
      );

      expect(results).toEqual([]);
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('returns empty array without throwing when RPC errors', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: null, error: new Error('Network offline') }),
      };

      const results = await searchConceptsSemantic(
        mockSupabase as any,
        mockUserId,
        generateMockEmbedding('test', 1536)
      );
      expect(results).toEqual([]);
    });
  });

  // ── 6. Decoupled Asynchronous Batch Ingestion ─────────────────────────────
  describe('queueConceptEmbeddingsBatch()', () => {
    it('runs asynchronously and handles errors without throwing or blocking callers', async () => {
      const mockSupabase = {
        from: jest.fn().mockImplementation(() => {
          throw new Error('Database connection reset');
        }),
      };

      // Must resolve immediately without throwing unhandled exceptions
      await expect(
        queueConceptEmbeddingsBatch(mockSupabase as any, mockUserId, [
          { id: 'c1', name: 'Concept 1' },
          { id: 'c2', name: 'Concept 2' },
        ])
      ).resolves.toBeUndefined();
    });
  });
});
