'use client';

import {
  hashSummaryText,
  PACK_VOICES,
  type PackVoice,
  type VoicePackMessage,
  type VoicePackRequest,
} from './summary-voice-pack';
import {
  clearAudioCache,
  getAudioChunk,
  getAudioSetMeta,
  saveAudioChunk,
} from './summary-cache';

export type PackStatus = 'idle' | 'loading' | 'ready' | 'error';
export type AudioCacheState = 'none' | 'partial' | 'ready';

export const VOICE_PACK_ENABLED_KEY = 'mindscape.voicePack.enabled';
export const VOICE_PACK_VOICE_KEY = 'mindscape.voicePack.voice';

type PendingJob = {
  id: number;
  key: string;
  text: string;
  voice: PackVoice;
  promise: Promise<Blob>;
  resolve: (blob: Blob) => void;
  reject: (error: Error) => void;
};

type StateListener = (state: { status: PackStatus; progress: number | null }) => void;

const VALID_VOICES = new Set<string>(PACK_VOICES.map((v) => v.value));

export function isVoicePackEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(VOICE_PACK_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markVoicePackEnabled(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOICE_PACK_ENABLED_KEY, '1');
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function getPreferredPackVoice(): PackVoice {
  if (typeof window === 'undefined') return 'af_heart';
  try {
    const stored = window.localStorage.getItem(VOICE_PACK_VOICE_KEY);
    if (stored && VALID_VOICES.has(stored)) return stored as PackVoice;
  } catch {
    // Ignore storage errors.
  }
  return 'af_heart';
}

export function setPreferredPackVoice(voice: PackVoice): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VOICE_PACK_VOICE_KEY, voice);
  } catch {
    // Ignore storage errors.
  }
}

function isDataSaverEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

// ── Persistent singleton worker & queue ─────────────────────────────────
let workerInstance: Worker | null = null;
let status: PackStatus = 'idle';
let progress: number | null = null;
let activeJob: PendingJob | null = null;
let jobQueue: PendingJob[] = [];
const jobsByKey = new Map<string, Promise<Blob>>();
const memoryCache = new Map<string, Blob>();
const listeners = new Set<StateListener>();
let sequence = 0;

function emit() {
  const snapshot = { status, progress };
  listeners.forEach((listener) => listener(snapshot));
}

function pumpQueue() {
  while (!activeJob && workerInstance && jobQueue.length > 0) {
    const next = jobQueue.shift()!;
    activeJob = next;
    try {
      workerInstance.postMessage({
        type: 'generate',
        id: next.id,
        text: next.text,
        voice: next.voice,
      } satisfies VoicePackRequest);
    } catch (error) {
      activeJob = null;
      jobsByKey.delete(next.key);
      next.reject(error instanceof Error ? error : new Error('Could not start local speech.'));
    }
  }
}

function failWorker() {
  workerInstance?.terminate();
  workerInstance = null;
  const err = new Error('Free Voice Pack could not start.');
  activeJob?.reject(err);
  activeJob = null;
  for (const job of jobQueue) {
    jobsByKey.delete(job.key);
    job.reject(err);
  }
  jobQueue = [];
  jobsByKey.clear();
  status = 'error';
  emit();
}

export function getVoicePackState(): { status: PackStatus; progress: number | null } {
  return { status, progress };
}

