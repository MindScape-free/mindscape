import type { CanvasSourceWrite } from './supabase-db';
import type { MindMapData } from '@/types/mind-map';

export function canvasSourceWrites(map: MindMapData, topic: string): CanvasSourceWrite[] {
  const comparing = map.mode === 'compare';
  const primary = map.originalPdfFileContent || map.sourceFileContent;
  const secondary = map.originalPdf2FileContent || map.sourceFile2Content;
  const sources: CanvasSourceWrite[] = [];
  if (primary) sources.push({
    canvas_slot: 'primary',
    source_type: map.sourceFileType || 'document',
    ...(comparing ? {} : { source_title: topic, source_url: map.sourceUrl }),
    raw_content: primary,
    metadata: {
      ...(comparing ? { compareSide: 'A' } : { originalLength: primary.length }),
      hasPdf: Boolean(map.originalPdfFileContent),
      ...(map.originalPdfFileContent && map.sourceFileContent ? { extractedText: map.sourceFileContent } : {}),
    },
  });
  if (secondary) sources.push({
    canvas_slot: 'secondary',
    source_type: map.sourceFile2Type || 'document',
    raw_content: secondary,
    metadata: {
      ...(comparing ? { compareSide: 'B' } : { originalLength: secondary.length }),
      hasPdf: Boolean(map.originalPdf2FileContent),
      ...(map.originalPdf2FileContent && map.sourceFile2Content ? { extractedText: map.sourceFile2Content } : {}),
    },
  });
  return sources;
}
