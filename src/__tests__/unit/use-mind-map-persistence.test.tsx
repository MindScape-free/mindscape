import { act, renderHook } from '@testing-library/react';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { queueAutomaticLibraryCover } from '@/lib/automatic-library-cover';
import { createCanvasSaveGuard } from '@/lib/canvas-save-guard';
import { saveMindMap, saveMapSource } from '@/lib/supabase-db';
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
  saveMapSource: jest.fn().mockResolvedValue('source-fixture'),
}));
jest.mock('@/lib/concept-engine', () => ({
  indexMapKnowledge: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/tracker', () => ({ trackMapCreated: jest.fn().mockResolvedValue([]), trackNodesAdded: jest.fn().mockResolvedValue([]), trackNestedExpansion: jest.fn().mockResolvedValue([]) }));
jest.mock('@/app/actions', () => ({ logAdminActivityAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/automatic-library-cover', () => ({ queueAutomaticLibraryCover: jest.fn().mockResolvedValue('saved') }));

const writeMap = jest.mocked(saveMindMap);

beforeEach(() => {
  jest.useFakeTimers();
  writeMap.mockReset();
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
      await result.current.saveMap(createMockMindMapData(), mockMapId, true, 0, guard.capture(clearDirty));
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
  const first = result.current.saveMap(createMockMindMapData({ topic: 'Original' }), mockMapId, true, 0, guard.capture(clearDirty));
  guard.markEdited();
  await result.current.saveMap(createMockMindMapData({ topic: 'Edited' }), mockMapId, true, 0, guard.capture(clearDirty));

  expect(writeMap).toHaveBeenCalledTimes(1);
  expect(clearDirty).not.toHaveBeenCalled();

  await act(async () => {
    resolveFirst(mockMapId);
    await first;
    jest.advanceTimersByTime(500);
  });
  expect(writeMap).toHaveBeenCalledTimes(2);
  expect(clearDirty).not.toHaveBeenCalled();

  await act(async () => {
    resolveQueued(mockMapId);
  });
  expect(clearDirty).toHaveBeenCalledTimes(1);
});

it('does not overwrite a same-title comparison and stores its two labeled attachments', async () => {
  const { result } = renderHook(() => useMindMapPersistence());
  writeMap.mockResolvedValueOnce('original-id').mockResolvedValueOnce('new-id');
  const original = createMockCompareMindMap({ topic: 'Report vs Report' });
  await act(async () => {
    await result.current.saveMap(original, 'original-id', true);
    await result.current.saveMap({ ...original, id: undefined, sourceFileContent: 'first report', sourceFileType: 'pdf', sourceFile2Content: 'second report', sourceFile2Type: 'text' }, undefined, true);
  });
  expect(writeMap.mock.calls.map(call => call[2])).toEqual(['original-id', null]);
  expect(saveMapSource).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ mapId: 'new-id', rawContent: 'first report', metadata: { compareSide: 'A', hasPdf: false } }));
  expect(saveMapSource).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ mapId: 'new-id', rawContent: 'second report', metadata: { compareSide: 'B', hasPdf: false } }));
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
