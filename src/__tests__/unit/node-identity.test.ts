import {
  isUUIDv4,
  generateNodeUuid,
  sanitizeAiNodeId,
  preserveOrAssignNodeUuid,
  normalizeMindMapNodeIds,
  backfillLegacyContent,
  backfillMapInDatabaseWithCas,
  UUIDV4_REGEX,
} from '@/lib/node-identity';
import { mapToMindMapData } from '@/app/actions';
import { MindMapData, SingleMindMapData } from '@/types/mind-map';

describe('Phase 1 — Node Identity Foundation', () => {
  // ── 1. Strict UUIDv4 Validation ──────────────────────────────────────────
  describe('isUUIDv4 validator', () => {
    it('accepts valid RFC 4122 UUIDv4 strings', () => {
      const validV4_1 = 'c4d3b6f0-3f4a-4a4b-9e8c-123456789abc';
      const validV4_2 = crypto.randomUUID();
      expect(isUUIDv4(validV4_1)).toBe(true);
      expect(isUUIDv4(validV4_2)).toBe(true);
    });

    it('rejects non-v4 UUIDs (e.g. UUIDv1)', () => {
      // UUIDv1 has '1' as 13th character
      const uuidV1 = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
      expect(isUUIDv4(uuidV1)).toBe(false);
    });

    it('rejects legacy synthetic IDs and hashes', () => {
      expect(isUUIDv4('st-0')).toBe(false);
      expect(isUUIDv4('topic-0')).toBe(false);
      expect(isUUIDv4('cat-0-1')).toBe(false);
      expect(isUUIDv4('topic-1234567')).toBe(false);
      expect(isUUIDv4('nexus-abc')).toBe(false);
      expect(isUUIDv4('')).toBe(false);
    });

    it('rejects non-string types safely', () => {
      expect(isUUIDv4(null)).toBe(false);
      expect(isUUIDv4(undefined)).toBe(false);
      expect(isUUIDv4(12345)).toBe(false);
      expect(isUUIDv4({})).toBe(false);
      expect(isUUIDv4([])).toBe(false);
    });
  });

  // ── 2. AI ID Unconditional Rejection ─────────────────────────────────────
  describe('AI-ID Discard & Sanitize Contract', () => {
    it('generates a fresh UUIDv4 when AI outputs no ID', () => {
      const id = sanitizeAiNodeId(undefined);
      expect(isUUIDv4(id)).toBe(true);
    });

    it('discards AI legacy string IDs and replaces with UUIDv4', () => {
      const id = sanitizeAiNodeId('topic-algorithms');
      expect(isUUIDv4(id)).toBe(true);
      expect(id).not.toBe('topic-algorithms');
    });

    it('CRITICAL: unconditionally discards AI output even if AI provides a valid UUIDv4', () => {
      const aiProvidedUuid = 'a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab';
      const assignedId = sanitizeAiNodeId(aiProvidedUuid);

      // Must be a valid UUIDv4, but MUST NOT be the AI-provided one
      expect(isUUIDv4(assignedId)).toBe(true);
      expect(assignedId).not.toBe(aiProvidedUuid);
    });

    it('mapToMindMapData discards AI-provided UUIDs on all nodes', async () => {
      const aiProvidedTopicId = crypto.randomUUID();
      const aiProvidedCatId = crypto.randomUUID();
      const aiProvidedSubCatId = crypto.randomUUID();

      const rawAiOutput = {
        topic: 'AI Knowledge Graph',
        subTopics: [
          {
            id: aiProvidedTopicId,
            name: 'Machine Learning',
            categories: [
              {
                id: aiProvidedCatId,
                name: 'Supervised Learning',
                subCategories: [
                  {
                    id: aiProvidedSubCatId,
                    name: 'Linear Regression',
                    description: 'Basic regression model',
                  },
                ],
              },
            ],
          },
        ],
      };

      const mapped = (await mapToMindMapData(rawAiOutput, 'low', { isAiOutput: true })) as SingleMindMapData;
      const mappedTopic = mapped.subTopics[0];
      const mappedCat = mappedTopic.categories[0];
      const mappedSubCat = mappedCat.subCategories[0];

      // All nodes must have valid UUIDv4
      expect(isUUIDv4(mappedTopic.id)).toBe(true);
      expect(isUUIDv4(mappedCat.id)).toBe(true);
      expect(isUUIDv4(mappedSubCat.id)).toBe(true);

      // AI-provided IDs MUST BE DISCARDED
      expect(mappedTopic.id).not.toBe(aiProvidedTopicId);
      expect(mappedCat.id).not.toBe(aiProvidedCatId);
      expect(mappedSubCat.id).not.toBe(aiProvidedSubCatId);
    });
  });

  // ── 3. Persisted Valid UUIDv4 Preservation ────────────────────────────────
  describe('Preserving Valid UUIDv4 on Persisted Maps', () => {
    it('preserves existing valid UUIDv4 when isAiOutput is false', async () => {
      const existingTopicId = crypto.randomUUID();
      const existingCatId = crypto.randomUUID();
      const existingSubCatId = crypto.randomUUID();

      const persistedMap = {
        topic: 'Persisted Architecture',
        subTopics: [
          {
            id: existingTopicId,
            name: 'Storage Engines',
            categories: [
              {
                id: existingCatId,
                name: 'PostgreSQL',
                subCategories: [
                  {
                    id: existingSubCatId,
                    name: 'WAL Logging',
                    description: 'Write-ahead log details',
                  },
                ],
              },
            ],
          },
        ],
      };

      const mapped = (await mapToMindMapData(persistedMap, 'medium', { isAiOutput: false })) as SingleMindMapData;
      expect(mapped.subTopics[0].id).toBe(existingTopicId);
      expect(mapped.subTopics[0].categories[0].id).toBe(existingCatId);
      expect(mapped.subTopics[0].categories[0].subCategories[0].id).toBe(existingSubCatId);
    });
  });

  // ── 4. Immutability Across Mutations ─────────────────────────────────────
  describe('Node Immutability Across Mutations', () => {
    const originalTopicId = crypto.randomUUID();
    const originalCatId = crypto.randomUUID();
    const originalSubCatId1 = crypto.randomUUID();
    const originalSubCatId2 = crypto.randomUUID();

    const baseMap: SingleMindMapData = {
      mode: 'single',
      topic: 'Algorithms',
      nodeCount: 5,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      subTopics: [
        {
          id: originalTopicId,
          name: 'Sorting',
          icon: 'flag',
          categories: [
            {
              id: originalCatId,
              name: 'Comparison Sorts',
              icon: 'folder',
              subCategories: [
                { id: originalSubCatId1, name: 'QuickSort', description: 'O(n log n)', icon: 'zap' },
                { id: originalSubCatId2, name: 'BubbleSort', description: 'O(n^2)', icon: 'zap' },
              ],
            },
          ],
        },
      ],
    };

    it('renaming a node preserves its node.id (prevents hash drift)', () => {
      const cloned = JSON.parse(JSON.stringify(baseMap));
      // Rename subtopic from "Sorting" to "Advanced Divide-and-Conquer Sorting"
      cloned.subTopics[0].name = 'Advanced Divide-and-Conquer Sorting';
      // Rename subcategory from "QuickSort" to "Dual-Pivot QuickSort"
      cloned.subTopics[0].categories[0].subCategories[0].name = 'Dual-Pivot QuickSort';

      const { data: normalized } = normalizeMindMapNodeIds(cloned);
      expect(normalized.subTopics[0].id).toBe(originalTopicId);
      expect(normalized.subTopics[0].categories[0].subCategories[0].id).toBe(originalSubCatId1);
    });

    it('reordering siblings preserves each node.id', () => {
      const cloned = JSON.parse(JSON.stringify(baseMap));
      const subCats = cloned.subTopics[0].categories[0].subCategories;
      // Reverse order: BubbleSort first, QuickSort second
      cloned.subTopics[0].categories[0].subCategories = [subCats[1], subCats[0]];

      const { data: normalized } = normalizeMindMapNodeIds(cloned);
      expect(normalized.subTopics[0].categories[0].subCategories[0].id).toBe(originalSubCatId2);
      expect(normalized.subTopics[0].categories[0].subCategories[1].id).toBe(originalSubCatId1);
    });

    it('deleting a sibling preserves remaining siblings node.id', () => {
      const cloned = JSON.parse(JSON.stringify(baseMap));
      // Delete QuickSort (index 0)
      cloned.subTopics[0].categories[0].subCategories.splice(0, 1);

      const { data: normalized } = normalizeMindMapNodeIds(cloned);
      expect(normalized.subTopics[0].categories[0].subCategories).toHaveLength(1);
      expect(normalized.subTopics[0].categories[0].subCategories[0].id).toBe(originalSubCatId2);
    });

    it('adding a new sibling assigns UUIDv4 to the new node while preserving existing IDs', () => {
      const cloned = JSON.parse(JSON.stringify(baseMap));
      // Add MergeSort without ID
      cloned.subTopics[0].categories[0].subCategories.push({
        name: 'MergeSort',
        description: 'Stable sort',
      });

      const { data: normalized, backfilled } = normalizeMindMapNodeIds(cloned);
      expect(backfilled).toBe(true);
      expect(normalized.subTopics[0].categories[0].subCategories[0].id).toBe(originalSubCatId1);
      expect(normalized.subTopics[0].categories[0].subCategories[1].id).toBe(originalSubCatId2);
      const newSubCat = normalized.subTopics[0].categories[0].subCategories[2];
      expect(isUUIDv4(newSubCat.id)).toBe(true);
      expect(newSubCat.id).not.toBe(originalSubCatId1);
      expect(newSubCat.id).not.toBe(originalSubCatId2);
    });
  });

  // ── 5. Legacy Map Backfill (Idempotent) ──────────────────────────────────
  describe('Legacy Map Backfill', () => {
    it('backfills missing and legacy synthetic IDs with valid UUIDv4', () => {
      const legacyContent = {
        subTopics: [
          {
            id: 'st-0', // legacy positional ID
            name: 'Operating Systems',
            categories: [
              {
                id: 'cat-0-0', // legacy positional ID
                name: 'Memory',
                subCategories: [
                  { name: 'Virtual Memory' }, // completely missing ID
                ],
              },
            ],
          },
        ],
      };

      const { content: backfilledContent, backfilled } = backfillLegacyContent(legacyContent);
      expect(backfilled).toBe(true);

      const st = backfilledContent.subTopics[0];
      const cat = st.categories[0];
      const subCat = cat.subCategories[0];

      expect(isUUIDv4(st.id)).toBe(true);
      expect(isUUIDv4(cat.id)).toBe(true);
      expect(isUUIDv4(subCat.id)).toBe(true);

      expect(st.id).not.toBe('st-0');
      expect(cat.id).not.toBe('cat-0-0');
    });

    it('is strictly idempotent: second backfill pass makes 0 changes', () => {
      const legacyContent = {
        subTopics: [
          {
            name: 'Networking',
            categories: [
              {
                name: 'Protocols',
                subCategories: [{ name: 'TCP' }, { name: 'UDP' }],
              },
            ],
          },
        ],
      };

      // First pass
      const pass1 = backfillLegacyContent(legacyContent);
      expect(pass1.backfilled).toBe(true);

      const pass1Json = JSON.stringify(pass1.content);

      // Second pass on already backfilled content
      const pass2 = backfillLegacyContent(pass1.content);
      expect(pass2.backfilled).toBe(false);
      expect(JSON.stringify(pass2.content)).toBe(pass1Json);
    });
  });

  // ── 6. Concurrent Legacy Backfill with CAS Protection ────────────────────
  describe('CAS Protection for Concurrent Backfill', () => {
    it('succeeds when updated_at matches expected version', async () => {
      const initialUpdatedAt = '2026-09-13T10:00:00.000Z';
      const mockRow = {
        id: 'map-123',
        user_id: 'user-abc',
        updated_at: initialUpdatedAt,
        content: {
          subTopics: [{ name: 'Topic 1', categories: [] }],
        },
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
              }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  select: jest.fn().mockResolvedValue({ data: [{ id: 'map-123' }], error: null }),
                }),
              }),
            }),
          }),
        }),
      };

      const result = await backfillMapInDatabaseWithCas(mockSupabase, 'user-abc', 'map-123');
      expect(result.success).toBe(true);
      expect(result.backfilled).toBe(true);
      expect(result.conflict).toBeUndefined();
    });

    it('detects concurrent modification and aborts without overwriting', async () => {
      const staleUpdatedAt = '2026-09-13T10:00:00.000Z';
      const mockRow = {
        id: 'map-123',
        user_id: 'user-abc',
        updated_at: staleUpdatedAt,
        content: {
          subTopics: [{ name: 'Topic 1', categories: [] }],
        },
      };

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
              }),
            }),
          }),
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  // Empty array returned because eq('updated_at', staleUpdatedAt) matched 0 rows!
                  select: jest.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          }),
        }),
      };

      const result = await backfillMapInDatabaseWithCas(mockSupabase, 'user-abc', 'map-123');
      expect(result.success).toBe(false);
      expect(result.conflict).toBe(true);
      expect(result.error).toContain('Concurrent modification detected');
    });
  });

  // ── 7. Reload Persistence ────────────────────────────────────────────────
  describe('Reload Persistence', () => {
    it('maintains exact node identities through JSON stringify/parse simulation', () => {
      const { data: initialMap } = normalizeMindMapNodeIds({
        mode: 'single',
        topic: 'Data Persistence',
        nodeCount: 3,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        subTopics: [
          {
            name: 'Databases',
            icon: 'database',
            categories: [
              {
                name: 'ACID',
                icon: 'lock',
                subCategories: [{ name: 'Atomicity', description: 'All or nothing' }],
              },
            ],
          },
        ],
      } as SingleMindMapData);

      const topicId = initialMap.subTopics[0].id;
      const catId = initialMap.subTopics[0].categories[0].id;
      const subCatId = initialMap.subTopics[0].categories[0].subCategories[0].id;

      // Simulate serialization to PostgreSQL JSONB
      const serialized = JSON.stringify(initialMap);

      // Simulate deserialization on load
      const loaded = JSON.parse(serialized);
      const { data: reloadedMap, backfilled } = normalizeMindMapNodeIds(loaded);

      // No backfill required since all IDs are already valid UUIDv4
      expect(backfilled).toBe(false);
      expect(reloadedMap.subTopics[0].id).toBe(topicId);
      expect(reloadedMap.subTopics[0].categories[0].id).toBe(catId);
      expect(reloadedMap.subTopics[0].categories[0].subCategories[0].id).toBe(subCatId);
    });
  });
});
