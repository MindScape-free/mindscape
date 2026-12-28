import { getMapGenerationSignal } from './map-generation-progress-server';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
let active = false;

export async function readShortVideo(download: () => Promise<Buffer | null>, needSpeech: boolean) {
  const signal = getMapGenerationSignal();
  signal?.throwIfAborted();
  const model = process.env.MINDSCAPE_WHISPER_MODEL;
  if (!model || active) return null;
  active = true;
  let directory: string | undefined;
  const ffmpeg = process.env.MINDSCAPE_FFMPEG || 'ffmpeg';
  // Child tools never need the application's provider keys or database credentials.
  const env = { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
    TMP: process.env.TMP, TESSDATA_PREFIX: process.env.TESSDATA_PREFIX, OMP_THREAD_LIMIT: '1' };
  const command = (exe: string, args: string[], timeout: number) =>
    run(exe, args, { timeout, signal, env, windowsHide: true, maxBuffer: 128 * 1024 });
  try {
    const data = await download();
    signal?.throwIfAborted();
    if (!data?.length) return null;
    directory = await mkdtemp(join(tmpdir(), 'mindscape-video-'));
    const input = join(directory, 'media');
    await writeFile(input, data);
    const allowedFormats = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,wav,mp3';
    const base = ['-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file', '-format_whitelist', allowedFormats,
      '-threads', '1', '-filter_threads', '1', '-max_alloc', '67108864', '-i', input];

    const speechWork = async () => {
      if (!needSpeech) return '';
      const wav = join(directory!, 'speech.wav');
      const output = join(directory!, 'transcript');
      await command(ffmpeg, [...base, '-t', '90', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], 10000);
      await command(process.env.MINDSCAPE_WHISPER || 'whisper-cli',
        ['-m', model, '-f', wav, '-l', 'auto', '-t', '2', '-otxt', '-of', output], 45000);
      return (await readFile(output + '.txt', 'utf8')).trim().slice(0, 12000);
    };
    const screenWork = async () => {
      await command(ffmpeg, [...base, '-t', '90', '-an', '-vf', 'fps=1/8,scale=640:640:force_original_aspect_ratio=decrease',
        '-frames:v', '12', join(directory!, 'frame-%02d.png')], 15000);
      const lines = new Set<string>();
      const stop = Date.now() + 12000;
      for (let i = 1; i <= 12 && Date.now() < stop; i++) {
        const frame = join(directory!, 'frame-' + String(i).padStart(2, '0') + '.png');
        const result = await command(process.env.MINDSCAPE_TESSERACT || 'tesseract',
          [frame, 'stdout', '-l', process.env.MINDSCAPE_OCR_LANG || 'eng', '--psm', '11'], Math.max(1, Math.min(2500, stop - Date.now()))).catch(() => null);
        if (!result) break;
        result.stdout.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 3).forEach(line => lines.add(line));
      }
      return [...lines].join('\n').slice(0, 9000);
    };
    const [speech, screen] = await Promise.all([
      speechWork().catch(() => ''),
      screenWork().catch(() => ''),
    ]);
    return { speech, screen };
  } catch {
    return null;
  } finally {
    try {
      if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
    } finally {
      active = false;
    }
  }
}
