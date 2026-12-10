/** @jest-environment node */
import { NextRequest } from 'next/server';
import { extractWebsiteContent } from '@/app/actions/website';
import { POST } from '@/app/api/scrape-url/route';
import { getCanvasLoadError } from '@/lib/canvas-load-error';
import { VIDEO_UNREADABLE } from '@/lib/video-link';
import { getInstagramReelUrl } from '@/lib/instagram-reel';
import { readPublicReelCaption } from '@/lib/instagram-reel-caption';
import { safeFetch } from '@/lib/ssrf-guard';

jest.mock('@/lib/ssrf-guard', () => ({
  safeFetch: jest.fn(), isSafeOutboundUrl: jest.fn().mockResolvedValue(true),
}));
jest.mock('@/lib/article-extractor', () => ({ extractArticleFromHtml: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({ verifyApiUser: jest.fn().mockResolvedValue({ authorized: true, uid: 'test' }) }));
jest.mock('@/lib/rate-limit', () => ({
  rateLimit: jest.fn().mockResolvedValue({ allowed: true }),
  createRateLimitResponse: () => null,
  getClientIdentifier: () => 'test',
}));

const reel = 'https://www.instagram.com/reel/TestClip42/';
const caption = 'Earth rotates on a tilted axis. That tilt changes how sunlight reaches each hemisphere.';
const page = (description: string, url = reel) =>
  `<html><head><meta property="og:url" content="${url}"><meta property="og:description" content="${description}"></head><body></body></html>`;
const instagramResponse = (html: string, status = 200) =>
  new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

it('normalizes Reel links without retaining share parameters', () => {
  expect(getInstagramReelUrl('instagram.com/reels/TestClip42/?igsh=tracking')).toBe(reel);
  expect(getInstagramReelUrl('https://www.instagram.com/learn_earth/reel/TestClip42/')).toBe(reel);
  expect(getInstagramReelUrl('https://www.instagram.com/p/TestClip42/')).toBeNull();
  expect(getInstagramReelUrl('https://www.example.org/reel/TestClip42/')).toBeNull();
});

it('reads a real metadata caption without treating likes, login screens, or unrelated metadata as content', () => {
  expect(readPublicReelCaption(page(`625 likes, 3 comments - learn_earth on March 20, 2026: &quot;${caption}&quot;.`), reel)).toBe(caption);
  expect(readPublicReelCaption(page('Create an account or log in to Instagram to see this video.'), reel)).toBeNull();
  expect(readPublicReelCaption(page(caption, 'https://www.instagram.com/'), reel)).toBeNull();
  expect(readPublicReelCaption(page('#nature #astronomy @example'), reel)).toBeNull();
});

it('returns only the public caption through the Create Map website extraction', async () => {
  jest.mocked(safeFetch).mockResolvedValueOnce(instagramResponse(page(caption)));
  await expect(extractWebsiteContent(reel + '?igsh=test')).resolves.toMatchObject({
    success: true, url: reel, textContent: 'Public Instagram Reel caption only (not a transcript):\n' + caption,
  });
  expect(safeFetch).toHaveBeenCalledWith(reel, expect.any(Object), 0);
});

it('fails closed for unreadable Reels and offers the same fallback in both modes', async () => {
  jest.mocked(safeFetch).mockResolvedValueOnce(instagramResponse('', 403));
  await expect(extractWebsiteContent(reel)).resolves.toEqual({ success: false, error: VIDEO_UNREADABLE });
  const error = getCanvasLoadError(VIDEO_UNREADABLE, { guest: false, signedIn: true });
  expect(error).toMatchObject({ canRetry: false, title: 'Could not read this video' });
  jest.mocked(safeFetch).mockResolvedValueOnce(instagramResponse(page('Log in to see more from Instagram.')));
  const request = new NextRequest('http://localhost/api/scrape-url', { method: 'POST', body: JSON.stringify({ url: reel }) });
  const response = await POST(request);
  expect(response.status).toBe(422);
  await expect(response.json()).resolves.toEqual({ error: VIDEO_UNREADABLE });
});

it('passes the same readable caption through the Combine Sources endpoint', async () => {
  jest.mocked(safeFetch).mockResolvedValueOnce(instagramResponse(page(caption)));
  const request = new NextRequest('http://localhost/api/scrape-url', { method: 'POST', body: JSON.stringify({ url: reel }) });
  const response = await POST(request);
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toMatchObject({ content: expect.stringContaining(caption), sourceType: 'website' });
});
