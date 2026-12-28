'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMapSources, type getSupabaseClient } from '@/lib/supabase-db';
import type { MindMapData } from '@/types/mind-map';

type SourceFields = Pick<MindMapData,
  'sourceFileContent' | 'sourceFileType' | 'originalPdfFileContent' |
  'sourceFile2Content' | 'sourceFile2Type' | 'originalPdf2FileContent'
>;

function readStoredSources(rows: Awaited<ReturnType<typeof getMapSources>>, fallback: SourceFields) {
  const sideA = rows.find(source => source.metadata?.compareSide === 'A');
  const sideB = rows.find(source => source.metadata?.compareSide === 'B');
  const primarySlot = rows.find(source => source.canvas_slot === 'primary');
  const secondarySlot = rows.find(source => source.canvas_slot === 'secondary');
  const comparing = Boolean(sideA || sideB);
  const legacy = rows.filter(source => !source.canvas_slot && !source.metadata?.compareSide);
  const primary = primarySlot ?? sideA ?? (comparing ? undefined : legacy[0]);
  const secondary = secondarySlot ?? sideB ?? (comparing ? undefined : legacy.find(source =>
    source.raw_content !== primary?.raw_content &&
    (!primarySlot || source.metadata?.originalLength == null)
  ));

  function read(source: (typeof rows)[number] | undefined, fallbackText?: string) {
    const raw: string | undefined = source?.raw_content ?? undefined;
    // Older PDFs sometimes carry only text in raw_content despite their source type.
    const isOriginal = Boolean(raw?.startsWith('data:application/pdf;') || source?.metadata?.hasPdf === true ||
      (source?.metadata?.hasPdf == null && source?.source_type === 'pdf' && raw && /^https?:\/\/\S+\.pdf(?:[?#]\S*)?$/i.test(raw)));
    return {
      text: isOriginal
        ? (typeof source?.metadata?.extractedText === 'string' && source.metadata.extractedText) || fallbackText
        : raw ?? fallbackText,
      original: isOriginal ? raw : undefined,
    };
  }
  const first = read(primary, fallback.sourceFileContent);
  const second = read(secondary, fallback.sourceFile2Content);
  return {
    sourceFileType: primary?.source_type ?? fallback.sourceFileType,
    sourceFileContent: first.text,
    originalPdfFileContent: first.original ?? fallback.originalPdfFileContent,
    sourceFile2Type: secondary?.source_type ?? fallback.sourceFile2Type,
    sourceFile2Content: second.text,
    originalPdf2FileContent: second.original ?? fallback.originalPdf2FileContent,
  } satisfies SourceFields;
}

async function recoverPdfText(original: string | undefined) {
  if (!original?.startsWith('data:application/pdf;base64,')) return undefined;
  try {
    const { parsePdfContent } = await import('@/lib/pdf-processor');
    const bytes = Uint8Array.from(atob(original.slice(original.indexOf(',') + 1)), character => character.charCodeAt(0));
    const { content } = await parsePdfContent(bytes.buffer);
    return content.trim() ? content : undefined;
  } catch {
    // Password-protected and scanned PDFs still open in the source viewer.
    return undefined;
  }
}

export function useCanvasSourceFiles(map: MindMapData | undefined, supabase: ReturnType<typeof getSupabaseClient>, userId?: string) {
  const { sourceFileType, sourceFileContent, originalPdfFileContent, sourceFile2Type, sourceFile2Content, originalPdf2FileContent } = map ?? {};
  const embedded = useMemo<SourceFields>(() => ({
    sourceFileType, sourceFileContent, originalPdfFileContent, sourceFile2Type, sourceFile2Content, originalPdf2FileContent,
  }), [sourceFileType, sourceFileContent, originalPdfFileContent, sourceFile2Type, sourceFile2Content, originalPdf2FileContent]);

  const mapId = userId && map?.userId === userId ? map.id : undefined;
  const [attempt, setAttempt] = useState(0);
  const retrySourceContext = useCallback(() => setAttempt(value => value + 1), []);
  const [loaded, setLoaded] = useState<{
    mapId: string; userId: string; embedded: SourceFields; attempt: number;
    result: { fields: SourceFields } | { error: true };
  }>();
  const currentLoad = loaded?.mapId === mapId && loaded?.userId === userId &&
    loaded?.embedded === embedded && loaded?.attempt === attempt ? loaded.result : undefined;
  const stored = currentLoad && 'fields' in currentLoad ? currentLoad.fields : undefined;
  const sourceContextError = currentLoad && 'error' in currentLoad
    ? 'Could not restore saved sources. Retry before using this map in chat.' : null;
  const fields = stored ?? embedded;

  useEffect(() => {
    if (!mapId || !userId) return;
    let current = true;
    void getMapSources(supabase, userId, mapId).then(rows => {
      if (current) setLoaded({ mapId, userId, embedded, attempt, result: { fields: readStoredSources(rows, embedded) } });
    }).catch(() => {
      if (current) setLoaded({ mapId, userId, embedded, attempt, result: { error: true } });
    });
    return () => { current = false; };
  }, [supabase, mapId, userId, embedded, attempt]);

  const primaryPdf = fields.sourceFileContent ? undefined : fields.originalPdfFileContent;
  const secondaryPdf = fields.sourceFile2Content ? undefined : fields.originalPdf2FileContent;
  const [recovered, setRecovered] = useState<{ fields: SourceFields; primary?: string; secondary?: string }>();
  const missingText = Boolean(primaryPdf || secondaryPdf);
  const currentRecovery = recovered?.fields === fields ? recovered : undefined;

  useEffect(() => {
    if (!primaryPdf && !secondaryPdf) return;
    let current = true;
    void Promise.all([recoverPdfText(primaryPdf), recoverPdfText(secondaryPdf)]).then(([primary, secondary]) => {
      if (current) setRecovered({ fields, primary, secondary });
    });
    return () => { current = false; };
  }, [fields, primaryPdf, secondaryPdf]);

  return {
    ...fields,
    sourceFileContent: fields.sourceFileContent || currentRecovery?.primary,
    sourceFile2Content: fields.sourceFile2Content || currentRecovery?.secondary,
    hasSourceFile: Boolean(fields.sourceFileContent || fields.originalPdfFileContent ||
      fields.sourceFile2Content || fields.originalPdf2FileContent),
    sourceContextError,
    retrySourceContext,
    isSourceContextLoading: !sourceContextError && (Boolean(mapId && !currentLoad) || (missingText && !currentRecovery)),
  };
}
