import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getMapSources } from '@/lib/supabase-db';
import { parsePdfContent } from '@/lib/pdf-processor';
import { useCanvasSourceFiles } from '@/hooks/use-canvas-source-files';
import { SourceFileModal } from '@/components/canvas/SourceFileModal';
import { createMockMindMapData } from '../helpers/test-data';

jest.mock('@/lib/supabase-db', () => ({ getMapSources: jest.fn() }));
jest.mock('@/lib/pdf-processor', () => ({ parsePdfContent: jest.fn() }));

const database = {} as SupabaseClient;
const owner = 'owner';
const saved = createMockMindMapData({ id: 'saved', userId: owner, sourceFileType: 'pdf' });
const pdf = 'data:application/pdf;base64,JVBERi0xLjQK';
const savedPdf = { canvas_slot: 'primary', source_type: 'pdf', raw_content: pdf, metadata: { hasPdf: true } };

beforeEach(() => jest.clearAllMocks());

it('reopens a saved original PDF in the viewer from a fresh mount', async () => {
  jest.mocked(getMapSources).mockResolvedValueOnce([{ ...savedPdf, metadata: { hasPdf: true, extractedText: 'Saved page text' } }]);
  const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const makeUrl = jest.fn(() => 'blob:restored-pdf');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: makeUrl });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });

  function ReloadedCanvasSource() {
    const source = useCanvasSourceFiles(saved, database, owner);
    const [open, setOpen] = useState(false);
    return <>
      {source.hasSourceFile && <button onClick={() => setOpen(true)}>View Source File</button>}
      <SourceFileModal isOpen={open} onClose={() => setOpen(false)}
        sourceFileContent={source.sourceFileContent ?? null}
        sourceFileType={source.sourceFileType ?? null}
        originalPdfFileContent={source.originalPdfFileContent ?? null}
      />
    </>;
  }

  const view = render(<ReloadedCanvasSource />);
  try {
    fireEvent.click(await screen.findByRole('button', { name: 'View Source File' }));
    expect(await screen.findByTitle('PDF Document Viewer')).toHaveAttribute('src', 'blob:restored-pdf#toolbar=0');
    expect(makeUrl).toHaveBeenCalledWith(expect.objectContaining({ size: 9, type: 'application/pdf' }));
    expect(parsePdfContent).not.toHaveBeenCalled();
  } finally {
    view.unmount();
    if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

it('recovers text from a legacy original without hiding the source viewer during extraction', async () => {
  jest.mocked(getMapSources).mockResolvedValueOnce([savedPdf]);
  let finish!: (result: { content: string; pageCount: number }) => void;
  jest.mocked(parsePdfContent).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(() => useCanvasSourceFiles(saved, database, owner));
  await waitFor(() => expect(result.current.originalPdfFileContent).toBe(pdf));
  expect(result.current.hasSourceFile).toBe(true);
  expect(result.current.isSourceContextLoading).toBe(true);
  await waitFor(() => expect(parsePdfContent).toHaveBeenCalledTimes(1));
  await act(async () => finish({ content: 'Recovered page text', pageCount: 1 }));
  expect(result.current.sourceFileContent).toBe('Recovered page text');
  expect(result.current.isSourceContextLoading).toBe(false);
});

it('uses the assigned slot and ignores older writes to the same attachment position', async () => {
  jest.mocked(getMapSources).mockResolvedValueOnce([
    { source_type: 'pdf', raw_content: 'Old extracted text', metadata: { originalLength: 18 } },
    { canvas_slot: 'primary', source_type: 'pdf', raw_content: 'Current extracted text', metadata: { hasPdf: false } },
  ]);
  const { result } = renderHook(() => useCanvasSourceFiles(saved, database, owner));
  await waitFor(() => expect(result.current.sourceFileContent).toBe('Current extracted text'));
  expect(result.current.sourceFile2Content).toBeUndefined();
  expect(result.current.originalPdfFileContent).toBeUndefined();
});

it('discards a pending PDF lookup when the active map changes', async () => {
  let finish!: (value: Awaited<ReturnType<typeof getMapSources>>) => void;
  jest.mocked(getMapSources)
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce([]);
  const other = createMockMindMapData({ id: 'other', userId: owner, sourceFileType: 'text' });
  const { result, rerender } = renderHook(({ map }) => useCanvasSourceFiles(map, database, owner),
    { initialProps: { map: saved } });
  rerender({ map: other });
  await act(async () => finish([savedPdf]));
  expect(result.current.sourceFileType).toBe('text');
  expect(result.current.originalPdfFileContent).toBeUndefined();
  expect(result.current.hasSourceFile).toBe(false);
});