export function subscribeVoicePackState(listener: StateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function preloadVoicePack(): void {
  if (typeof window === 'undefined' || workerInstance) return;
  progress = null;
  status = 'loading';
  emit();
  try {
    const instance = new Worker(new URL('./summary-voice-pack.worker.ts', import.meta.url), { type: 'module' });
    workerInstance = instance;
    instance.onerror = (event) => {
      if (process.env.NODE_ENV === 'development') console.warn('Free Voice Pack worker failed:', event.message);
      failWorker();
    };
    instance.onmessageerror = failWorker;
    instance.onmessage = ({ data }: MessageEvent<VoicePackMessage>) => {
      if (workerInstance !== instance) return;
      if (data.type === 'ready') {
        status = 'ready';
        markVoicePackEnabled();
        emit();
        pumpQueue();
      } else if (data.type === 'progress') {
        progress = data.percent;
        emit();
      } else if (data.type === 'error' && data.id === undefined) {
        if (data.details) console.warn('Free Voice Pack failed:', data.details);
        failWorker();
      } else if ('id' in data && activeJob && activeJob.id === data.id) {
        const job = activeJob;
        activeJob = null;
        jobsByKey.delete(job.key);
        if (data.type === 'audio') {
          memoryCache.set(job.key, data.blob);
          job.resolve(data.blob);
        } else {
          job.reject(new Error('Could not create free speech for this summary.'));
        }
        pumpQueue();
      }
    };
    instance.postMessage({ type: 'preload' } satisfies VoicePackRequest);
  } catch {
    failWorker();
  }
}

function enqueueSynthesis(key: string, text: string, voice: PackVoice): Promise<Blob> {
  const inMemory = memoryCache.get(key);
  if (inMemory) return Promise.resolve(inMemory);
  const inFlight = jobsByKey.get(key);
  if (inFlight) return inFlight;
  if (!workerInstance) return Promise.reject(new Error('Free Voice Pack is not ready.'));

  const id = ++sequence;
  let resolve!: PendingJob['resolve'];
  let reject!: PendingJob['reject'];
  const promise = new Promise<Blob>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const job: PendingJob = { id, key, text, voice, promise, resolve, reject };
  jobsByKey.set(key, promise);
  jobQueue.push(job);
  pumpQueue();
  return promise;
}

export async function checkSummaryAudioCache(fullText: string, voice: PackVoice): Promise<AudioCacheState> {
  if (!fullText.trim()) return 'none';
  const textHash = hashSummaryText(fullText);
  const meta = await getAudioSetMeta(voice, textHash);
  return meta && meta.totalChunks === 1 && meta.complete ? 'ready' : 'none';
}

export async function generateSummaryAudio(text: string, voice: PackVoice): Promise<Blob> {
  const textHash = hashSummaryText(text);
  const key = `full:${voice}:${textHash}`;
  const inMemory = memoryCache.get(key);
  if (inMemory) return inMemory;

  const fromDisk = await getAudioChunk(voice, textHash, 0);
  if (fromDisk) {
    const meta = await getAudioSetMeta(voice, textHash);
    if (meta && meta.totalChunks === 1 && meta.complete) {
      memoryCache.set(key, fromDisk);
      return fromDisk;
    }
  }

  const blob = await enqueueSynthesis(key, text, voice);
  await saveAudioChunk(voice, textHash, 0, 1, blob);
  return blob;
}

export async function clearSummaryAudioCache(): Promise<void> {
  memoryCache.clear();
  await clearAudioCache();
}

function scheduleIdle(task: () => void) {
  if (typeof window === 'undefined') return;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(task, { timeout: 2500 });
  } else {
    window.setTimeout(task, 1500);
  }
}

/**
 * Silently pre-renders and caches the continuous MP3 in the background right after
 * a summary finishes generating — only if Data Saver is off AND the user has
 * already enabled/used the Free Voice Pack once on this device.
 */
export async function autoCacheSummary(text: string, voice?: PackVoice): Promise<boolean> {
  const cleanText = text.trim();
  if (typeof window === 'undefined' || !cleanText) return false;
  if (isDataSaverEnabled() || !isVoicePackEnabled()) return false;

  const targetVoice = voice ?? getPreferredPackVoice();
  const state = await checkSummaryAudioCache(cleanText, targetVoice);
  if (state === 'ready') return false;

  scheduleIdle(() => {
    if (!workerInstance) preloadVoicePack();
    void generateSummaryAudio(cleanText, targetVoice).catch(() => {
      // Silent background caching failure should never interrupt Canvas.
    });
  });
  return true;
}

/** Testing helper to reset singleton state between unit tests. */
export function __resetVoicePackManagerForTests(): void {
  workerInstance?.terminate();
  workerInstance = null;
  status = 'idle';
  progress = null;
  activeJob = null;
  jobQueue = [];
  jobsByKey.clear();
  memoryCache.clear();
  listeners.clear();
  sequence = 0;
}
