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
 * Splits a summary into deterministic sentence-aware chunks capped at 220 chars
 * (matching the Kokoro tokenizer guard) so normal statements are never cut mid-sentence.
 */
export function splitSummaryIntoSpeechChunks(text: string): string[] {
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (!normalized) return [];

  const sentences = normalized.split(/(?<=[.!?])\s+/u).map((s) => s.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushOversized = (segment: string) => {
    const parts = segment.match(/.{1,220}(?:\s|$)|.{1,220}/gu) ?? [];
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) chunks.push(trimmed);
    }
  };

  for (const sentence of sentences) {
    if (!current) {
      if (sentence.length <= 220) current = sentence;
      else pushOversized(sentence);
    } else if (current.length + 1 + sentence.length <= 220) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      if (sentence.length <= 220) current = sentence;
      else {
        pushOversized(sentence);
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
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
