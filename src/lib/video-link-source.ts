import { getMapGenerationSignal, mapGenerationSignalWithTimeout } from './map-generation-progress-server';
import { load } from 'cheerio/slim';
import { getInstagramReelUrl, INSTAGRAM_REEL_CAPTION_ONLY } from './instagram-reel';
import { readPublicReelCaption } from './instagram-reel-caption';
import { getVideoLink, VIDEO_TRANSCRIPT, VIDEO_SCREEN_TEXT, VIDEO_BOTH } from './video-link';
import { safeFetch } from './ssrf-guard';
import { readShortVideo } from './video-link-worker';

type Link = NonNullable<ReturnType<typeof getVideoLink>>;
const CDNS = ['cdninstagram.com', 'fbcdn.net', 'tiktokcdn.com', 'tiktokcdn-us.com', 'twimg.com'];
const clean = (text: string) => text.replace(/\s+/g, ' ').trim();
function readable(text: string) {
  return text.replace(/[^\p{L}\p{N}]/gu, '').length >= 20;
}

async function fetchBytes(url: string, accept: RegExp, max: number, ms: number, keepPrefix = false) {
  const response = await safeFetch(url, { signal: mapGenerationSignalWithTimeout(ms) }, 0);
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  try {
    if (!accept.test(response.headers.get('content-type') || '') || (!keepPrefix && Number(response.headers.get('content-length')) > max)) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read().catch(error => {
        if (keepPrefix && size) return null;
        throw error;
      });
      if (!chunk || chunk.done) return Buffer.concat(chunks, size);
      const value = chunk.value;
      if (size + value.byteLength > max) {
        if (!keepPrefix) return null;
        chunks.push(value.subarray(0, max - size));
        return Buffer.concat(chunks, max);
      }
      size += value.byteLength;
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function mediaUrl(value: string | undefined, base: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    const origin = new URL(base);
    if (url.hostname !== origin.hostname && !CDNS.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain))) return undefined;
    return url.href;
  } catch { return undefined; }
}

export function readVideoPage(html: string, link: Link) {
  const $ = load(html);
  const canonical = $('link[rel="canonical"]').attr('href') || $('meta[property="og:url"]').attr('content');
  if (link.kind === 'instagram' && (!canonical || getInstagramReelUrl(canonical) !== link.url)) return null;
  if (link.kind === 'social') {
    if (!canonical) return null;
    const a = getVideoLink(canonical);
    if (!a || a.kind !== 'social') return null;
    const given = new URL(link.url), found = new URL(a.url);
    const normalizeHost = (host: string) => host.replace(/^(?:www|m)\./, '').replace(/^twitter\.com$/, 'x.com');
    if (normalizeHost(given.hostname) !== normalizeHost(found.hostname) ||
        given.pathname.replace(/\/$/, '') !== found.pathname.replace(/\/$/, '') ||
        (given.pathname.startsWith('/watch') && (!given.searchParams.get('v') ||
          given.searchParams.get('v') !== found.searchParams.get('v')))) return null;
  }
  const video = $('video').first();
  const source = $('meta[property="og:video:secure_url"]').attr('content') ||
    $('meta[property="og:video:url"]').attr('content') || $('meta[property="og:video"]').attr('content') ||
    video.attr('src') || video.find('source[src]').first().attr('src');
  const track = video.find('track[kind="captions"][src],track[kind="subtitles"][src]').first().attr('src');
  return {
    media: mediaUrl(source, link.url),
    track: mediaUrl(track, link.url),
    caption: link.kind === 'instagram' ? readPublicReelCaption(html, link.url) : null,
  };
}

export function parseVideoSubtitles(text: string) {
  const input = text.replace(/^\uFEFF/, '').trim();
  if (!/^(?:WEBVTT\b|\d+\s*\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->)/.test(input)) return '';
  const cues: string[] = [];
  for (const cue of input.split(/\r?\n\s*\r?\n/)) {
    const lines = cue.split(/\r?\n/);
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    const timing = lines.findIndex(line => /^\s*(?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3}\s+-->\s+/.test(line));
    if (timing < 0) continue;
    const value = clean(lines.slice(timing + 1).join(' ').replace(/<[^>]*>/g, ' '));
    if (value && value !== cues.at(-1)) cues.push(value);
  }
  return cues.join('\n').slice(0, 12000);
}

export async function extractPublicVideo(link: Link) {
  let caption: string | null = null;
  let media = link.kind === 'media' ? link.url : undefined;
  let transcript = '';
  const label = link.kind === 'instagram' ? 'Instagram Reel' : 'Video link';
  let track: string | undefined;
  if (link.kind !== 'media') {
    try {
      const html = await fetchBytes(link.url, /^text\/html\b/i, 2 * 1024 * 1024, 6500, true);
      const page = html ? readVideoPage(html.toString(), link) : null;
      media = page?.media;
      track = page?.track;
      caption = page?.caption ?? null;
    } catch { /* A failed public request is not evidence. */ }
  }
  getMapGenerationSignal()?.throwIfAborted();
  if (track) {
    try {
      const data = await fetchBytes(track, /^(?:text\/(?:vtt|plain)|application\/(?:x-subrip|octet-stream))\b/i, 256 * 1024, 4500);
      const text = parseVideoSubtitles(data?.toString() || '');
      if (readable(text)) transcript = text;
    } catch { /* Try accessible media instead. */ }
  }
  getMapGenerationSignal()?.throwIfAborted();
  const result = media ? await readShortVideo(() =>
    fetchBytes(media, /^(?:video\/(?:mp4|webm|quicktime)|audio\/(?:mpeg|mp4|wav|x-wav|webm))\b/i, 24 * 1024 * 1024, 9500),
    !transcript) : null;
  getMapGenerationSignal()?.throwIfAborted();
  if (!transcript && readable(result?.speech || '')) transcript = result!.speech;
  const screen = readable(result?.screen || '') ? result!.screen : '';
  if (transcript || screen) {
    const suffix = transcript && screen ? 'Transcript + on-screen text' : transcript ? 'Transcript only' : 'On-screen text only';
    const title = label + ' · ' + suffix;
    const evidence = [transcript && (track && !result?.speech ? 'Transcript:\n' : 'Transcript (first 90 seconds at most):\n') + transcript, screen && 'On-screen text (sampled from the first 90 seconds):\n' + screen].filter(Boolean).join('\n\n');
    return { title, content: (transcript && screen ? VIDEO_BOTH : transcript ? VIDEO_TRANSCRIPT : VIDEO_SCREEN_TEXT) + '\n' + evidence };
  }
  if (caption) return { title: 'Instagram Reel · Caption only', content: INSTAGRAM_REEL_CAPTION_ONLY + '\n' + caption };
  return null;
}
