import { act, renderHook } from '@testing-library/react';
import { getMapSources } from '@/lib/supabase-db';
import { useCanvasSourceFiles } from '@/hooks/use-canvas-source-files';

jest.mock('@/lib/supabase-db', () => ({ getMapSources: jest.fn() }));

it('does not display the previous map source while viewing a map without one', () => {
  const { result } = renderHook(() => useCanvasSourceFiles());
  act(() => result.current.syncFromMapData({ sourceFileType: 'pdf', originalPdfFileContent: 'pdf', sourceFile2Content: 'previous source' }));
  act(() => result.current.syncFromMapData({ sourceFileType: 'text' }));
  expect(result.current.sourceFileType).toBe('text');
  expect(result.current.originalPdfFileContent).toBeNull();
  expect(result.current.sourceFile2Content).toBeNull();
});

it('discards a late result after the active map changes', async () => {
  let finish: (value: any[]) => void = () => {};
  jest.mocked(getMapSources).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(() => useCanvasSourceFiles());
  let pending: Promise<unknown>;
  await act(async () => { pending = result.current.loadMapSources({}, 'owner', 'previous-map'); });
  act(() => result.current.syncFromMapData({ sourceFileType: 'text' }));
  await act(async () => {
    finish([{ source_type: 'pdf', raw_content: 'old PDF' }]);
    await pending;
  });
  expect(result.current.sourceFileType).toBe('text');
  expect(result.current.originalPdfFileContent).toBeNull();
});
