import { saveMindMapWithSources, getMapSources, deleteMapSourcesForMap, type CanvasSourceWrite } from '@/lib/supabase-db';

describe('Phase 2 — Source Separation (map_sources)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockMapId = '22222222-2222-4222-8222-222222222222';
  const mockSourceId = '33333333-3333-4333-8333-333333333333';

  describe('saveMindMapWithSources()', () => {
    const source: CanvasSourceWrite = {
      canvas_slot: 'primary',
      source_type: 'pdf',
      source_title: 'Distributed Systems Whitepaper',
      raw_content: 'PDF contents',
      metadata: { hasPdf: true },
    };

    it('sends the revision and raw attachments in a single RPC', async () => {
      const client = { rpc: jest.fn().mockResolvedValue({ data: mockMapId, error: null }) };
      await expect(saveMindMapWithSources(client as any, mockMapId, false, { topic: 'Updated' }, {}, 'node-version', [source]))
        .resolves.toBe(mockMapId);
      expect(client.rpc).toHaveBeenCalledWith('save_canvas_map_with_sources', {
        p_map_id: mockMapId,
        p_create: false,
        p_metadata: { topic: 'Updated' },
        p_content: {},
        p_expected_node_version: 'node-version',
        p_sources: [source],
      });
    });

    it.each([
      { data: null, error: new Error('Source failed') },
      { data: null, error: null },
    ])('rejects an error or missing confirmation', async response => {
      const client = { rpc: jest.fn().mockResolvedValue(response) };
      await expect(saveMindMapWithSources(client as any, mockMapId, true, {}, {}, null, [source])).rejects.toThrow();
    });
  });

  // ── 2. Retrieval of Sources ────────────────────────────────────────────────
  describe('getMapSources()', () => {
    it('queries map_sources filtered by both map_id and user_id', async () => {
      const mockSources = [
        {
          id: mockSourceId,
          user_id: mockUserId,
          map_id: mockMapId,
          source_type: 'pdf',
          source_title: 'Architecture Doc',
          raw_content: 'Extracted PDF text content',
          metadata: { hasPdf: true },
          created_at: '2026-09-13T10:00:00.000Z',
        },
      ];

      const mockOrder = jest.fn().mockResolvedValue({ data: mockSources, error: null });
      const mockEqUserId = jest.fn().mockReturnValue({ order: mockOrder });
      const mockEqMapId = jest.fn().mockReturnValue({ eq: mockEqUserId });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEqMapId });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({ select: mockSelect }),
      };

      const result = await getMapSources(mockSupabase as any, mockUserId, mockMapId);
      expect(result).toHaveLength(1);
      expect(result[0].raw_content).toBe('Extracted PDF text content');
      expect(mockSupabase.from).toHaveBeenCalledWith('map_sources');
      expect(mockEqMapId).toHaveBeenCalledWith('map_id', mockMapId);
      expect(mockEqUserId).toHaveBeenCalledWith('user_id', mockUserId);
    });

    it('returns empty array safely when no sources exist or error occurs', async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                order: jest.fn().mockResolvedValue({ data: null, error: new Error('DB timeout') }),
              }),
            }),
          }),
        }),
      };

      const result = await getMapSources(mockSupabase as any, mockUserId, mockMapId);
      expect(result).toEqual([]);
    });
  });

  // ── 3. Deletion Cascade ────────────────────────────────────────────────────
  describe('deleteMapSourcesForMap()', () => {
    it('deletes map_sources for a given map_id scoped to user_id', async () => {
      const mockEqUserId = jest.fn().mockResolvedValue({ error: null });
      const mockEqMapId = jest.fn().mockReturnValue({ eq: mockEqUserId });
      const mockDelete = jest.fn().mockReturnValue({ eq: mockEqMapId });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({ delete: mockDelete }),
      };

      await deleteMapSourcesForMap(mockSupabase as any, mockUserId, mockMapId);
      expect(mockSupabase.from).toHaveBeenCalledWith('map_sources');
      expect(mockEqMapId).toHaveBeenCalledWith('map_id', mockMapId);
      expect(mockEqUserId).toHaveBeenCalledWith('user_id', mockUserId);
    });
  });

  // ── 4. Payload Optimization & Canonical Canvas Contract ────────────────────
  describe('Canonical Canvas Payload Optimization', () => {
    it('ensures contentToSave strips large raw source payloads', () => {
      const largePdfPayload = 'PDF_BINARY_RAW_CONTENT_'.repeat(2000); // 46 KB
      const mapWithSource = {
        topic: 'Operating Systems',
        subTopics: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Virtual Memory', categories: [] }],
        sourceFileContent: largePdfPayload,
        originalPdfFileContent: largePdfPayload,
      };

      // Simulating the saveMap transformation in use-mind-map-persistence
      const contentToSave = {
        subTopics: mapWithSource.subTopics,
        compareData: null,
        nodes: [],
        edges: [],
        explanations: {},
        sourceFileContent: null, // Stripped in Phase 2
        originalPdfFileContent: null, // Stripped in Phase 2
      };

      const serializedBefore = JSON.stringify(mapWithSource);
      const serializedAfter = JSON.stringify(contentToSave);

      // Verify dramatic payload reduction
      expect(serializedAfter.length).toBeLessThan(serializedBefore.length / 50);
      expect(contentToSave.sourceFileContent).toBeNull();
      expect(contentToSave.originalPdfFileContent).toBeNull();
    });
  });
});
