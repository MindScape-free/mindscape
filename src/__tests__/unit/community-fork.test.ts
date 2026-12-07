import { forkCommunityMapAction } from '@/app/actions/community';
import { requireAuth } from '@/lib/require-auth';
import { isUUIDv4 } from '@/lib/node-identity';

jest.mock('@/lib/require-auth', () => ({
  requireAuth: jest.fn(),
}));

const PUBLIC_MAP_ID = '11111111-1111-4111-8111-111111111111';
const UNPUBLISHED_MAP_ID = '22222222-2222-4222-8222-222222222222';

const mockPublicMap = {
  id: PUBLIC_MAP_ID,
  original_author_id: 'original-author-uuid',
  is_public: true,
  topic: 'Advanced Astrophysics',
  summary: 'A deep dive into stellar nucleosynthesis.',
  content: {
    topic: 'Advanced Astrophysics',
    mode: 'single',
    depth: 'deep',
    aiPersona: 'Sage',
    thumbnailUrl: 'https://example.com/astro.png',
    nodeCount: 12,
    subTopics: [
      {
        id: 'node-a',
        name: 'Stellar Fusion',
        description: 'Proton-proton chain and CNO cycle.',
        categories: [],
      },
    ],
  },
};

const mockSupabaseAdmin = {
  from: jest.fn(),
  rpc: jest.fn().mockResolvedValue({ data: null, error: null }),
};

jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => mockSupabaseAdmin,
}));

describe('Community Fork Security Contract (Decision #4)', () => {
  const mockRequireAuth = requireAuth as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabaseAdmin.rpc.mockResolvedValue({ data: null, error: null });
  });

  it('rejects unauthenticated callers attempting to fork a map', async () => {
    mockRequireAuth.mockRejectedValueOnce(new Error('Authentication required. Please sign in.'));

    const result = await forkCommunityMapAction(PUBLIC_MAP_ID);

    expect(result.success).toBe(false);
    expect(result.error).toContain('Authentication required');
    expect(mockSupabaseAdmin.from).not.toHaveBeenCalled();
  });

  it('forks a public map creating a fresh private map with fresh UUIDv4 node identities and no title column', async () => {
    const callerUserId = 'new-student-user-uuid';
    mockRequireAuth.mockResolvedValueOnce(callerUserId);

    let insertedRow: any = null;
    const publicEqCalls: Array<[string, any]> = [];

    mockSupabaseAdmin.from.mockImplementation((table: string) => {
      if (table === 'public_mindmaps') {
        const builder: any = {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn((col: string, val: any) => {
            publicEqCalls.push([col, val]);
            return builder;
          }),
          single: jest.fn().mockResolvedValue({ data: mockPublicMap, error: null }),
        };
        return builder;
      }
      if (table === 'mindmaps') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: { id: PUBLIC_MAP_ID }, error: null }),
          insert: jest.fn().mockImplementation((row: any) => {
            insertedRow = row;
            return Promise.resolve({ error: null });
          }),
        };
      }
      return {};
    });

    const result = await forkCommunityMapAction(PUBLIC_MAP_ID);

    expect(result.success).toBe(true);
    expect(result.newMapId).toBeDefined();
    expect(isUUIDv4(result.newMapId)).toBe(true);

    // Verify public_mindmaps query filtered by is_public = true
    expect(publicEqCalls).toContainEqual(['id', PUBLIC_MAP_ID]);
    expect(publicEqCalls).toContainEqual(['is_public', true]);

    // Verify ownership was assigned to the caller, NOT the original author
    expect(insertedRow).toBeTruthy();
    expect(insertedRow.user_id).toBe(callerUserId);
    expect(insertedRow.is_public).toBe(false);
    expect(insertedRow.title).toBeUndefined();
    expect(insertedRow.topic).toBe('Advanced Astrophysics');
    expect(insertedRow.mode).toBe('single');
    expect(insertedRow.depth).toBe('deep');
    expect(insertedRow.ai_persona).toBe('Sage');
    expect(insertedRow.thumbnail_url).toBe('https://example.com/astro.png');
    expect(insertedRow.node_count).toBe(12);
    expect(insertedRow.forked_from).toBe(PUBLIC_MAP_ID);

    expect(mockSupabaseAdmin.rpc).toHaveBeenCalledWith('increment_fork_count', { map_id: PUBLIC_MAP_ID });

    // Verify that every node in the forked map received a fresh RFC 4122 UUIDv4
    const forkedNodes = insertedRow.content.subTopics;
    expect(forkedNodes).toHaveLength(1);
    expect(isUUIDv4(forkedNodes[0].id)).toBe(true);
    expect(forkedNodes[0].id).not.toBe('node-a'); // Must NOT copy original node ID
  });

  it('omits forked_from when source row no longer exists in mindmaps and tolerates RPC failures', async () => {
    const callerUserId = 'new-student-user-uuid';
    mockRequireAuth.mockResolvedValueOnce(callerUserId);
    mockSupabaseAdmin.rpc.mockRejectedValueOnce(new Error('RPC unavailable'));

    let insertedRow: any = null;

    mockSupabaseAdmin.from.mockImplementation((table: string) => {
      if (table === 'public_mindmaps') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: mockPublicMap, error: null }),
        };
      }
      if (table === 'mindmaps') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          insert: jest.fn().mockImplementation((row: any) => {
            insertedRow = row;
            return Promise.resolve({ error: null });
          }),
        };
      }
      return {};
    });

    const result = await forkCommunityMapAction(PUBLIC_MAP_ID);
    expect(result.success).toBe(true);
    expect(insertedRow.forked_from).toBeUndefined();
  });

  it('returns error when public map is not found or not public', async () => {
    mockRequireAuth.mockResolvedValueOnce('user-1');

    mockSupabaseAdmin.from.mockImplementation((table: string) => {
      if (table === 'public_mindmaps') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }),
        };
      }
      return {};
    });

    const result = await forkCommunityMapAction(UNPUBLISHED_MAP_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Public map not found');
  });

  it('rejects malformed non-UUID map IDs', async () => {
    mockRequireAuth.mockResolvedValueOnce('user-1');

    const result = await forkCommunityMapAction('unpublished-id');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Valid map ID is required');
  });
});
