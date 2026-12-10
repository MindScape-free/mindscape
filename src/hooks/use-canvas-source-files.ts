'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

/**
 * Manages source file content/type state for the canvas page.
 * Tracks uploaded files (PDFs, images, text, website content, etc.)
 * and syncs them to a stable ref for closures.
 */
export function useCanvasSourceFiles() {
  const [sourceFileContent, setSourceFileContent] = useState<string | null>(null);
  const [sourceFileType, setSourceFileType] = useState<string | null>(null);
  const [originalPdfFileContent, setOriginalPdfFileContent] = useState<string | null>(null);
  const [sourceFile2Content, setSourceFile2Content] = useState<string | null>(null);
  const [sourceFile2Type, setSourceFile2Type] = useState<string | null>(null);
  const [originalPdf2FileContent, setOriginalPdf2FileContent] = useState<string | null>(null);
  const [isSourceFileModalOpen, setIsSourceFileModalOpen] = useState(false);

  const sourceRequest = useRef(0);

  // Stable ref for closures (avoids stale closure issues in callbacks)
  const sourceContextRefs = useRef({
    content: null as string | null,
    type: null as string | null,
    originalPdf: null as string | null,
  });

  // Sync refs whenever state changes
  useEffect(() => {
    sourceContextRefs.current = {
      content: sourceFileContent,
      type: sourceFileType,
      originalPdf: originalPdfFileContent,
    };
  }, [sourceFileContent, sourceFileType, originalPdfFileContent]);

  /** Bulk-update state from a mind map's source file fields */
  const syncFromMapData = useCallback((mapData: {
    sourceFileContent?: string | null;
    sourceFileType?: string | null;
    originalPdfFileContent?: string | null;
    sourceFile2Content?: string | null;
    sourceFile2Type?: string | null;
    originalPdf2FileContent?: string | null;
  }) => {
    sourceRequest.current++;
    setSourceFileContent(mapData.sourceFileContent ?? null);
    setSourceFileType(mapData.sourceFileType ?? null);
    setOriginalPdfFileContent(mapData.originalPdfFileContent ?? null);
    setSourceFile2Content(mapData.sourceFile2Content ?? null);
    setSourceFile2Type(mapData.sourceFile2Type ?? null);
    setOriginalPdf2FileContent(mapData.originalPdf2FileContent ?? null);
  }, []);

  /** Bulk-update state from session storage content */
  const syncFromSession = useCallback((sessionContent: {
    file?: string;
    text?: string;
    originalFile?: string;
    file2?: string;
    file2Type?: string;
  }, sessionType?: string) => {
    if (sessionType) setSourceFileType(sessionType);
    if (sessionContent.file) {
      setSourceFileContent(sessionContent.file);
      sourceContextRefs.current.content = sessionContent.file;
    }
    if (sessionContent.originalFile) {
      setOriginalPdfFileContent(sessionContent.originalFile);
      sourceContextRefs.current.originalPdf = sessionContent.originalFile;
    }
    if (sessionContent.file2) setSourceFile2Content(sessionContent.file2);
    if (sessionContent.file2Type) setSourceFile2Type(sessionContent.file2Type);
  }, []);

  const openSourceModal = useCallback(() => setIsSourceFileModalOpen(true), []);
  const closeSourceModal = useCallback(() => setIsSourceFileModalOpen(false), []);

  /** Fetches separated sources from map_sources, falling back to mapData content if none found */
  const loadMapSources = useCallback(async (supabase: any, userId: string, mapId: string, fallbackMapData?: any) => {
    const request = ++sourceRequest.current;
    try {
      const { getMapSources } = await import('@/lib/supabase-db');
      const sources = await getMapSources(supabase, userId, mapId);
      if (request !== sourceRequest.current) return [];
      if (sources && sources.length > 0) {
        const sideA = sources.find(source => source.metadata?.compareSide === 'A');
        const sideB = sources.find(source => source.metadata?.compareSide === 'B');
        if (sideA || sideB) {
          setSourceFileType(sideA?.source_type || null);
          setSourceFileContent(sideA && !sideA.metadata?.hasPdf ? sideA.raw_content : null);
          setOriginalPdfFileContent(sideA?.metadata?.hasPdf ? sideA.raw_content : null);
          setSourceFile2Type(sideB?.source_type || null);
          setSourceFile2Content(sideB && !sideB.metadata?.hasPdf ? sideB.raw_content : null);
          setOriginalPdf2FileContent(sideB?.metadata?.hasPdf ? sideB.raw_content : null);
          return sources;
        }
        const primary = sources[0];
        setSourceFileType(primary.source_type || 'document');
        const hasPdf = primary.source_type === 'pdf' || primary.metadata?.hasPdf;
        setOriginalPdfFileContent(hasPdf ? primary.raw_content : null);
        setSourceFileContent(hasPdf ? null : primary.raw_content);
        const secondary = sources[1];
        const secondaryPdf = secondary?.source_type === 'pdf' || secondary?.metadata?.hasPdf;
        setSourceFile2Type(secondary ? secondary.source_type || 'document' : null);
        setSourceFile2Content(secondary && !secondaryPdf ? secondary.raw_content : null);
        setOriginalPdf2FileContent(secondaryPdf ? secondary.raw_content : null);
        return sources;
      }
    } catch (e) {
      console.warn('Could not load sources from map_sources:', e);
    }
    // Fallback to embedded fields on legacy mapData
    if (request === sourceRequest.current && fallbackMapData) {
      syncFromMapData(fallbackMapData);
    }
    return [];
  }, [syncFromMapData]);

  return {
    // State
    sourceFileContent,
    sourceFileType,
    originalPdfFileContent,
    sourceFile2Content,
    sourceFile2Type,
    originalPdf2FileContent,
    isSourceFileModalOpen,
    sourceContextRefs,

    // Setters
    setSourceFileContent,
    setSourceFileType,
    setOriginalPdfFileContent,
    setSourceFile2Content,
    setSourceFile2Type,
    setOriginalPdf2FileContent,
    setIsSourceFileModalOpen,

    // Helpers
    syncFromMapData,
    syncFromSession,
    openSourceModal,
    closeSourceModal,
    loadMapSources,
  };
}
