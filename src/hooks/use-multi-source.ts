'use client';

import { useState, useCallback } from 'react';
import { SourceItem, SourceType } from '@/types/multi-source';
import { detectInputType } from '@/lib/detect-source-type';
import { parsePdfContent } from '@/lib/pdf-processor';
import { parseDocxContent } from '@/lib/doc-processor';
import { mergeSourceContents, calculateContextUsage } from '@/lib/source-merger';
import { analyzeImageContentAction } from '@/app/actions';

export interface MultiSourceOptions {
  apiKey?: string;
  userId?: string;
}

export function useMultiSource(options?: MultiSourceOptions) {
  const apiKey = options?.apiKey;
  const userId = options?.userId;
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

  const addTextOrUrl = useCallback(async (value: string) => {
    const type = detectInputType(value);
    const id = Math.random().toString(36).substr(2, 9);
      
    const newItem: SourceItem = {
      id,
      type: type === 'youtube' ? 'youtube' : type === 'website' ? 'website' : type === 'image' ? 'image' : 'text',
      label: type === 'website' || type === 'youtube' || type === 'image' ? value : value.slice(0, 30) + (value.length > 30 ? '...' : ''),
      rawValue: value,
      content: '',
      status: 'loading'
    };

    addSourceItem(newItem);

    try {
      if (type === 'text') {
        updateSourceItem(id, { content: value, status: 'ready' });
      } else if (type === 'youtube') {
        // Extract video ID using shared utility
        const { getVideoId } = await import('@/utils/youtube/extract-id');
        const videoId = getVideoId(value);
        
        if (!videoId) throw new Error('Invalid YouTube URL');

        const res = await fetch(`/api/youtube-transcript?videoId=${videoId}`);
        if (!res.ok) throw new Error('Failed to fetch transcript');
        const data = await res.json();
        
        updateSourceItem(id, { 
          label: data.title || newItem.label, 
          content: data.transcript, 
          status: 'ready' 
        });
      } else if (type === 'website') {
        const res = await fetch('/api/scrape-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: value })
        });
        if (!res.ok) throw new Error('Failed to scrape URL');
        const data = await res.json();
        
        updateSourceItem(id, { 
          label: data.title || new URL(value).hostname, 
          content: data.content, 
          status: 'ready' 
        });
      } else if (type === 'image') {
        // For image URLs, we treat it as a website for now or show error if scrape-url doesn't handle images
        // Ideal: convert to data URI and analyze. For now, let's treat it as a note or use scrape-url
        updateSourceItem(id, { content: `Image URL: ${value}`, status: 'ready' });
      }
    } catch (err: any) {
      updateSourceItem(id, { status: 'error', error: err.message });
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

    try {
      if (type === 'pdf') {
        const buffer = await file.arrayBuffer();
        const { content } = await parsePdfContent(buffer, (progress) => {
           updateSourceItem(id, { progress: (progress.current / progress.total) * 100 });
        });
        updateSourceItem(id, { content, status: 'ready' });
      } else if (type === 'doc') {
        const buffer = await file.arrayBuffer();
        const { content } = await parseDocxContent(buffer);
        updateSourceItem(id, { content, status: 'ready' });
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
          { apiKey, userId }
        );
        
        if (result.error || !result.data) {
          throw new Error(result.error || 'Failed to analyze image');
        }

        updateSourceItem(id, { 
          content: result.data.content, 
          status: 'ready', 
          originalFile: dataUri 
        });
      } else {
        const content = await file.text();
        updateSourceItem(id, { content, status: 'ready' });
      }
    } catch (err: any) {
      updateSourceItem(id, { status: 'error', error: err.message });
    }
  }, [addSourceItem, updateSourceItem, apiKey, userId]);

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
