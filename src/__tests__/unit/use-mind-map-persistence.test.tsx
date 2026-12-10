import { act, renderHook } from '@testing-library/react';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { queueAutomaticLibraryCover } from '@/lib/automatic-library-cover';
import { canvasMapKey, createCanvasSaveGuard, updateCanvasMapByKey } from '@/lib/canvas-save-guard';
import { saveMindMap, saveMindMapWithSources } from '@/lib/supabase-db';
import type { MindMapData } from '@/types/mind-map';
import { createMockCompareMindMap, createMockMindMapData, mockMapId } from '../helpers/test-data';

jest.mock('@/lib/auth-context', () => {
  const session = { user: { id: 'save-test-user' }, supabase: {} };
  return { useAuth: () => session };
});
jest.mock('@/hooks/use-toast', () => {
  const toast = jest.fn();
  return { useToast: () => ({ toast }) };
});
jest.mock('@/lib/supabase-db', () => ({
  getUserProfile: jest.fn().mockResolvedValue(null),
  saveMindMap: jest.fn(),
  saveMindMapWithSources: jest.fn(),
}));
jest.mock('@/lib/concept-engine', () => ({
  indexMapKnowledge: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/tracker', () => ({ trackMapCreated: jest.fn().mockResolvedValue([]), trackNodesAdded: jest.fn().mockResolvedValue([]), trackNestedExpansion: jest.fn().mockResolvedValue([]) }));
jest.mock('@/app/actions', () => ({ logAdminActivityAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/automatic-library-cover', () => ({ queueAutomaticLibraryCover: jest.fn().mockResolvedValue('saved') }));

const writeMap = jest.mocked(saveMindMap);
const writeWithSources = jest.mocked(saveMindMapWithSources);

beforeEach(() => {
  jest.useFakeTimers();
  writeMap.mockReset();
  writeWithSources.mockReset().mockImplementation(async (_client, mapId) => mapId);
  jest.mocked(queueAutomaticLibraryCover).mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

it('does not acknowledge a failed Canvas write', async () => {
  const warning = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { result } = renderHook(() => useMindMapPersistence());
    const guard = createCanvasSaveGuard();
    const clearDirty = jest.fn();
    guard.markEdited();
    writeMap.mockRejectedValueOnce(new Error('offline'));

    await act(async () => {
      await result.current.saveMap(createMockMindMapData(), mockMapId, true, guard.capture(clearDirty));
    });

    expect(writeMap).toHaveBeenCalledTimes(1);
    expect(clearDirty).not.toHaveBeenCalled();
  } finally {
    warning.mockRestore();
  }
});

it('acknowledges a queued revision only when its own write succeeds', async () => {
  const { result } = renderHook(() => useMindMapPersistence());
  const guard = createCanvasSaveGuard();
  const clearDirty = jest.fn();
  let resolveFirst!: (mapId: string) => void;
  let resolveQueued!: (mapId: string) => void;
  writeMap.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
  writeMap.mockImplementationOnce(() => new Promise(resolve => { resolveQueued = resolve; }));

  guard.markEdited();
  const first = result.current.saveMap(createMockMindMapData({ topic: 'Original' }), mockMapId, true, guard.capture(clearDirty));
  guard.markEdited();
  const queued = result.current.saveMap(createMockMindMapData({ topic: 'Edited' }), mockMapId, true, guard.capture(clearDirty));

  expect(writeMap).toHaveBeenCalledTimes(1);
  expect(clearDirty).not.toHaveBeenCalled();

  await act(async () => {
    resolveFirst(mockMapId);
    await first;
  });
  expect(writeMap).toHaveBeenCalledTimes(2);
  expect(clearDirty).not.toHaveBeenCalled();

  await act(async () => {
    resolveQueued(mockMapId);
    await queued;
  });
  expect(clearDirty).toHaveBeenCalledTimes(1);
});

it('inserts two same-title drafts and queues later revisions against each draft’s own row', async () => {
  const { result } = renderHook(() => useMindMapPersistence());
  const a = createMockMindMapData({ id: undefined, canvasDraftId: 'draft-a', topic: 'Same title' });
  const b = { ...a, canvasDraftId: 'draft-b' };
  writeMap.mockImplementation(async (_client, _user, id, metadata) => id ?? metadata.id);
  await act(async () => {
    const first = result.current.saveMap(a, undefined, true);
    const edit = result.current.saveMap({ ...a, summary: 'Updated A' }, undefined, true);
    const second = result.current.saveMap(b, undefined, true);
    await expect(Promise.all([first, edit, second])).resolves.toEqual(['draft-a', 'draft-a', 'draft-b']);
  });
  expect(writeMap.mock.calls.map(([, , id, metadata]) => [id, metadata.id])).toEqual([
    [null, 'draft-a'], [null, 'draft-b'], ['draft-a', undefined],
  ]);
});

it('keeps both maps’ queued edits during rapid switches and applies late results to their own map', async () => {
  const a = createMockMindMapData({ id: 'map-a', topic: 'Same title', summary: 'A1' });
  const b = createMockMindMapData({ id: 'map-b', topic: 'Same title', summary: 'B1' });
  let stack: MindMapData[] = [a, b];
  let activeKey = canvasMapKey(a);
  const activeMap = () => stack.find(map => canvasMapKey(map) === activeKey);
  const guardA = createCanvasSaveGuard();
  const guardB = createCanvasSaveGuard();
  const clearA = jest.fn();
  const clearB = jest.fn();
  const { result } = renderHook(() => useMindMapPersistence({
    onRemoteUpdate: (data, key, replace) => { stack = updateCanvasMapByKey(stack, key, data, replace); },
  }));
  const finish = new Map<string, (id: string) => void>();
  writeMap.mockImplementation((_client, _user, _id, metadata) =>
    new Promise(resolve => { finish.set(metadata.summary, resolve); }));

  const a1 = result.current.saveMap(a, undefined, true, guardA.capture(clearA));
  activeKey = canvasMapKey(b);
  const b1 = result.current.saveMap(b, undefined, true, guardB.capture(clearB));
  activeKey = canvasMapKey(a);
  guardA.markEdited();
  const a2 = { ...a, summary: 'A2' };
  stack[0] = a2;
  const queuedA = result.current.saveMap(a2, undefined, true, guardA.capture(clearA));
  activeKey = canvasMapKey(b);
  guardB.markEdited();
  const b2 = { ...b, summary: 'B2' };
  stack[1] = b2;
  const queuedB = result.current.saveMap(b2, undefined, true, guardB.capture(clearB));

  expect([...finish.keys()]).toEqual(['A1', 'B1']);
  await act(async () => {
    finish.get('B1')!('map-b');
    await b1;
  });
  expect([...finish.keys()]).toEqual(['A1', 'B1', 'B2']);
  expect(activeMap()?.summary).toBe('B2');
  expect(clearB).not.toHaveBeenCalled();
  await act(async () => {
    finish.get('B2')!('map-b');
    await queuedB;
    finish.get('A1')!('map-a');
    await a1;
  });
  expect(activeMap()?.id).toBe('map-b');
  expect(stack[0].summary).toBe('A2');
  expect(clearA).not.toHaveBeenCalled();
  await act(async () => {
    finish.get('A2')!('map-a');
    await queuedA;
  });
  expect(activeMap()?.summary).toBe('B2');
  expect(clearA).toHaveBeenCalledTimes(1);
  expect(clearB).toHaveBeenCalledTimes(1);
  expect(writeMap.mock.calls.map(([, , id, metadata]) => [id, metadata.summary])).toEqual([
    ['map-a', 'A1'], ['map-b', 'B1'], ['map-b', 'B2'], ['map-a', 'A2'],
  ]);
});

it('does not overwrite a same-title comparison and commits its attachments to distinct slots', async () => {
  const { result } = renderHook(() => useMindMapPersistence());
  writeMap.mockResolvedValueOnce('original-id');
  const original = createMockCompareMindMap({ topic: 'Report vs Report' });
  await act(async () => {
    await result.current.saveMap(original, 'original-id', true);
    await result.current.saveMap({ ...original, id: undefined, canvasDraftId: 'new-id', sourceFileContent: 'first report', sourceFileType: 'pdf', sourceFile2Content: 'second report', sourceFile2Type: 'text' }, undefined, true);
  });
  expect(writeMap.mock.calls.map(call => call[2])).toEqual(['original-id']);
  expect(writeWithSources).toHaveBeenCalledWith(expect.anything(), 'new-id', true, expect.anything(), expect.anything(), null, [
    expect.objectContaining({ canvas_slot: 'primary', raw_content: 'first report', metadata: { compareSide: 'A', hasPdf: false } }),
    expect.objectContaining({ canvas_slot: 'secondary', raw_content: 'second report', metadata: { compareSide: 'B', hasPdf: false } }),
  ]);
});

it('keeps a failed attachment save dirty and confirms a retry only after the transaction succeeds', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const onRemoteUpdate = jest.fn();
    const { result } = renderHook(() => useMindMapPersistence({ onRemoteUpdate, generateNewCover: true }));
    const draft = createMockMindMapData({
      id: undefined,
      canvasDraftId: 'attachment-draft',
      sourceFileType: 'pdf',
      originalPdfFileContent: 'PDF data',
      sourceFileContent: 'Extracted PDF text',
    });
    const confirmation = { isCurrent: () => true, markCommitted: jest.fn() };
    writeWithSources.mockRejectedValueOnce(new Error('Attachment write failed'));
    await act(async () => {
      await expect(result.current.saveMap(draft, undefined, false, confirmation)).resolves.toBeUndefined();
    });
    expect(confirmation.markCommitted).not.toHaveBeenCalled();
    expect(onRemoteUpdate).not.toHaveBeenCalled();
    expect(queueAutomaticLibraryCover).not.toHaveBeenCalled();
    expect(writeMap).not.toHaveBeenCalled();

    let finish!: (id: string) => void;
    writeWithSources.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const retry = result.current.saveMap(draft, undefined, false, confirmation);
    expect(confirmation.markCommitted).not.toHaveBeenCalled();
    await act(async () => {
      finish('attachment-draft');
      await expect(retry).resolves.toBe('attachment-draft');
    });
    expect(confirmation.markCommitted).toHaveBeenCalledTimes(1);
    expect(onRemoteUpdate).toHaveBeenCalledTimes(1);
    expect(writeWithSources.mock.calls[1]?.[6][0]).toMatchObject({
      raw_content: 'PDF data', metadata: { hasPdf: true, extractedText: 'Extracted PDF text' },
    });

    await act(async () => { await result.current.saveMap(draft, undefined, true); });
    expect(writeWithSources.mock.calls.map(([, id, create, , , , sources]) =>
      [id, create, sources.map(source => source.canvas_slot)]
    )).toEqual([
      ['attachment-draft', true, ['primary']],
      ['attachment-draft', true, ['primary']],
      ['attachment-draft', false, ['primary']],
    ]);
  } finally {
    log.mockRestore();
  }
});

it.each([
  createMockMindMapData({ depth: 'low' }),
  createMockCompareMindMap({ depth: 'medium' }),
  createMockMindMapData({ depth: 'deep', sourceFileType: 'multi' }),
])('starts a background cover only after a new Canvas map saves', async (map) => {
  const { result } = renderHook(() => useMindMapPersistence({ generateNewCover: true }));
  let resolveSave!: (id: string) => void;
  writeMap.mockImplementationOnce(() => new Promise(resolve => { resolveSave = resolve; }));
  const runningCover = new Promise<'saved'>(() => {});
  jest.mocked(queueAutomaticLibraryCover).mockReturnValueOnce(runningCover);
  const saved = result.current.saveMap({ ...map, id: undefined }, undefined, true);
  expect(queueAutomaticLibraryCover).not.toHaveBeenCalled();
  await act(async () => {
    resolveSave('new-cover-map');
    await expect(saved).resolves.toBe('new-cover-map');
  });
  expect(queueAutomaticLibraryCover).toHaveBeenCalledWith(expect.anything(), 'save-test-user', 'new-cover-map', map.topic);
});

it('never queues a cover when updating a map or saving a branch or a map with a cover', async () => {
  const { result } = renderHook(() => useMindMapPersistence({ generateNewCover: true }));
  writeMap.mockResolvedValueOnce('existing').mockResolvedValueOnce('sub-map').mockResolvedValueOnce('has-cover');
  await act(async () => {
    await result.current.saveMap(createMockMindMapData(), 'existing', true);
    await result.current.saveMap(createMockMindMapData({ id: undefined, topic: 'Child map', isSubMap: true, parentMapId: 'existing' }), undefined, true);
    await result.current.saveMap(createMockMindMapData({ id: undefined, topic: 'Already has art', thumbnailUrl: 'https://example.com/cover.webp' }), undefined, true);
  });
  expect(queueAutomaticLibraryCover).not.toHaveBeenCalled();
});
