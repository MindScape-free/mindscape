import { act, renderHook } from '@testing-library/react';
import { useMultiSource } from '@/hooks/use-multi-source';

jest.mock('@/app/actions', () => ({ analyzeImageContentAction: jest.fn() }));
jest.mock('@/lib/pdf-processor', () => ({}));
jest.mock('@/lib/doc-processor', () => ({}));

it('returns a ready note immediately for generation and retains it in the source tray', async () => {
  const { result } = renderHook(() => useMultiSource());
  let source;
  await act(async () => { source = await result.current.addSource('  Lab notes\nTwo observations  '); });
  expect(source).toMatchObject({ type: 'text', status: 'ready', content: 'Lab notes\nTwo observations' });
  expect(result.current.sources).toEqual([source]);
});

it('does not treat an image link or empty attachment as successfully read', async () => {
  const { result } = renderHook(() => useMultiSource());
  await act(async () => {
    await expect(result.current.addSource('https://example.org/image.png')).resolves.toBeNull();
  });
  const file = { name: 'blank.txt', type: 'text/plain', size: 0, text: async () => '   ' } as File;
  await act(async () => { await result.current.addFile(file); });
  expect(result.current.sources).toMatchObject([
    { status: 'error', error: 'Use Add file to upload the image.' },
    { status: 'error', error: expect.stringContaining('No readable content') },
  ]);
  expect(result.current.canGenerate).toBe(false);
});
