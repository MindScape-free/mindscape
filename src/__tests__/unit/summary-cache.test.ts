/** @jest-environment jsdom */
import { hashSummaryText, splitSummaryIntoSpeechChunks } from '@/lib/summary-voice-pack';
import {
  __resetSummaryCacheForTests,
  clearAudioCache,
  evictAudioCacheLRU,
  getAllAudioChunks,
  getAudioChunk,
  getAudioSetMeta,
  getCachedSummary,
  saveAudioChunk,
  setCachedSummary,
} from '@/lib/summary-cache';

function createFakeIndexedDB() {
  const stores = new Map<string, Map<IDBValidKey, any>>();
  const keyPaths = new Map<string, string>();
  const indexes = new Map<string, Map<string, string>>();

  function makeRequest<T>(executor: () => T): IDBRequest<T> {
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.error = err;
        req.onerror?.({ target: req });
      }
    });
    return req;
  }

  function makeObjectStore(name: string) {
    const getStore = () => {
      if (!stores.has(name)) stores.set(name, new Map());
      return stores.get(name)!;
    };
    const keyPath = keyPaths.get(name) ?? 'key';
    return {
      createIndex(indexName: string, field: string) {
        if (!indexes.has(name)) indexes.set(name, new Map());
        indexes.get(name)!.set(indexName, field);
      },
      get(key: IDBValidKey) {
        return makeRequest(() => getStore().get(key));
      },
      put(value: any) {
        return makeRequest(() => {
          const key = value[keyPath];
          getStore().set(key, value);
          return key;
        });
      },
      delete(key: IDBValidKey) {
        return makeRequest(() => {
          getStore().delete(key);
          return undefined;
        });
      },
      clear() {
        return makeRequest(() => {
          getStore().clear();
          return undefined;
        });
      },
      getAll() {
        return makeRequest(() => Array.from(getStore().values()));
      },
      index(indexName: string) {
        const field = indexes.get(name)?.get(indexName) ?? indexName;
        return {
          getAll(val: any) {
            return makeRequest(() =>
              Array.from(getStore().values()).filter((row) => row[field] === val)
            );
          },
          getAllKeys(val: any) {
            return makeRequest(() =>
              Array.from(getStore().entries())
                .filter(([, row]) => row[field] === val)
                .map(([key]) => key)
            );
          },
        };
      },
    };
  }

  const fakeDb: any = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore(name: string, opts?: { keyPath?: string }) {
      stores.set(name, new Map());
      if (opts?.keyPath) keyPaths.set(name, opts.keyPath);
      return makeObjectStore(name);
    },
    transaction() {
      const tx: any = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: (name: string) => makeObjectStore(name),
      };
      setTimeout(() => tx.oncomplete?.({ target: tx }), 0);
      return tx;
    },
  };

  return {
    open() {
      const req: any = { result: fakeDb, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => {
        req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };
}

describe('summary-voice-pack helpers', () => {
  it('splits summaries deterministically within 220 chars per chunk', () => {
    expect(splitSummaryIntoSpeechChunks('   ')).toEqual([]);
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains an important concept in detail.`).join(' ');
    const chunks = splitSummaryIntoSpeechChunks(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(chunk.length).toBeLessThanOrEqual(220);
    }
    expect(splitSummaryIntoSpeechChunks(long)).toEqual(chunks);
  });

  it('produces stable hashes that change when summary text changes', () => {
    const h1 = hashSummaryText('Solar system overview');
    const h2 = hashSummaryText('  Solar   system overview  ');
    const h3 = hashSummaryText('Solar system overview updated');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('summary-cache IndexedDB persistence', () => {
  beforeEach(() => {
    __resetSummaryCacheForTests();
    (global as any).indexedDB = createFakeIndexedDB();
  });

  afterEach(() => {
    __resetSummaryCacheForTests();
    delete (global as any).indexedDB;
  });

  it('persists summary text and returns null for missing keys', async () => {
    expect(await getCachedSummary('map-1')).toBeNull();
    await setCachedSummary('map-1', 'Concise summary text');
    expect(await getCachedSummary('map-1')).toBe('Concise summary text');
  });

  it('tracks partial and complete MP3 chunk sets in order', async () => {
    const hash = hashSummaryText('Two chunk summary');
    const b0 = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' });
    const b1 = new Blob([new Uint8Array([4, 5, 6, 7])], { type: 'audio/mpeg' });

    await saveAudioChunk('af_heart', hash, 0, 2, b0);
    const partialMeta = await getAudioSetMeta('af_heart', hash);
    expect(partialMeta?.complete).toBe(false);
    expect(partialMeta?.cachedIndices).toEqual([0]);
    expect(await getAllAudioChunks('af_heart', hash)).toBeNull();

    await saveAudioChunk('af_heart', hash, 1, 2, b1);
    const completeMeta = await getAudioSetMeta('af_heart', hash);
    expect(completeMeta?.complete).toBe(true);
    expect(completeMeta?.totalBytes).toBe(7);

    const all = await getAllAudioChunks('af_heart', hash);
    expect(all).toHaveLength(2);
    expect(all![0].size).toBe(3);
    expect(all![1].size).toBe(4);
    expect((await getAudioChunk('af_heart', hash, 0))?.size).toBe(3);
  });

  it('evicts oldest audio sets when maxSets or maxBytes is exceeded', async () => {
    const h1 = hashSummaryText('Map A');
    const h2 = hashSummaryText('Map B');
    const h3 = hashSummaryText('Map C');
    const bigBlob = new Blob([new Uint8Array(10)], { type: 'audio/mpeg' });

    await saveAudioChunk('af_heart', h1, 0, 1, bigBlob, { maxSets: 20, maxBytes: 100 });
    await new Promise((r) => setTimeout(r, 5));
    await saveAudioChunk('af_heart', h2, 0, 1, bigBlob, { maxSets: 20, maxBytes: 100 });
    await new Promise((r) => setTimeout(r, 5));
    await saveAudioChunk('af_heart', h3, 0, 1, bigBlob, { maxSets: 20, maxBytes: 100 });

    const evictedCount = await evictAudioCacheLRU({ maxSets: 2, maxBytes: 100 });
    expect(evictedCount).toBe(1);
    expect(await getAudioSetMeta('af_heart', h1)).toBeNull();
    expect(await getAudioSetMeta('af_heart', h2)).not.toBeNull();
    expect(await getAudioSetMeta('af_heart', h3)).not.toBeNull();
  });

  it('clears audio chunks without deleting cached summary text', async () => {
    await setCachedSummary('map-keep', 'Keep this summary');
    const h = hashSummaryText('Keep this summary');
    await saveAudioChunk('af_heart', h, 0, 1, new Blob([new Uint8Array([9])], { type: 'audio/mpeg' }));

    await clearAudioCache();
    expect(await getAudioSetMeta('af_heart', h)).toBeNull();
    expect(await getCachedSummary('map-keep')).toBe('Keep this summary');
  });

  it('fails softly when indexedDB is unavailable', async () => {
    __resetSummaryCacheForTests();
    delete (global as any).indexedDB;
    expect(await getCachedSummary('map-1')).toBeNull();
    await expect(setCachedSummary('map-1', 'text')).resolves.toBeUndefined();
    await expect(clearAudioCache()).resolves.toBeUndefined();
  });
});
