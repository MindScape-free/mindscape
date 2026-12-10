/**
 * Integration tests for community server actions.
 *
 * These tests verify the community.ts server actions against a mock Supabase store:
 *   - publishMindMapAction() — publishes a mind map to the community
 *   - removeFromCommunityAction() — removes a mind map from the community
 *   - categorizeMindMapAction() — AI categorization (graceful degradation)
 */

import { createMockSupabaseClient } from '../helpers/supabase-mock';
import { mockUserId, mockMapId, createMockDbRow, mockUserIdAlt } from '../helpers/test-data';

// ── Build shared mock store ────────────────────────────────────────────────

// We need the mock client to pre-seed users, then expose the store for assertion
const mockClient = createMockSupabaseClient({
  users: new Map([
    [mockUserId, { id: mockUserId, is_admin: true }],
    [mockUserIdAlt, { id: mockUserIdAlt, is_admin: false }],
  ]),
});
const store = mockClient._store;
let activeClient = mockClient;

// ── Mock Supabase Admin ────────────────────────────────────────────────────

jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => activeClient,
  isUserAdminServer: jest.fn(async (userId: string) => {
    const row = activeClient._store.users.get(userId);
    return row?.is_admin === true || userId === mockUserId; // mockUserId is admin
  }),
  logActivityAdmin: jest.fn(async (entry: Record<string, any>) => {
    activeClient._store.admin_activity_log.push(entry);
  }),
  getMindMapAdmin: jest.fn(),
  getUserImageSettingsAdmin: jest.fn(),
}));

// ── Mock requireAuth (session verification) ────────────────────────────────
// community actions now verify the caller's session matches the claimed
// userId. Default to mockUserId (admin); individual tests override it.
jest.mock('@/lib/require-auth', () => ({
  requireAuth: jest.fn(),
}));

// Note: AI flow module mocks (categorize-mind-map, suggest-related-topics, lib/serialize)
// were previously needed to prevent cheerio ESM loading. They have been removed
// because the jest.config.ts moduleNameMapper for cheerio handles this now.
// The only exports imported from community.ts (publishMindMapAction,
// removeFromCommunityAction) do not use those AI modules directly.

jest.spyOn(console, 'warn').mockImplementation(() => {});
jest.spyOn(console, 'error').mockImplementation(() => {});

// ── Import after mocks ─────────────────────────────────────────────────────

// Note: Only import publish and remove actions here — categorizeMindMapAction
// triggers AI module loading that pulls in cheerio (ESM-only), which requires
// separate jest config for transform. The categorization test is covered
// in the categorize-mind-map unit tests instead.
import { publishMindMapAction, removeFromCommunityAction } from '@/app/actions/community';
import { requireAuth } from '@/lib/require-auth';

const mockRequireAuth = requireAuth as jest.Mock;

// ── Setup ──────────────────────────────────────────────────────────────────

beforeEach(() => {
  activeClient = mockClient;
  mockRequireAuth.mockResolvedValue(mockUserId);
  store.mindmaps.clear();
  store.public_mindmaps.clear();
  store.admin_activity_log = [];
});

function seedMindMap(overrides: Record<string, any> = {}) {
  const row = createMockDbRow(overrides);
  store.mindmaps.set(mockMapId, row);
  return row;
}

// ── PUBLISH ────────────────────────────────────────────────────────────────

