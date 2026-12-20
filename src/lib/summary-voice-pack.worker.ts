import { KokoroTTS } from 'kokoro-js';
import { Mp3Encoder } from '@breezystack/lamejs';
import { splitSummaryIntoSpeechChunks, type VoicePackMessage, type VoicePackRequest } from './summary-voice-pack';

// WASM also runs on browsers without WebGPU.
const ctx = self as unknown as {
  postMessage(message: VoicePackMessage): void;
  onmessage: ((event: MessageEvent<VoicePackRequest>) => void) | null;
};

let engine: Promise<KokoroTTS> | undefined;
function load() {
  engine ??= KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (event) => {
      if (event.status !== 'progress' || !event.file.endsWith('.onnx') || !Number.isFinite(event.progress)) return;
      ctx.postMessage({ type: 'progress', percent: Math.min(99, Math.round(event.progress)) });
    },
  }).catch((error) => {
    engine = undefined;
    throw error;
  });
  return engine;
}

async function synthesize(text: string, voice: 'af_heart' | 'am_michael') {
  const tts = await load();
  const encoder = new Mp3Encoder(1, 24_000, 64);
  const buffers: BlobPart[] = [];
  // Bound each inference input so the tokenizer cannot cut off a long summary.
  const chunks = splitSummaryIntoSpeechChunks(text);
  for (const chunk of chunks) {
    const { audio } = await tts.generate(chunk, { voice });
    const pcm = new Int16Array(audio.length);
    for (let i = 0; i < audio.length; i++) {
      pcm[i] = Math.max(-1, Math.min(1, audio[i])) * 32767;
    }
    for (let offset = 0; offset < pcm.length; offset += 1152) {
      const encoded = encoder.encodeBuffer(pcm.subarray(offset, offset + 1152));
      if (encoded.length) buffers.push(Uint8Array.from(encoded));
    }
  }
  const final = encoder.flush();
  if (final.length) buffers.push(Uint8Array.from(final));
  if (!buffers.length) throw new Error('No audio produced');
  return new Blob(buffers, { type: 'audio/mpeg' });
}

ctx.onmessage = async ({ data }) => {
  try {
    if (data.type === 'preload') {
      await load();
      ctx.postMessage({ type: 'ready' });
    } else {
      const blob = await synthesize(data.text, data.voice);
      ctx.postMessage({ type: 'audio', id: data.id, blob });
    }
  } catch (error) {
    const details = process.env.NODE_ENV === 'development' && data.type === 'preload' && error instanceof Error
      ? error.message.replace(/https?:\/\/[^\s]+/g, (url) => url.split('?')[0]).slice(0, 250)
      : undefined;
    ctx.postMessage({ type: 'error', id: data.type === 'generate' ? data.id : undefined, details });
  }
};
