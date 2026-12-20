'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  hashSummaryText,
  splitSummaryIntoSpeechChunks,
  type PackVoice,
  type VoicePackMessage,
  type VoicePackRequest,
} from '@/lib/summary-voice-pack';
import {
  clearAudioCache,
  getAudioChunk,
  getAudioSetMeta,
  saveAudioChunk,
} from '@/lib/summary-cache';

type PackStatus = 'idle' | 'loading' | 'ready' | 'error';
export type AudioCacheState = 'none' | 'partial' | 'ready';

type PendingJob = {
  id: number;
  key: string;
  text: string;
  voice: PackVoice;
  promise: Promise<Blob>;
  resolve: (blob: Blob) => void;
  reject: (error: Error) => void;
};

export function useSummaryVoicePack(isOpen: boolean) {
  const worker = useRef<Worker | null>(null);
  const activeJob = useRef<PendingJob | null>(null);
  const queue = useRef<PendingJob[]>([]);
  const jobsByKey = useRef(new Map<string, Promise<Blob>>());
  const memoryCache = useRef(new Map<string, Blob>());
  const sequence = useRef(0);
  const [status, setStatus] = useState<PackStatus>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const [cacheState, setCacheState] = useState<AudioCacheState>('none');

  const pumpQueue = useCallback(() => {
    while (!activeJob.current && worker.current && queue.current.length > 0) {
      const next = queue.current.shift()!;
      activeJob.current = next;
      try {
        worker.current.postMessage({
          type: 'generate',
          id: next.id,
          text: next.text,
          voice: next.voice,
        } satisfies VoicePackRequest);
      } catch (error) {
        activeJob.current = null;
        jobsByKey.current.delete(next.key);
        next.reject(error instanceof Error ? error : new Error('Could not start local speech.'));
      }
    }
  }, []);

  const preload = useCallback(() => {
    if (worker.current) return;
    const fail = () => {
      worker.current?.terminate();
      worker.current = null;
      const err = new Error('Free Voice Pack could not start.');
      activeJob.current?.reject(err);
      activeJob.current = null;
      for (const job of queue.current) {
        jobsByKey.current.delete(job.key);
        job.reject(err);
      }
      queue.current = [];
      jobsByKey.current.clear();
      setStatus('error');
    };
    setProgress(null);
    setStatus('loading');
    try {
      const instance = new Worker(new URL('../lib/summary-voice-pack.worker.ts', import.meta.url), { type: 'module' });
      worker.current = instance;
      instance.onerror = (event) => {
        if (process.env.NODE_ENV === 'development') console.warn('Free Voice Pack worker failed:', event.message);
        fail();
      };
      instance.onmessageerror = fail;
      instance.onmessage = ({ data }: MessageEvent<VoicePackMessage>) => {
        if (worker.current !== instance) return;
        if (data.type === 'ready') {
          setStatus('ready');
          pumpQueue();
        } else if (data.type === 'progress') {
          setProgress(data.percent);
        } else if (data.type === 'error' && data.id === undefined) {
          if (data.details) console.warn('Free Voice Pack failed:', data.details);
          fail();
        } else if ('id' in data && activeJob.current && activeJob.current.id === data.id) {
          const job = activeJob.current;
          activeJob.current = null;
          jobsByKey.current.delete(job.key);
          if (data.type === 'audio') {
            memoryCache.current.set(job.key, data.blob);
            job.resolve(data.blob);
          } else {
            job.reject(new Error('Could not create free speech for this summary.'));
          }
          pumpQueue();
        }
      };
      instance.postMessage({ type: 'preload' } satisfies VoicePackRequest);
    } catch {
      fail();
    }
  }, [pumpQueue]);

  useEffect(() => {
    // Respect the OS/browser data-saving preference even though auto-download is on.
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!isOpen || status !== 'idle' || connection?.saveData) return;
    const timer = setTimeout(preload, 250);
    return () => clearTimeout(timer);
  }, [isOpen, status, preload]);

  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
    const err = new Error('Voice pack closed.');
    activeJob.current?.reject(err);
    activeJob.current = null;
    for (const job of queue.current) {
      job.reject(err);
    }
    queue.current = [];
    jobsByKey.current.clear();
  }, []);

  const enqueueSynthesis = useCallback((key: string, text: string, voice: PackVoice): Promise<Blob> => {
    const inMemory = memoryCache.current.get(key);
    if (inMemory) return Promise.resolve(inMemory);
    const inFlight = jobsByKey.current.get(key);
    if (inFlight) return inFlight;
    if (!worker.current) return Promise.reject(new Error('Free Voice Pack is not ready.'));

    const id = ++sequence.current;
    let resolve!: PendingJob['resolve'];
    let reject!: PendingJob['reject'];
    const promise = new Promise<Blob>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const job: PendingJob = { id, key, text, voice, promise, resolve, reject };
    jobsByKey.current.set(key, promise);
    queue.current.push(job);
    pumpQueue();
    return promise;
  }, [pumpQueue]);

  const generate = useCallback((text: string, voice: PackVoice) => {
    const key = `full:${voice}:${hashSummaryText(text)}`;
    return enqueueSynthesis(key, text, voice);
  }, [enqueueSynthesis]);

  const checkCache = useCallback(async (fullText: string, voice: PackVoice) => {
    const chunks = splitSummaryIntoSpeechChunks(fullText);
    if (chunks.length === 0) {
      setCacheState('none');
      return 'none' as const;
    }
    const textHash = hashSummaryText(fullText);
    const meta = await getAudioSetMeta(voice, textHash);
    const nextState: AudioCacheState = !meta || meta.totalChunks !== chunks.length || meta.cachedIndices.length === 0
      ? 'none'
      : meta.complete
        ? 'ready'
        : 'partial';
    setCacheState(nextState);
    return nextState;
  }, []);

  const generateChunk = useCallback(async (
    fullText: string,
    voice: PackVoice,
    chunkIndex: number,
    chunkText: string,
    totalChunks: number
  ): Promise<Blob> => {
    const textHash = hashSummaryText(fullText);
    const key = `chunk:${voice}:${textHash}:${chunkIndex}`;
    const inMemory = memoryCache.current.get(key);
    if (inMemory) return inMemory;

    const fromDisk = await getAudioChunk(voice, textHash, chunkIndex);
    if (fromDisk) {
      memoryCache.current.set(key, fromDisk);
      return fromDisk;
    }

    const blob = await enqueueSynthesis(key, chunkText, voice);
    void saveAudioChunk(voice, textHash, chunkIndex, totalChunks, blob).then((meta) => {
      if (!meta) return;
      setCacheState(meta.complete ? 'ready' : 'partial');
    });
    return blob;
  }, [enqueueSynthesis]);

  const prefetchFirstChunk = useCallback(async (fullText: string, voice: PackVoice) => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData || !worker.current) return;
    const chunks = splitSummaryIntoSpeechChunks(fullText);
    if (chunks.length === 0) return;
    const textHash = hashSummaryText(fullText);
    const existing = await getAudioChunk(voice, textHash, 0);
    if (existing) {
      memoryCache.current.set(`chunk:${voice}:${textHash}:0`, existing);
      void checkCache(fullText, voice);
      return;
    }
    void generateChunk(fullText, voice, 0, chunks[0], chunks.length).catch(() => {
      // Silent background prefetch failure should never disturb the user.
    });
  }, [checkCache, generateChunk]);

  const clearCache = useCallback(async () => {
    memoryCache.current.clear();
    await clearAudioCache();
    setCacheState('none');
  }, []);

  return {
    status,
    progress,
    cacheState,
    preload,
    generate,
    checkCache,
    generateChunk,
    prefetchFirstChunk,
    clearCache,
  };
}
