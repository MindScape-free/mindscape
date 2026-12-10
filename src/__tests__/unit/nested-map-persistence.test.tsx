import { act, renderHook } from '@testing-library/react';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { useMindMapStack } from '@/hooks/use-mind-map-stack';
import { resolveNestedMaps } from '@/lib/nested-maps-group';
import { saveMindMap } from '@/lib/supabase-db';
import { createMockMindMapData } from '../helpers/test-data';
import type { MindMapData } from '@/types/mind-map';

const mockToast = jest.fn();
const mockParentLookup = jest.fn();
const mockClient = {
  from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mockParentLookup }) }) }) }),
};
const mockUser = { id: 'owner', email: 'owner@example.test' };
jest.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: mockUser, supabase: mockClient }) }));
jest.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock('@/lib/supabase-db', () => ({ getUserProfile: jest.fn().mockResolvedValue(null), saveMindMap: jest.fn() }));
jest.mock('@/lib/tracker', () => ({
  trackMapCreated: jest.fn().mockResolvedValue([]),
  trackNodesAdded: jest.fn().mockResolvedValue([]),
  trackNestedExpansion: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/app/actions', () => ({ logAdminActivityAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/concept-engine', () => ({ indexMapKnowledge: jest.fn().mockResolvedValue(undefined) }));

const save = jest.mocked(saveMindMap);
const map = (topic: string, id?: string): MindMapData => ({ ...createMockMindMapData(), topic, id });

function setup(initialData: MindMapData[]) {
  const onRemoteUpdate = jest.fn();
  const generate = jest.fn(async (topic: string) => ({ data: map(topic, 'generator-supplied-id'), error: null }));
  const view = renderHook(() => {
    const persistence = useMindMapPersistence({ onRemoteUpdate });
    const stack = useMindMapStack({
      initialData, expansionAdapter: { generate },
      persistenceAdapter: { persist: (value, id, silent) => persistence.saveMap(value, id, silent, undefined, true) },
    });
    return { ...persistence, ...stack };
  });
  return { ...view, onRemoteUpdate, generate };
}

beforeEach(() => {
  jest.clearAllMocks();
  save.mockReset();
  mockParentLookup.mockResolvedValue({ data: { id: 'parent' }, error: null });
});

it('keeps the parent active, saves nested rows with the immediate parent, and resolves the group from either map', async () => {
  save.mockResolvedValueOnce('child').mockResolvedValueOnce('grandchild');
  const { result, onRemoteUpdate } = setup([map('Stars', 'parent')]);
  await act(async () => { await result.current.push('Dust grains', 'dust'); });
  expect(result.current.currentMap.id).toBe('parent');
  const parentGroup = resolveNestedMaps({ current: result.current.currentMap, stack: result.current.stack, local: [] });
  expect(parentGroup.entries.map(item => item.id)).toEqual(['child']);
  expect(result.current.currentMap.nestedExpansions ?? []).toHaveLength(0);
  expect(save).toHaveBeenNthCalledWith(1, mockClient, 'owner', null,
    expect.objectContaining({ parent_map_id: 'parent', is_sub_map: true, is_public: false }), expect.anything(), null);
  act(() => result.current.navigate(1));
  await act(async () => { await result.current.push('Condensation', 'condensation', { mode: 'foreground' }); });
  expect(result.current.currentMap.id).toBe('grandchild');
  expect(save).toHaveBeenNthCalledWith(2, mockClient, 'owner', null,
    expect.objectContaining({ parent_map_id: 'child', is_sub_map: true }), expect.anything(), null);
  expect(onRemoteUpdate).not.toHaveBeenCalled();
  const local = resolveNestedMaps({ current: result.current.currentMap, stack: result.current.stack, local: [] });
  expect(local.main.id).toBe('parent');
  expect(local.entries.map(item => [item.id, item.parentMapId])).toEqual([['child', 'parent'], ['grandchild', 'child']]);
  // A reopened Canvas has no previous stack or embedded child list.
  const reloaded = resolveNestedMaps({
    current: { ...map('Condensation', 'grandchild'), parentMapId: 'child', isSubMap: true },
    stack: [], local: [], root: { id: 'parent', topic: 'Stars' }, saved: local.entries,
  });
  expect(reloaded.main.id).toBe('parent');
  expect(reloaded.entries.map(item => item.id)).toEqual(['child', 'grandchild']);
});

it('waits for a concurrent parent save and never updates a same-title row when inserting a child', async () => {
  const { result } = setup([map('Dust grains')]);
  let finish!: (value: string) => void;
  save.mockImplementationOnce(() => new Promise<string>(resolve => { finish = resolve; })).mockResolvedValueOnce('parent').mockResolvedValueOnce('child');
  await act(async () => {
    const first = result.current.saveMap(result.current.currentMap, undefined, true);
    const second = result.current.push('Dust grains', 'node');
    expect(save).toHaveBeenCalledTimes(1);
    finish('parent');
    await Promise.all([first, second]);
  });
  expect(save).toHaveBeenCalledTimes(3);
  expect(save).toHaveBeenNthCalledWith(2, mockClient, 'owner', 'parent', expect.anything(), expect.anything(), null);
  expect(save).toHaveBeenNthCalledWith(3, mockClient, 'owner', null,
    expect.objectContaining({ parent_map_id: 'parent' }), expect.anything(), null);
  expect(result.current.currentMap.id).toBe('parent');
});

it('leaves the parent intact after a child write fails and permits a retry', async () => {
  save.mockRejectedValueOnce(new Error('Database unavailable')).mockResolvedValueOnce('child');
  const { result, onRemoteUpdate } = setup([map('Stars', 'parent')]);
  await act(async () => { await expect(result.current.push('Dust grains', 'dust')).rejects.toThrow('Database unavailable'); });
  expect(result.current.stack.map(item => item.id)).toEqual(['parent']);
  expect(result.current.currentMap.nestedExpansions ?? []).toHaveLength(0);
  expect(onRemoteUpdate).not.toHaveBeenCalled();
  await act(async () => { await result.current.push('Dust grains', 'dust'); });
  expect(result.current.stack.map(item => item.id)).toEqual(['parent', 'child']);
});

it('does not generate a sub-map after an unconfirmed first save of its parent', async () => {
  save.mockResolvedValueOnce(undefined as unknown as string);
  const { result, generate } = setup([map('Unsaved parent')]);
  await act(async () => { await expect(result.current.push('Dust grains', 'dust')).rejects.toThrow('did not confirm'); });
  expect(generate).not.toHaveBeenCalled();
  expect(result.current.stack).toHaveLength(1);
});
