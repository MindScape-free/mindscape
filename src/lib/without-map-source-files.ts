import type { MindMapData } from '@/types/mind-map';

/** Saved source files are separate from the Canvas structure sent to viewers or AI. */
export function withoutMapSourceFiles(map: MindMapData & { content?: unknown }) {
  const {
    content: _embeddedContent,
    sourceFileContent: _source,
    sourceFile2Content: _secondSource,
    originalPdfFileContent: _pdf,
    originalPdf2FileContent: _secondPdf,
    pdfContext: _pdfContext,
    ...structure
  } = map;
  return structure;
}
