export const PACK_VOICES = [
  { value: 'af_heart', label: 'Heart' },
  { value: 'am_michael', label: 'Michael' },
] as const;

export type PackVoice = typeof PACK_VOICES[number]['value'];
export type VoicePackRequest =
  | { type: 'preload' }
  | { type: 'generate'; id: number; text: string; voice: PackVoice };
export type VoicePackMessage =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'audio'; id: number; blob: Blob }
  | { type: 'error'; id?: number; details?: string };

/**
 * Splits a summary into deterministic speech chunks capped at 220 chars
 * (matching the Kokoro tokenizer guard) so chunks can be cached, prefetched,
 * played sequentially, and concatenated cleanly into one MP3.
 */
export function splitSummaryIntoSpeechChunks(text: string): string[] {
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (!normalized) return [];
  const raw = normalized.match(/.{1,220}(?:\s|$)|.{1,220}/gu) ?? [];
  return raw.map((chunk) => chunk.trim()).filter((chunk) => chunk.length > 0);
}

/**
 * Fast, deterministic FNV-1a 64-bit hash (hex string) for client-side cache keys.
 * Changing any character in the summary invalidates stale cached audio chunks.
 */
export function hashSummaryText(text: string): string {
  const input = text.trim().replace(/\s+/g, ' ');
  let hash = BigInt('0xcbf29ce484222325');
  const prime = BigInt('0x100000001b3');
  const mask = BigInt('0xffffffffffffffff');
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}
