import { commitMindMapNodeEdit, previewMindMapNodeEdit } from '@/app/actions/node-edits';
import { generateMindMapAction } from '@/app/actions/generation';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { requireAuth } from '@/lib/require-auth';

jest.mock('@/lib/require-auth', () => ({ requireAuth: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: jest.fn() }));
jest.mock('@/lib/rate-limit', () => ({ rateLimit: jest.fn(async () => ({ success: true })) }));
jest.mock('@/app/actions/generation', () => ({ generateMindMapAction: jest.fn() }));

const mapId = '12e1c315-fda1-49fe-985a-2ea3518d6a18';
const nodeId = '275a397e-e292-4e99-810f-4d51e8c42b31';
const childId = 'a304ef06-707d-4fb2-8112-2b27e7e4a5b1';
const topic = { id: nodeId, name: 'Planets', icon: 'circle', categories: [] };
const byOwner = jest.fn();
const db = { from: jest.fn(), rpc: jest.fn() };
let rev: string;
let isOwned: boolean;
let ready: boolean;
let mapMode: 'single' | 'multi';
let storedTopicId: string | undefined;

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireAuth).mockResolvedValue('verified-owner');
  jest.mocked(getSupabaseAdmin).mockReturnValue(db as unknown as ReturnType<typeof getSupabaseAdmin>);
  rev = '2026-12-10T09:00:00Z';
  isOwned = true;
  ready = true;
  mapMode = 'single';
  storedTopicId = nodeId;
  jest.requireMock('@/lib/rate-limit').rateLimit.mockResolvedValue({ success: true });
  db.from.mockImplementation(() => {
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn(function (this: unknown, column: string, value: string) { if (column === 'user_id') byOwner(value); return this; }),
      order: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn(async () => ({ data: isOwned ? { id: mapId, topic: 'Space', mode: mapMode, updated_at: rev, content: { subTopics: [{ ...topic, id: storedTopicId }] } } : null })),
      range: jest.fn(async () => ({ data: [{ id: mapId, updated_at: rev }, { id: childId, topic: 'Planets', parent_map_id: mapId, updated_at: rev, origin: nodeId }] })),
    };
    return query;
  });
  db.rpc.mockImplementation(async (_name, params) => !ready ? { error: { code: 'PGRST202' } } :
    { data: params.p_scope ? '2026-12-10T10:00:00Z' : rev });
});
const deleteRequest = { mapId, nodeId, operation: 'delete' };
const extendRequest = { mapId, nodeId, operation: 'extend' };

test('only reads maps for the signed-in owner and refuses missing ownership', async () => {
  isOwned = false;
  expect((await previewMindMapNodeEdit(deleteRequest)).error).toMatch(/owner/);
  expect(byOwner).toHaveBeenCalledWith('verified-owner');
  expect(db.rpc).not.toHaveBeenCalled();
});

test.each([false, true])('commits only the confirmed linked sub-maps: %s', async deleteLinked => {
  const { preview } = await previewMindMapNodeEdit(deleteRequest);
  expect(preview?.linked.map(map => map.id)).toEqual([childId]);
  const result = await commitMindMapNodeEdit({ ...deleteRequest, token: preview?.token, deleteLinked });
  expect(result.update?.subTopics).toEqual([]);
  expect(db.rpc).toHaveBeenLastCalledWith('commit_mindmap_node_edit', expect.objectContaining({
    p_owner: 'verified-owner', p_map: mapId, p_delete: deleteLinked ? [childId] : [],
  }));
  expect(generateMindMapAction).not.toHaveBeenCalled();
});

test('a changed revision blocks the edit before model use', async () => {
  const { preview } = await previewMindMapNodeEdit(extendRequest);
  rev = '2026-12-10T09:30:00Z';
  expect((await commitMindMapNodeEdit({ ...extendRequest, token: preview?.token, deleteLinked: false })).error).toMatch(/changed/);
  expect(generateMindMapAction).not.toHaveBeenCalled();
  expect(db.rpc.mock.calls).toHaveLength(1);
});

test('model failure and missing migration do not perform any writes', async () => {
  jest.mocked(generateMindMapAction).mockResolvedValue({ data: null, error: 'Provider failed' });
  const { preview } = await previewMindMapNodeEdit(extendRequest);
  expect((await commitMindMapNodeEdit({ ...extendRequest, token: preview?.token, deleteLinked: false })).error).toMatch(/Nothing was changed/);
  expect(db.rpc.mock.calls.every(([, request]) => request.p_scope === null)).toBe(true);
  ready = false;
  expect((await previewMindMapNodeEdit(extendRequest)).error).toMatch(/database update/);
});

test('generates more children only for the requested node and never deletes linked maps', async () => {
  jest.mocked(generateMindMapAction).mockResolvedValue({
    data: { mode: 'single', topic: 'Planets', subTopics: [{ name: 'Planet science', icon: 'circle', categories: [{
      name: 'Orbits', icon: 'circle', subCategories: [{ name: 'Ellipses', description: 'Many planetary orbits are elliptical.' }],
    }] }] },
    error: null,
  });
  const { preview } = await previewMindMapNodeEdit(extendRequest);
  const result = await commitMindMapNodeEdit({ ...extendRequest, token: preview?.token, deleteLinked: false });
  expect(result.update?.subTopics[0].categories[0].name).toBe('Orbits');
  expect(result.deletedIds).toEqual([]);
  expect(generateMindMapAction).toHaveBeenCalledWith(expect.objectContaining({
    topic: 'Planets', parentTopic: 'Space', context: expect.stringContaining('Propose different categories'),
  }), expect.anything());
});


test.each(['single', 'multi'] as const)('the owned %s map can preview and commit a node edit', async mode => {
  mapMode = mode;
  const { preview } = await previewMindMapNodeEdit(deleteRequest);
  expect(preview?.name).toBe('Planets');
  expect((await commitMindMapNodeEdit({ ...deleteRequest, token: preview?.token, deleteLinked: false })).update?.subTopics).toEqual([]);
});

test('an older Single map with unpersisted node IDs uses only the exact saved revision', async () => {
  storedTopicId = undefined;
  const request = { ...deleteRequest, legacy: { revision: rev, path: [0], name: 'Planets' } };
  const { preview } = await previewMindMapNodeEdit(request);
  expect(preview?.name).toBe('Planets');
  expect((await previewMindMapNodeEdit({ ...request, legacy: { ...request.legacy, name: 'Different node' } })).error).toMatch(/not saved/);
  rev = '2026-12-10T09:30:00Z';
  expect((await commitMindMapNodeEdit({ ...request, token: preview?.token, deleteLinked: false })).error).toMatch(/changed/);
  expect(db.rpc.mock.calls.every(([, params]) => params.p_scope === null)).toBe(true);
  const latest = { ...request, legacy: { ...request.legacy, revision: rev } };
  const updatedPreview = (await previewMindMapNodeEdit(latest)).preview;
  expect((await commitMindMapNodeEdit({ ...latest, token: updatedPreview?.token, deleteLinked: false })).update?.subTopics).toEqual([]);
});

test('cannot use an old position to act on a different node that already has a durable ID', async () => {
  const otherId = 'ce4d879d-ec8b-443d-ba0f-473193c58f73';
  const res = await previewMindMapNodeEdit({ ...deleteRequest, nodeId: otherId, legacy: { revision: rev, path: [0], name: 'Planets' } });
  expect(res.error).toMatch(/not saved/);
  expect(db.rpc).not.toHaveBeenCalled();
});
