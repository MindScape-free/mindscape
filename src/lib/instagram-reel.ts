const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);

export const INSTAGRAM_REEL_CAPTION_ONLY = 'Public Instagram Reel caption only (not a transcript):';

export const INSTAGRAM_REEL_UNREADABLE = 'Instagram did not provide a readable Reel caption. Paste the caption, transcript, or your notes to create a map.';

export function getInstagramReelUrl(input: string): string | null {
  const value = input.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
    if (!INSTAGRAM_HOSTS.has(url.hostname) || url.username || url.password || url.port) return null;
    const match = /^\/(?:[A-Za-z0-9_.]{1,30}\/)?(?:reel|reels)\/([A-Za-z0-9_-]{5,32})\/?$/i.exec(url.pathname);
    return match ? 'https://www.instagram.com/reel/' + match[1] + '/' : null;
  } catch {
    return null;
  }
}
