import type { NextRequest } from 'next/server';
import { GET } from '@/app/api/youtube-transcript/route';
import { POST } from '@/app/api/scrape-url/route';
import { fetchTranscript } from '@/utils/youtube/transcript';
import { safeFetch } from '@/lib/ssrf-guard';
import { extractArticleFromHtml } from '@/lib/article-extractor';

jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, init?: { status?: number }) => ({
  status: init?.status ?? 200, json: async () => body,
}) } }));
jest.mock('@/lib/api-wrapper', () => ({
  jsonSafe: (fn: unknown) => fn, withRateLimit: (fn: unknown) => fn,
}));
jest.mock('@/lib/supabase-server', () => ({ verifyApiUser: async () => ({ authorized: true, uid: 'fixture-user' }) }));
jest.mock('@/lib/rate-limit', () => ({ rateLimit: jest.fn(), createRateLimitResponse: () => null }));
jest.mock('@/lib/ssrf-guard', () => ({ safeFetch: jest.fn(), isSafeOutboundUrl: async () => true }));
jest.mock('@/lib/video-link-source', () => ({ extractPublicVideo: jest.fn() }));
jest.mock('@/lib/article-extractor', () => ({ extractArticleFromHtml: jest.fn() }));
jest.mock('@/utils/youtube/transcript', () => ({ fetchTranscript: jest.fn(), getVideoMetadata: async () => ({ title: 'Fixture' }) }));

const youtubeRequest = { url: 'https://example.com/api/youtube-transcript?videoId=abcdefghijk' } as NextRequest;
const websiteRequest = { json: async () => ({ url: 'https://example.com/article' }) } as NextRequest;
const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
  jest.clearAllMocks();
});

test('failed transcript is not returned as successful source content', async () => {
  jest.mocked(fetchTranscript).mockRejectedValueOnce(new Error('no transcript'));
  const answer = await GET(youtubeRequest);
  expect(answer.status).toBe(422);
  expect(await answer.json()).not.toHaveProperty('transcript');
});

test('real transcript is returned normally', async () => {
  jest.mocked(fetchTranscript).mockResolvedValueOnce('Real transcript');
  const answer = await GET(youtubeRequest);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ title: 'Fixture', transcript: 'Real transcript' });
});

test.each(['no article', 'failed fallback', 'no reader content'])('website without evidence: %s', async (kind) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: kind === 'no reader content', json: async () => ({ data: {} }) });
  jest.mocked(safeFetch).mockResolvedValue({ ok: kind !== 'failed fallback', text: async () => '<title>Title only</title>' } as Response);
  const answer = await POST(websiteRequest);
  expect(answer.status).toBe(422);
  expect(await answer.json()).not.toHaveProperty('content');
});

test('fallback article remains a usable source', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false });
  jest.mocked(safeFetch).mockResolvedValue({ ok: true, text: async () => '<article>Real article</article>' } as Response);
  jest.mocked(extractArticleFromHtml).mockResolvedValueOnce({ title: 'Article', textContent: 'Real article' } as NonNullable<Awaited<ReturnType<typeof extractArticleFromHtml>>>);
  const answer = await POST(websiteRequest);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ title: 'Article', content: 'Real article', isFallback: true });
});
