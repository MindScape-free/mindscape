import pako from 'pako';

const STORAGE_KEY_PREFIX = 'ms_compressed_';
const SOFT_LIMIT_MB = 15;
const HARD_LIMIT_MB = 20;
const SOFT_LIMIT = SOFT_LIMIT_MB * 1024 * 1024;
const HARD_LIMIT = HARD_LIMIT_MB * 1024 * 1024;


interface CompressionResult {
  success: boolean;
  warning?: string;
  originalSize?: number;
  compressedSize?: number;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof sessionStorage !== 'undefined';
}

function calculateSize(value: string): number {
  return new Blob([value]).size;
}

function compress(data: string): string {
  const compressed = pako.deflate(data);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < compressed.length; i += chunkSize) {
    binary += String.fromCharCode(...compressed.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function decompress(compressed: string): string {
  const binary = atob(compressed);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return pako.inflate(bytes, { to: 'string' });
}

export function safeSetItem<T>(key: string, value: T, compressThreshold = SOFT_LIMIT): CompressionResult {
  if (!isBrowser()) {
    return { success: false };
  }

  const serialized = JSON.stringify(value);
  const originalSize = calculateSize(serialized);
  
  if (originalSize > HARD_LIMIT) {
    console.warn(`⚠️ Data too large (${(originalSize / 1024 / 1024).toFixed(2)}MB) for sessionStorage`);
    return { 
      success: false, 
      warning: `Data exceeds ${HARD_LIMIT_MB}MB limit. Consider reducing content size.`,
      originalSize 
    };
  }

  let dataToStore: string;
  let compressed = false;

  if (originalSize > compressThreshold) {
    try {
      dataToStore = compress(serialized);
      compressed = true;
    } catch (err) {
      console.error('Compression failed:', err);
      dataToStore = serialized;
      compressed = false;
    }
  } else {
    dataToStore = serialized;
  }


  const finalData = compressed 
    ? STORAGE_KEY_PREFIX + dataToStore 
    : dataToStore;

  try {
    sessionStorage.setItem(key, finalData);
    
    if (originalSize > SOFT_LIMIT) {
      console.warn(`⚠️ Large data stored (${(originalSize / 1024 / 1024).toFixed(2)}MB)`);
    }

    return { 
      success: true, 
      warning: originalSize > SOFT_LIMIT ? 'Large data stored' : undefined,
      originalSize,
      compressedSize: compressed ? calculateSize(dataToStore) : originalSize
    };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'QuotaExceededError') {
      console.error('❌ sessionStorage quota exceeded');
      return { 
        success: false, 
        warning: 'Storage quota exceeded. Please clear some data.',
        originalSize 
      };
    }
    throw e;
  }
}

export function safeGetItem<T>(key: string): T | null {
  if (!isBrowser()) {
    return null;
  }

  const raw = sessionStorage.getItem(key);
  if (!raw) return null;

  if (raw.startsWith(STORAGE_KEY_PREFIX)) {
    const compressed = raw.slice(STORAGE_KEY_PREFIX.length);
    try {
      const decompressed = decompress(compressed);
      return JSON.parse(decompressed) as T;
    } catch (err) {
      console.error('Decompression failed:', err);
      return null;
    }
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return raw as unknown as T;
  }
}
