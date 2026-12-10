/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/generate-image/route';
import { verifyApiUser } from '@/lib/supabase-server';
import { checkRateLimit } from '@/lib/rate-limit';
import { buildLibraryCoverPrompt, buildTopicArtworkPrompt, getMapCover, DEFAULT_MAP_COVER } from '@/lib/image-studio-client';

jest.mock('@/lib/supabase-server', () => ({ verifyApiUser: jest.fn() }));
jest.mock('@/lib/rate-limit', () => ({ checkRateLimit: jest.fn() }));

const accountId = '0123456789abcdef0123456789abcdef';
const requestId = '98cbe642-8603-4d19-ac55-03550b69f519';
const settings = { prompt: 'An illustration of orbital motion', width: 1024, height: 576, requestId };
const endpoint = 'http://localhost/api/generate-image';
const post = (body: Record<string, unknown> = settings) => new NextRequest(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=';
let fetchMock: jest.SpiedFunction<typeof fetch>;
const original = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_WORKERS_FREE_ONLY']
  .map(key => [key, process.env[key]] as const);

beforeEach(() => {
  process.env.CLOUDFLARE_ACCOUNT_ID = accountId;
  process.env.CLOUDFLARE_API_TOKEN = 'mock-renderer-token';
  process.env.CLOUDFLARE_WORKERS_FREE_ONLY = 'true';
  jest.mocked(verifyApiUser).mockResolvedValue({ authorized: true, uid: 'user-one' });
  jest.mocked(checkRateLimit).mockResolvedValue({ success: true, remaining: 3, reset: Date.now() + 60_000 });
  fetchMock = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected external call'));
});

afterEach(() => {
  fetchMock.mockRestore();
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

it('does not offer an unconfigured connection or fall back to a branded provider', async () => {
  delete process.env.CLOUDFLARE_WORKERS_FREE_ONLY;
  expect(await (await GET(new NextRequest(endpoint))).json()).toMatchObject({ available: false, models: [] });
  expect((await POST(post())).status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('requires sign-in, and rejects arbitrary models and supplied credentials', async () => {
  jest.mocked(verifyApiUser).mockResolvedValueOnce({ authorized: false });
  expect((await POST(post())).status).toBe(401);
  expect((await POST(post({ ...settings, model: 'unverified-model' }))).status).toBe(400);
  expect((await POST(post({ ...settings, userApiKey: 'browser-key' }))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('requests unbranded output from the fixed renderer and returns image bytes', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ success: true, result: { image: png } }));
  const response = await POST(post());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    imageUrl: 'data:image/png;base64,' + png,
    requestId,
    provider: 'Cloudflare Workers AI',
    model: 'FLUX.2 Klein 4B',
    modelId: 'flux-2-klein-4b',
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/' + accountId + '/ai/run/@cf/black-forest-labs/flux-2-klein-4b');
  expect(init?.headers).toEqual({ Authorization: 'Bearer mock-renderer-token' });
  expect(init?.redirect).toBe('error');
  const form = init?.body as FormData;
  expect(form.get('prompt')).toContain('Do not include logos, watermarks');
  expect(form.get('width')).toBe('1024');
  expect(form.get('height')).toBe('576');
});

it('stops after a provider limit and refuses non-image output', async () => {
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 402 }));
  const limited = await POST(post());
  expect(limited.status).toBe(429);
  expect(await limited.json()).toMatchObject({ code: 'PROVIDER_LIMIT' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(new Response('not an image', { headers: { 'Content-Type': 'image/png' } }));
  expect((await POST(post())).status).toBe(502);
});

it('uses the local cover rather than requesting a legacy Pollinations thumbnail', () => {
  expect(getMapCover()).toBe(DEFAULT_MAP_COVER);
  expect(getMapCover('https://gen.pollinations.ai/image/example')).toBe(DEFAULT_MAP_COVER);
  expect(getMapCover('//image.pollinations.ai/prompt/example')).toBe(DEFAULT_MAP_COVER);
  const image = 'data:image/png;base64,' + png;
  expect(getMapCover(image)).toBe(image);
});

it('seeds artwork from the specific subject and concise visual context, without map or generic network cues', () => {
  const daylight = buildTopicArtworkPrompt('Photosynthesis', 'Sunlight on green leaves', 'Plant biology');
  const checking = buildTopicArtworkPrompt('Bank reconciliation', 'Matching ledger entries with a bank statement');
  expect(daylight).toContain('clear focal point: Photosynthesis');
  expect(daylight).toContain('Subject area: Plant biology');
  expect(daylight).toContain('Sunlight on green leaves');
  expect(checking).toContain('Matching ledger entries with a bank statement');
  expect(checking).not.toContain('Plant biology');
  for (const prompt of [daylight, checking]) expect(prompt).not.toMatch(/mind map|nodes|hologram|neon/i);
  expect(buildTopicArtworkPrompt('Subject', 'x'.repeat(5000), 'y'.repeat(5000)).length).toBeLessThan(1000);
});

it.each([
  ['AI-Powered Mind Mapping Platform', 'team planning a digital product'],
  ['Google Search Interface and AI Tools', 'vertical list of search results'],
  ['Figma', 'reviewing a mobile app prototype'],
])('sends a concrete scene, not map-layout cues, for the %s Library cover', async (topic, scene) => {
  fetchMock.mockResolvedValueOnce(Response.json({ success: true, result: { image: png } }));
  const response = await POST(post({ ...settings, prompt: buildLibraryCoverPrompt(topic), width: 512, height: 288 }));
  expect(response.status).toBe(200);
  const form = fetchMock.mock.calls[0][1]?.body as FormData;
  expect(form.get('prompt')).toEqual(expect.stringContaining(scene));
  expect(form.get('prompt')).not.toMatch(/mind map|branching|flowchart/i);
  expect(form.get('width')).toBe('512');
  expect(form.get('height')).toBe('288');
});

it('reports a flagged image without exposing provider details or retrying', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ errors: [{ code: 3030, message: 'provider-only detail' }] }, { status: 400 }));
  const blocked = await POST(post());
  expect(blocked.status).toBe(422);
  expect(await blocked.json()).toEqual({
    code: 'OUTPUT_FLAGGED',
    error: 'The image provider blocked this result. Try changing the scene or visual details in your prompt.',
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