describe('publishMindMapAction', () => {
  it('publishes a mind map successfully', async () => {
    seedMindMap();

    const result = await publishMindMapAction(mockMapId, {
      topic: 'Introduction to Machine Learning',
      summary: 'A comprehensive overview.',
      authorName: 'Test User',
      originalAuthorId: mockUserId,
      publicCategories: ['technology', 'ai'],
    }, mockUserId);

    expect(result.success).toBe(true);
    expect(result.error).toBeNull();

    const pubEntry = store.public_mindmaps.get(mockMapId)!;
    expect(pubEntry).toBeTruthy();
    expect(pubEntry.topic).toBe('Introduction to Machine Learning');
    expect(pubEntry.is_public).toBe(true);
  });

  it('returns error when mapId is missing', async () => {
    const result = await publishMindMapAction('', {}, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('required');
  });

  it('returns error when publicData is missing', async () => {
    const result = await publishMindMapAction(mockMapId, null as any, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('required');
  });

  it('returns error when userId is empty', async () => {
    const result = await publishMindMapAction(mockMapId, { topic: 'Test' }, '');
    expect(result.success).toBe(false);
    expect(result.error).toContain('required');
  });

  it('allows an admin to publish another user\'s map', async () => {
    seedMindMap({ user_id: mockUserIdAlt });

    const result = await publishMindMapAction(mockMapId, {
      topic: 'Admin Published',
      authorName: 'Admin',
      originalAuthorId: mockUserIdAlt,
      publicCategories: [],
    }, mockUserId); // Admin user publishes

    expect(result.success).toBe(true);
    const pubEntry = store.public_mindmaps.get(mockMapId)!;
    expect(pubEntry).toBeTruthy();
    expect(pubEntry.topic).toBe('Admin Published');
  });

  it('rejects publishing when session does not match the claimed userId', async () => {
    // Session user is mockUserId (admin), but the client claims mockUserIdAlt.
    mockRequireAuth.mockResolvedValue(mockUserId);
    seedMindMap({ user_id: mockUserIdAlt });

    const result = await publishMindMapAction(mockMapId, {
      topic: 'Forge Attempt',
      authorName: 'Attacker',
      originalAuthorId: mockUserIdAlt,
      publicCategories: [],
    }, mockUserIdAlt);

    expect(result.success).toBe(false);
    expect(result.error).toBe('Unauthorized');
    expect(store.public_mindmaps.has(mockMapId)).toBe(false);
  });

  it('logs admin activity on publish', async () => {
    seedMindMap();

    await publishMindMapAction(mockMapId, {
      topic: 'Activity Test', authorName: 'Tester',
      originalAuthorId: mockUserId, publicCategories: [],
    }, mockUserId);

    expect(store.admin_activity_log.length).toBeGreaterThanOrEqual(1);
    const logEntry = store.admin_activity_log[0] as any;
    expect(logEntry.type).toBe('MAP_PUBLISHED');
    expect(logEntry.targetId).toBe(mockMapId);
  });

  it('is idempotent — publishing the same map twice succeeds and preserves published_at', async () => {
    seedMindMap();
    const publicData = { topic: 'Idempotent', authorName: 'Tester', originalAuthorId: mockUserId, publicCategories: [] };

    const first = await publishMindMapAction(mockMapId, publicData, mockUserId);
    expect(first.success).toBe(true);
    const firstPublishedAt = store.public_mindmaps.get(mockMapId)!.published_at;

    const second = await publishMindMapAction(mockMapId, { ...publicData, topic: 'Idempotent Updated' }, mockUserId);
    expect(second.success).toBe(true);
    const pubEntry = store.public_mindmaps.get(mockMapId)!;
    expect(pubEntry.topic).toBe('Idempotent Updated');
    expect(pubEntry.published_at).toBe(firstPublishedAt);
  });

  it('defaults topic/summary/content from sourceMap, strips private source fields, embeds metadata, and sets mindmaps.is_public', async () => {
    seedMindMap({
      topic: 'Source Topic',
      summary: 'Source Summary',
      mode: 'single',
      depth: 'deep',
      ai_persona: 'Sage',
      thumbnail_url: 'https://example.com/thumb.png',
      node_count: 14,
      content: {
        subTopics: [{ id: 'st-1', name: 'Core' }],
        shortTitle: 'Short Source',
        sourceFileContent: 'PRIVATE_RAW_TEXT',
        originalPdfFileContent: 'PRIVATE_PDF_BASE64',
        sourceFile2Content: 'PRIVATE_SECOND_SOURCE',
        pinnedMessages: [{ content: 'PRIVATE_CHAT' }],
      },
    });

    const result = await publishMindMapAction(mockMapId, {
      authorName: 'Test User',
      authorAvatar: 'https://example.com/avatar.png',
      publicCategories: ['science'],
    }, mockUserId);

    expect(result.success).toBe(true);
    expect(result.error).toBeNull();

    const pubEntry = store.public_mindmaps.get(mockMapId)!;
    expect(pubEntry.topic).toBe('Source Topic');
    expect(pubEntry.summary).toBe('Source Summary');
    expect(pubEntry.content.thumbnailUrl).toBe('https://example.com/thumb.png');
    expect(pubEntry.content.shortTitle).toBe('Short Source');
    expect(pubEntry.content.depth).toBe('deep');
    expect(pubEntry.content.mode).toBe('single');
    expect(pubEntry.content.authorAvatar).toBe('https://example.com/avatar.png');
    expect(pubEntry.content.sourceFileContent).toBeUndefined();
    expect(pubEntry.content.originalPdfFileContent).toBeUndefined();
    expect(pubEntry.content.sourceFile2Content).toBeUndefined();
    expect(pubEntry.content.pinnedMessages).toBeUndefined();
    expect(pubEntry.content.subTopics).toEqual([{ id: 'st-1', name: 'Core' }]);

    const mindmapRow = store.mindmaps.get(mockMapId)!;
    expect(mindmapRow.is_public).toBe(true);
  });

  it('returns error and does not flip mindmaps.is_public when public_mindmaps upsert fails', async () => {
    const errorClient = createMockSupabaseClient(
      {
        users: new Map([[mockUserId, { id: mockUserId, is_admin: true }]]),
        mindmaps: new Map([[mockMapId, createMockDbRow({ is_public: false })]]),
      },
      [{ table: 'public_mindmaps', operation: 'upsert', error: { message: 'Upsert failed' } }]
    );
    activeClient = errorClient;

    const result = await publishMindMapAction(mockMapId, { topic: 'Fail Test', authorName: 'Tester' }, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Upsert failed');
    expect(errorClient._store.mindmaps.get(mockMapId)!.is_public).toBe(false);
  });

  it('returns error and rolls back new public_mindmaps row when mindmaps update fails', async () => {
    const errorClient = createMockSupabaseClient(
      {
        users: new Map([[mockUserId, { id: mockUserId, is_admin: true }]]),
        mindmaps: new Map([[mockMapId, createMockDbRow({ is_public: false })]]),
      },
      [{ table: 'mindmaps', operation: 'update', error: { message: 'Mindmap update failed' } }]
    );
    activeClient = errorClient;

    const result = await publishMindMapAction(mockMapId, { topic: 'Rollback Test', authorName: 'Tester' }, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Mindmap update failed');
    expect(errorClient._store.public_mindmaps.has(mockMapId)).toBe(false);
  });
});

// ── REMOVE FROM COMMUNITY ──────────────────────────────────────────────────

describe('removeFromCommunityAction', () => {
  it('removes a published map from the community', async () => {
    seedMindMap({ is_public: true });
    store.public_mindmaps.set(mockMapId, {
      id: mockMapId, topic: 'To Remove', is_public: true, original_author_id: mockUserId,
    });

    const result = await removeFromCommunityAction(mockMapId, mockUserId);
    expect(result.success).toBe(true);
    expect(store.public_mindmaps.has(mockMapId)).toBe(false);
  });

  it('returns error when map not in community', async () => {
    const result = await removeFromCommunityAction('non-existent', mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('allows the original author to remove their own map and sets mindmaps.is_public = false', async () => {
    mockRequireAuth.mockResolvedValue(mockUserIdAlt);
    seedMindMap({ user_id: mockUserIdAlt, is_public: true });
    store.public_mindmaps.set(mockMapId, {
      id: mockMapId, topic: 'Own Map', original_author_id: mockUserIdAlt,
    });

    const result = await removeFromCommunityAction(mockMapId, mockUserIdAlt);
    expect(result.success).toBe(true);
    expect(store.public_mindmaps.has(mockMapId)).toBe(false);
    expect(store.mindmaps.get(mockMapId)!.is_public).toBe(false);
  });

  it('allows admin to remove any map and resets mindmaps.is_public = false', async () => {
    seedMindMap({ user_id: mockUserIdAlt, is_public: true });
    store.public_mindmaps.set(mockMapId, {
      id: mockMapId, topic: 'Admin Remove', original_author_id: mockUserIdAlt,
    });

    const result = await removeFromCommunityAction(mockMapId, mockUserId); // Admin
    expect(result.success).toBe(true);
    expect(store.public_mindmaps.has(mockMapId)).toBe(false);
    expect(store.mindmaps.get(mockMapId)!.is_public).toBe(false);
  });

  it('returns error when public_mindmaps delete fails', async () => {
    const errorClient = createMockSupabaseClient(
      {
        users: new Map([[mockUserId, { id: mockUserId, is_admin: true }]]),
        mindmaps: new Map([[mockMapId, createMockDbRow({ is_public: true })]]),
        public_mindmaps: new Map([[mockMapId, { id: mockMapId, topic: 'Fail Delete', original_author_id: mockUserId }]]),
      },
      [{ table: 'public_mindmaps', operation: 'delete', error: { message: 'Delete failed' } }]
    );
    activeClient = errorClient;

    const result = await removeFromCommunityAction(mockMapId, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Delete failed');
    expect(errorClient._store.mindmaps.get(mockMapId)!.is_public).toBe(true);
  });

  it('returns error when mindmaps is_public reset fails during removal', async () => {
    const errorClient = createMockSupabaseClient(
      {
        users: new Map([[mockUserId, { id: mockUserId, is_admin: true }]]),
        mindmaps: new Map([[mockMapId, createMockDbRow({ is_public: true })]]),
        public_mindmaps: new Map([[mockMapId, { id: mockMapId, topic: 'Fail Update', original_author_id: mockUserId }]]),
      },
      [{ table: 'mindmaps', operation: 'update', error: { message: 'Update visibility failed' } }]
    );
    activeClient = errorClient;

    const result = await removeFromCommunityAction(mockMapId, mockUserId);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Update visibility failed');
  });

  it('rejects removal when session does not match the claimed userId', async () => {
    // Session user is mockUserId (admin), but the client claims mockUserIdAlt.
    mockRequireAuth.mockResolvedValue(mockUserId);
    seedMindMap({ user_id: mockUserIdAlt, is_public: true });
    store.public_mindmaps.set(mockMapId, {
      id: mockMapId, topic: 'Forge Attempt', original_author_id: mockUserIdAlt,
    });

    const result = await removeFromCommunityAction(mockMapId, mockUserIdAlt);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Unauthorized');
    expect(store.public_mindmaps.has(mockMapId)).toBe(true);
  });

  it('logs admin activity on removal', async () => {
    seedMindMap({ is_public: true });
    store.public_mindmaps.set(mockMapId, {
      id: mockMapId, topic: 'Log Test', original_author_id: mockUserId,
    });

    await removeFromCommunityAction(mockMapId, mockUserId);
    expect(store.admin_activity_log.length).toBeGreaterThanOrEqual(1);
    const lastEntry = store.admin_activity_log[store.admin_activity_log.length - 1] as any;
    expect(lastEntry.type).toBe('MAP_REMOVED');
  });
});

// categorizeMindMapAction test is in a separate test file to avoid
// pulling in AI module ESM dependencies (cheerio, etc.)

afterAll(() => {
  jest.restoreAllMocks();
});
