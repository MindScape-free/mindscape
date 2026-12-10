import { load } from 'cheerio/slim';
import { getInstagramReelUrl, INSTAGRAM_REEL_CAPTION_ONLY } from '@/lib/instagram-reel';
import { safeFetch } from '@/lib/ssrf-guard';

const MAX_METADATA_CHARS = 512 * 1024;

export function readPublicReelCaption(html: string, reelUrl: string): string | null {
  const $ = load(html);
  const pageUrl = $('link[rel="canonical"]').attr('href') || $('meta[property="og:url"]').attr('content');
  if (!pageUrl || getInstagramReelUrl(pageUrl) !== reelUrl) return null;
  const description = $('meta[property="og:description"]').attr('content')?.trim();
  if (!description) return null;
  const caption = description
    .replace(/^[\d.,kmb]+\s+likes?(?:,\s*[\d.,kmb]+\s+comments?)?\s*[-\u2013\u2014]\s*@?[\w.]+\s+on\s+[^:\r\n]+:\s*/i, '')
    .replace(/^(?:["\u201c])|(?:["\u201d][.]?)$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const meaningful = caption.replace(/[\x23@][\p{L}\p{N}_.]+/gu, '').replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  if (meaningful.length < 24 || !/\s/.test(meaningful) ||
      /^(?:see instagram (?:photos|reels)|see (?:more )?(?:photos|videos|reels) (?:from|on)|log in to|sign up to|join instagram|create an account|instagram is a simple way|this (?:reel|content) is (?:unavailable|not available|private)|watch this reel on instagram)/i.test(meaningful)) return null;
  return caption.slice(0, 2200);
}

export async function extractInstagramReelCaption(reelUrl: string): Promise<string | null> {
  const canonical = getInstagramReelUrl(reelUrl);
  if (!canonical) return null;
  try {
    const response = await safeFetch(canonical, {
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(6500),
    }, 0);
    if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html')) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = '';
    try {
      while (html.length < MAX_METADATA_CHARS) {
        const chunk = await reader.read();
        if (chunk.done) break;
        html += decoder.decode(chunk.value, { stream: true });
        if (/<\/head\s*>/i.test(html)) break;
      }
      const caption = readPublicReelCaption(html.slice(0, MAX_METADATA_CHARS), canonical);
      return caption ? INSTAGRAM_REEL_CAPTION_ONLY + '\n' + caption : null;
    } finally {
      void reader.cancel().catch(() => {});
    }
  } catch {
    return null;
  }
}
