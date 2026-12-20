/** @jest-environment jsdom */
import {
  __resetVoicePackManagerForTests,
  autoCacheSummary,
  checkSummaryAudioCache,
  getPreferredPackVoice,
  isVoicePackEnabled,
  markVoicePackEnabled,
  setPreferredPackVoice,
  VOICE_PACK_ENABLED_KEY,
  VOICE_PACK_VOICE_KEY,
} from '@/lib/summary-voice-pack-manager';
import { __resetSummaryCacheForTests, saveAudioChunk } from '@/lib/summary-cache';
import { hashSummaryText } from '@/lib/summary-voice-pack';

describe('summary-voice-pack-manager preferences and gating', () => {
  beforeEach(() => {
    __resetVoicePackManagerForTests();
    __resetSummaryCacheForTests();
    window.localStorage.clear();
  });

  afterEach(() => {
    __resetVoicePackManagerForTests();
    __resetSummaryCacheForTests();
    delete (global as any).indexedDB;
    delete (navigator as any).connection;
  });

  it('defaults to disabled and af_heart voice, and persists updates', () => {
    expect(isVoicePackEnabled()).toBe(false);
    expect(getPreferredPackVoice()).toBe('af_heart');

    markVoicePackEnabled();
    setPreferredPackVoice('am_michael');

    expect(window.localStorage.getItem(VOICE_PACK_ENABLED_KEY)).toBe('1');
    expect(window.localStorage.getItem(VOICE_PACK_VOICE_KEY)).toBe('am_michael');
    expect(isVoicePackEnabled()).toBe(true);
    expect(getPreferredPackVoice()).toBe('am_michael');
  });

  it('skips auto-caching when Free Voice Pack has not been enabled yet', async () => {
    const started = await autoCacheSummary('Solar system overview');
    expect(started).toBe(false);
  });

  it('skips auto-caching when Data Saver is enabled', async () => {
    markVoicePackEnabled();
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    });
    const started = await autoCacheSummary('Solar system overview');
    expect(started).toBe(false);
  });

  it('skips auto-caching when the complete MP3 is already cached in IndexedDB', async () => {
    markVoicePackEnabled();
    const stores = new Map<string, Map<IDBValidKey, any>>();
    const keyPaths = new Map<string, string>();
    const makeReq = <T,>(fn: () => T) => {
      const req: any = { result: undefined, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = fn();
        req.onsuccess?.({ target: req });
      });
      return req;
    };
    const makeStore = (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      const kp = keyPaths.get(name) ?? 'key';
      return {
        createIndex: () => {},
        get: (k: IDBValidKey) => makeReq(() => store.get(k)),
        put: (v: any) => makeReq(() => { store.set(v[kp], v); return v[kp]; }),
        delete: (k: IDBValidKey) => makeReq(() => { store.delete(k); }),
        getAll: () => makeReq(() => Array.from(store.values())),
        index: () => ({ getAllKeys: () => makeReq(() => []) }),
      };
    };
    const fakeDb: any = {
      objectStoreNames: { contains: (n: string) => stores.has(n) },
      createObjectStore: (n: string, o?: { keyPath?: string }) => {
        stores.set(n, new Map());
        if (o?.keyPath) keyPaths.set(n, o.keyPath);
        return makeStore(n);
      },
      transaction: () => {
        const tx: any = { oncomplete: null, onerror: null, onabort: null, objectStore: makeStore };
        setTimeout(() => tx.oncomplete?.({ target: tx }), 0);
        return tx;
      },
    };
    (global as any).indexedDB = {
      open: () => {
        const req: any = { result: fakeDb, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => {
          req.onupgradeneeded?.({ target: req });
          req.onsuccess?.({ target: req });
        });
        return req;
      },
    };

    const text = 'Cached summary text';
    const hash = hashSummaryText(text);
    await saveAudioChunk('af_heart', hash, 0, 1, new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }));

    expect(await checkSummaryAudioCache(text, 'af_heart')).toBe('ready');
    expect(await autoCacheSummary(text, 'af_heart')).toBe(false);
  });
});
