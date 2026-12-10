import { getInstagramReelUrl, INSTAGRAM_REEL_CAPTION_ONLY } from './instagram-reel';

export const VIDEO_UNREADABLE = 'Could not read this video. Try another public video link.';
export const VIDEO_TRANSCRIPT = 'Video source: transcript';
export const VIDEO_SCREEN_TEXT = 'Video source: on-screen text';
export const VIDEO_BOTH = 'Video source: transcript and on-screen text';
const socials: Record<string, RegExp> = {
  'tiktok.com': /^\/@[\w.-]+\/video\/\d+\/?$/,
  'facebook.com': /^\/(?:reel\/\d+|watch\/?|[\w.-]+\/videos\/\d+)\/?$/,
  'x.com': /^\/[\w]+\/status\/\d+\/?$/,
  'twitter.com': /^\/[\w]+\/status\/\d+\/?$/,
};

export function getVideoLink(input: string) {
  const reel = getInstagramReelUrl(input);
  if (reel) return { url: reel, kind: 'instagram' as const };
  try {
    const url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : 'https://' + input.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    url.hash = '';
    if (/\.(?:mp4|webm|m4a|mp3|wav)$/i.test(url.pathname)) return { url: url.href, kind: 'media' as const };
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    if (Object.hasOwn(socials, host) && socials[host].test(url.pathname)) return { url: url.href, kind: 'social' as const };
  } catch { /* Not a supported link. */ }
  return null;
}

export function videoSourceCoverage(text: string) {
  const lines = new Set(text.split(/\r?\n/));
  return [
    [VIDEO_BOTH, 'Transcript + on-screen text'],
    [VIDEO_TRANSCRIPT, 'Transcript only'],
    [VIDEO_SCREEN_TEXT, 'On-screen text only'],
    [INSTAGRAM_REEL_CAPTION_ONLY, 'Caption only'],
  ].flatMap(([marker, label]) => lines.has(marker) ? [label] : []);
}

export function hasVideoEvidence(text: string) {
  return videoSourceCoverage(text).length > 0;
}
