import { hashSummaryText, type PackVoice } from './summary-voice-pack';

const DB_NAME = 'mindscape-summary-cache';
const DB_VERSION = 1;
const STORE_SUMMARIES = 'summaries';
const STORE_AUDIO_CHUNKS = 'audioChunks';
const STORE_AUDIO_SETS = 'audioSets';

export const DEFAULT_MAX_AUDIO_SETS = 20;
export const DEFAULT_MAX_AUDIO_BYTES = 50 * 1024 * 1024; // 50 MB

export interface CachedSummaryRecord {
  key: string;
  text: string;
  textHash: string;
  updatedAt: number;
  lastAccessedAt: number;
}

export interface AudioSetMeta {
  setKey: string;
  voice: PackVoice;
  textHash: string;
  totalChunks: number;
  cachedIndices: number[];
  complete: boolean;
  totalBytes: number;
  lastAccessedAt: number;
}

interface AudioChunkRecord {
  key: string;
  setKey: string;
  voice: PackVoice;
  textHash: string;
  chunkIndex: number;
  totalChunks: number;
  blob: Blob;
  byteSize: number;
  lastAccessedAt: number;
}

function makeSetKey(voice: PackVoice, textHash: string): string {
  return `${voice}:${textHash}`;
}

function makeChunkKey(voice: PackVoice, textHash: string, chunkIndex: number): string {
  return `${voice}:${textHash}:${chunkIndex}`;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openSummaryCacheDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SUMMARIES)) {
          db.createObjectStore(STORE_SUMMARIES, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_AUDIO_CHUNKS)) {
          const chunks = db.createObjectStore(STORE_AUDIO_CHUNKS, { keyPath: 'key' });
          chunks.createIndex('setKey', 'setKey', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_AUDIO_SETS)) {
          db.createObjectStore(STORE_AUDIO_SETS, { keyPath: 'setKey' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function runRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getCachedSummary(mapKey: string): Promise<string | null> {
  if (!mapKey) return null;
  const db = await openSummaryCacheDB();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_SUMMARIES, 'readwrite');
    const store = tx.objectStore(STORE_SUMMARIES);
    const record = (await runRequest(store.get(mapKey))) as CachedSummaryRecord | undefined;
    if (!record?.text) return null;
    record.lastAccessedAt = Date.now();
    store.put(record);
    await waitForTransaction(tx);
    return record.text;
  } catch {
    return null;
  }
}

export async function setCachedSummary(mapKey: string, text: string): Promise<void> {
  const trimmed = text.trim();
  if (!mapKey || !trimmed) return;
  const db = await openSummaryCacheDB();
  if (!db) return;
  try {
    const now = Date.now();
    const tx = db.transaction(STORE_SUMMARIES, 'readwrite');
    const record: CachedSummaryRecord = {
      key: mapKey,
      text: trimmed,
      textHash: hashSummaryText(trimmed),
      updatedAt: now,
      lastAccessedAt: now,
    };
    tx.objectStore(STORE_SUMMARIES).put(record);
    await waitForTransaction(tx);
  } catch {
    // Fail-soft: ignore private browsing or quota errors.
  }
}

export async function getAudioSetMeta(voice: PackVoice, textHash: string): Promise<AudioSetMeta | null> {
  const db = await openSummaryCacheDB();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_AUDIO_SETS, 'readonly');
    const record = (await runRequest(tx.objectStore(STORE_AUDIO_SETS).get(makeSetKey(voice, textHash)))) as AudioSetMeta | undefined;
    return record ?? null;
  } catch {
    return null;
  }
}

export async function getAudioChunk(voice: PackVoice, textHash: string, chunkIndex: number): Promise<Blob | null> {
  const db = await openSummaryCacheDB();
  if (!db) return null;
  try {
    const chunkKey = makeChunkKey(voice, textHash, chunkIndex);
    const setKey = makeSetKey(voice, textHash);
    const tx = db.transaction([STORE_AUDIO_CHUNKS, STORE_AUDIO_SETS], 'readwrite');
    const chunkStore = tx.objectStore(STORE_AUDIO_CHUNKS);
    const record = (await runRequest(chunkStore.get(chunkKey))) as AudioChunkRecord | undefined;
    if (!record?.blob) return null;

    const now = Date.now();
    record.lastAccessedAt = now;
    chunkStore.put(record);

    const setStore = tx.objectStore(STORE_AUDIO_SETS);
    const meta = (await runRequest(setStore.get(setKey))) as AudioSetMeta | undefined;
    if (meta) {
      meta.lastAccessedAt = now;
      setStore.put(meta);
    }

    await waitForTransaction(tx);
    return record.blob;
  } catch {
    return null;
  }
}

