'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PackVoice } from '@/lib/summary-voice-pack';
import {
  checkSummaryAudioCache,
  clearSummaryAudioCache,
  generateSummaryAudio,
  getVoicePackState,
  preloadVoicePack,
  subscribeVoicePackState,
  type AudioCacheState,
} from '@/lib/summary-voice-pack-manager';

export type { AudioCacheState };

export function useSummaryVoicePack(isOpen: boolean) {
  const [state, setState] = useState(() => getVoicePackState());
  const [cacheState, setCacheState] = useState<AudioCacheState>('none');

  useEffect(() => subscribeVoicePackState(setState), []);

  useEffect(() => {
    // Respect the OS/browser data-saving preference even though auto-download is on.
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!isOpen || state.status !== 'idle' || connection?.saveData) return;
    const timer = setTimeout(preloadVoicePack, 250);
    return () => clearTimeout(timer);
  }, [isOpen, state.status]);

  const checkCache = useCallback(async (fullText: string, voice: PackVoice) => {
    const nextState = await checkSummaryAudioCache(fullText, voice);
    setCacheState(nextState);
    return nextState;
  }, []);

  const generate = useCallback(async (text: string, voice: PackVoice): Promise<Blob> => {
    const blob = await generateSummaryAudio(text, voice);
    setCacheState('ready');
    return blob;
  }, []);

  const prefetchFirstChunk = useCallback(async (fullText: string, voice: PackVoice) => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData || !fullText.trim()) return;
    const current = await checkCache(fullText, voice);
    if (current === 'ready') return;
    void generate(fullText, voice).catch(() => {
      // Silent background prefetch failure should never disturb the user.
    });
  }, [checkCache, generate]);

  const clearCache = useCallback(async () => {
    await clearSummaryAudioCache();
    setCacheState('none');
  }, []);

  return {
    status: state.status,
    progress: state.progress,
    cacheState,
    preload: preloadVoicePack,
    generate,
    checkCache,
    prefetchFirstChunk,
    clearCache,
  };
}
