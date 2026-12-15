'use client';

import { useState, useCallback } from 'react';
import { SourceItem, SourceType } from '@/types/multi-source';
import { getVideoLink, VIDEO_UNREADABLE } from '@/lib/video-link';
import { detectInputType } from '@/lib/detect-source-type';
import { mergeSourceContents, calculateContextUsage } from '@/lib/source-merger';
import { analyzeImageContentAction } from '@/app/actions';
import type { AIActionOptions } from '@/app/actions/core-actions';

export type MultiSourceOptions = Pick<AIActionOptions, "apiKey" | "userId" | "provider" | "baseUrl" | "model">;

export function useMultiSource(options?: MultiSourceOptions) {
  const apiKey = options?.apiKey;
  const userId = options?.userId;
  const provider = options?.provider;
  const baseUrl = options?.baseUrl;
  const model = options?.model;
  const [sources, setSources] = useState<SourceItem[]>([]);

  const addSourceItem = useCallback((item: SourceItem) => {
    setSources(prev => [...prev, item]);
  }, []);

  const updateSourceItem = useCallback((id: string, updates: Partial<SourceItem>) => {
    setSources(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  }, []);

  const removeSource = useCallback((id: string) => {
    setSources(prev => prev.filter(s => s.id !== id));
  }, []);

  const addTextOrUrl = useCallback(async (rawValue: string): Promise<SourceItem | null> => {
    const value = rawValue.trim();
    if (!value) return null;
    const type = detectInputType(value);
    const video = getVideoLink(value);
    const id = Math.random().toString(36).substr(2, 9);
      
    const newItem: SourceItem = {
      id,
      type: type === 'youtube' ? 'youtube' : type === 'website' ? 'website' : type === 'image' ? 'image' : 'text',
      label: video ? (video.kind === 'instagram' ? 'Instagram Reel' : 'Video link') : type === 'website' || type === 'youtube' || type === 'image' ? value : value.slice(0, 30) + (value.length > 30 ? '...' : ''),
      rawValue: value,
      content: '',
      status: 'loading'
    };

    addSourceItem(newItem);

    const markReady = (content: string, label = newItem.label) => {
      if (!content?.trim()) throw new Error('No readable content. Paste an excerpt or try a different source.');
      const item: SourceItem = { ...newItem, label, content, status: 'ready' };
      updateSourceItem(id, item);
      return item;
    };

    try {
      if (type === 'text') return markReady(value);
      if (type === 'image') throw new Error('Use Add file to upload the image.');
      const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
      if (type === 'youtube') {
        const { getVideoId } = await import('@/utils/youtube/extract-id');
        const videoId = getVideoId(url.href);
        if (!videoId) throw new Error('Invalid YouTube URL.');
        const res = await fetch('/api/youtube-transcript?videoId=' + encodeURIComponent(videoId));
        if (!res.ok) throw new Error('No usable transcript. Try pasting the transcript or a note.');
        const data = await res.json();
        return markReady(data.transcript, data.title || newItem.label);
      }
      const res = await fetch('/api/scrape-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: video?.url ?? url.href }),
      });
      if (!res.ok) throw new Error(video && res.status === 422 ? VIDEO_UNREADABLE : 'Could not read this page. Try pasting the relevant text.');
      const data = await res.json();
      return markReady(data.content, data.title || url.hostname);
    } catch (error) {
      updateSourceItem(id, { status: 'error', error: error instanceof Error ? error.message : 'Could not read this source.' });
      return null;
    }
  }, [addSourceItem, updateSourceItem]);

  const addFile = useCallback(async (file: File) => {
    const id = Math.random().toString(36).substr(2, 9);
    const isDoc = file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || file.name.endsWith('.docx');
    const type: SourceType = file.type === 'application/pdf' ? 'pdf' : 
                          file.type.startsWith('image/') ? 'image' : 
                          isDoc ? 'doc' : 'text';

    const newItem: SourceItem = {
      id,
      type,
      label: file.name,
      rawValue: file.name,
      content: '',
      status: 'loading'
    };

    addSourceItem(newItem);

    const setReady = (content: string | undefined, originalFile?: string) => {
      if (typeof content !== 'string' || !content.trim()) throw new Error('No readable content. Try a text-based file, image, or paste an excerpt.');
      updateSourceItem(id, { content, status: 'ready', originalFile });
    };

    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('File is too large. Use a file under 20 MB.');
      if (type === 'text' && file.type && !file.type.startsWith('text/') && !/\.(txt|md|csv)$/i.test(file.name)) {
        throw new Error('Choose a PDF, DOCX, image, or text file.');
      }
      if (type === 'pdf') {
        const [buffer, { parsePdfContent }] = await Promise.all([file.arrayBuffer(), import('@/lib/pdf-processor')]);
        const { content } = await parsePdfContent(buffer, (progress) => {
           updateSourceItem(id, { progress: (progress.current / progress.total) * 100 });
        });
        setReady(content);
      } else if (type === 'doc') {
        const [buffer, { parseDocxContent }] = await Promise.all([file.arrayBuffer(), import('@/lib/doc-processor')]);
        const { content } = await parseDocxContent(buffer);
        setReady(content);
      } else if (type === 'image') {
        // P0 SECURITY: image analysis hits a server action that requires an
        // authenticated session. Guard client-side so anonymous visitors get
        // a clear message instead of an opaque server error.
        if (!userId) {
          updateSourceItem(id, { status: 'error', error: 'Please sign in to analyze images.' });
          return;
        }

        const reader = new FileReader();
        const rawDataUri = await new Promise<string>((resolve, reject) => {
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              resolve(reader.result);
            } else {
              reject(new Error('Failed to read image file'));
            }
          };
          reader.onerror = () => reject(reader.error || new Error('Failed to read image file'));
          reader.readAsDataURL(file);
        });

        // Resize image to 1024px / 0.65 quality to minimize payload size and drastically speed up Vision AI processing
        let dataUri = rawDataUri;
        try {
          const { resizeImage } = await import('@/lib/image-processor');
          dataUri = await resizeImage(rawDataUri, 1024, 0.65);
        } catch (resizeErr) {
          console.warn('Image resize failed in useMultiSource, falling back to original:', resizeErr);
        }
        
        // Analyze image content using AI flow
        const result = await analyzeImageContentAction(
          { imageDataUri: dataUri },
          { apiKey, userId, provider, baseUrl, model }
        );
        
        if (result.error || !result.data) {
          throw new Error(result.error || 'Failed to analyze image');
        }

        setReady(result.data.content, dataUri);
      } else {
        const content = await file.text();
        setReady(content);
      }
    } catch (err: any) {
      updateSourceItem(id, { status: 'error', error: err.message });
    }
  }, [addSourceItem, updateSourceItem, apiKey, userId, provider, baseUrl, model]);

  const clearSources = useCallback(() => {
    setSources([]);
  }, []);

  const buildPayload = useCallback(() => {
    return mergeSourceContents(sources);
  }, [sources]);

  return {
    sources,
    addSource: addTextOrUrl,
    addFile,
    removeSource,
    clearSources,
    buildPayload,
    isProcessing: sources.some(s => s.status === 'loading'),
    canGenerate: sources.filter(s => s.status === 'ready').length >= 1,
    contextUsage: calculateContextUsage(sources)
  };
}