export async function saveAudioChunk(
  voice: PackVoice,
  textHash: string,
  chunkIndex: number,
  totalChunks: number,
  blob: Blob,
  evictOptions: { maxSets?: number; maxBytes?: number } = {}
): Promise<AudioSetMeta | null> {
  const db = await openSummaryCacheDB();
  if (!db) return null;
  try {
    const now = Date.now();
    const setKey = makeSetKey(voice, textHash);
    const chunkKey = makeChunkKey(voice, textHash, chunkIndex);
    const byteSize = blob.size;

    const tx = db.transaction([STORE_AUDIO_CHUNKS, STORE_AUDIO_SETS], 'readwrite');
    const chunkStore = tx.objectStore(STORE_AUDIO_CHUNKS);
    const setStore = tx.objectStore(STORE_AUDIO_SETS);

    const existingChunk = (await runRequest(chunkStore.get(chunkKey))) as AudioChunkRecord | undefined;
    const prevChunkBytes = existingChunk?.byteSize ?? 0;

    const chunkRecord: AudioChunkRecord = {
      key: chunkKey,
      setKey,
      voice,
      textHash,
      chunkIndex,
      totalChunks,
      blob,
      byteSize,
      lastAccessedAt: now,
    };
    chunkStore.put(chunkRecord);

    const existingMeta = (await runRequest(setStore.get(setKey))) as AudioSetMeta | undefined;
    const indices = new Set<number>(existingMeta && existingMeta.totalChunks === totalChunks ? existingMeta.cachedIndices : []);
    indices.add(chunkIndex);
    const cachedIndices = Array.from(indices).sort((a, b) => a - b);
    const totalBytes = existingMeta && existingMeta.totalChunks === totalChunks
      ? Math.max(0, existingMeta.totalBytes - prevChunkBytes + byteSize)
      : byteSize;

    const meta: AudioSetMeta = {
      setKey,
      voice,
      textHash,
      totalChunks,
      cachedIndices,
      complete: cachedIndices.length >= totalChunks,
      totalBytes,
      lastAccessedAt: now,
    };
    setStore.put(meta);
    await waitForTransaction(tx);

    await evictAudioCacheLRU(evictOptions);
    return meta;
  } catch {
    return null;
  }
}

export async function getAllAudioChunks(voice: PackVoice, textHash: string): Promise<Blob[] | null> {
  const db = await openSummaryCacheDB();
  if (!db) return null;
  try {
    const meta = await getAudioSetMeta(voice, textHash);
    if (!meta || !meta.complete) return null;
    const tx = db.transaction(STORE_AUDIO_CHUNKS, 'readonly');
    const index = tx.objectStore(STORE_AUDIO_CHUNKS).index('setKey');
    const rows = (await runRequest(index.getAll(meta.setKey))) as AudioChunkRecord[];
    if (rows.length < meta.totalChunks) return null;
    rows.sort((a, b) => a.chunkIndex - b.chunkIndex);
    return rows.map((row) => row.blob);
  } catch {
    return null;
  }
}

export async function evictAudioCacheLRU({
  maxSets = DEFAULT_MAX_AUDIO_SETS,
  maxBytes = DEFAULT_MAX_AUDIO_BYTES,
}: {
  maxSets?: number;
  maxBytes?: number;
} = {}): Promise<number> {
  const db = await openSummaryCacheDB();
  if (!db) return 0;
  try {
    const tx = db.transaction([STORE_AUDIO_CHUNKS, STORE_AUDIO_SETS], 'readwrite');
    const setStore = tx.objectStore(STORE_AUDIO_SETS);
    const chunkStore = tx.objectStore(STORE_AUDIO_CHUNKS);
    const index = chunkStore.index('setKey');

    const sets = (await runRequest(setStore.getAll())) as AudioSetMeta[];
    sets.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt); // oldest first

    let totalBytes = sets.reduce((sum, s) => sum + (s.totalBytes || 0), 0);
    let remainingSets = sets.length;
    let evicted = 0;

    for (const meta of sets) {
      if (remainingSets <= maxSets && totalBytes <= maxBytes) break;
      const keys = (await runRequest(index.getAllKeys(meta.setKey))) as IDBValidKey[];
      for (const k of keys) {
        chunkStore.delete(k);
      }
      setStore.delete(meta.setKey);
      totalBytes -= meta.totalBytes || 0;
      remainingSets -= 1;
      evicted += 1;
    }

    await waitForTransaction(tx);
    return evicted;
  } catch {
    return 0;
  }
}

export async function clearAudioCache(): Promise<void> {
  const db = await openSummaryCacheDB();
  if (!db) return;
  try {
    const tx = db.transaction([STORE_AUDIO_CHUNKS, STORE_AUDIO_SETS], 'readwrite');
    tx.objectStore(STORE_AUDIO_CHUNKS).clear();
    tx.objectStore(STORE_AUDIO_SETS).clear();
    await waitForTransaction(tx);
  } catch {
    // Fail-soft.
  }
}

/** Testing helper: resets cached DB promise so tests can re-open cleanly. */
export function __resetSummaryCacheForTests(): void {
  dbPromise = null;
}
