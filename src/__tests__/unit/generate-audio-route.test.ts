/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/generate-audio/route';
import { verifyApiUser } from '@/lib/supabase-server';

jest.mock('@/lib/supabase-server', () => ({ verifyApiUser: jest.fn() }));
jest.mock('@/lib/rate-limit', () => ({
  rateLimit: jest.fn(),
  createRateLimitResponse: () => null,
}));
jest.mock('@/lib/legacy-agent-quota', () => ({
  withLegacyQuota: (_user: string, _task: string, _reserve: number, run: () => Promise<Response>) => run(),
  estimateLegacyTokens: () => 100,
}));

const request = () => new NextRequest('http://localhost/api/generate-audio', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: 'One minute has sixty seconds.', apiKey: 'test-only-key' }),
});
let fetchMock: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  jest.mocked(verifyApiUser).mockResolvedValue({ authorized: true, uid: 'test-user' });
  fetchMock = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected external call'));
});
afterEach(() => fetchMock.mockRestore());

it.each([
  ['JSON with HTTP 200', () => Response.json({ error: 'not audio' })],
  ['accepted job JSON', () => Response.json({ id: 'job' }, { status: 202 })],
  ['empty body', () => new Response(null, { headers: { 'Content-Type': 'audio/mpeg' } })],
  ['mislabeled text', () => new Response('invalid audio', { headers: { 'Content-Type': 'audio/mpeg' } })],
  ['ID3 tag without a frame', () => new Response(Uint8Array.from([73, 68, 51, 4, 0, 0, 0, 0, 0, 0]))],
])('does not send %s to the browser as MP3', async (_name, upstream) => {
  fetchMock.mockResolvedValueOnce(upstream());
  const response = await POST(request());
  expect(response.status).toBe(502);
  expect(await response.json()).toMatchObject({ error: expect.stringContaining('playable MP3') });
});

it.each([false, true])('sends MP3 frames unchanged (ID3 metadata: %s)', async (tagged) => {
  // MPEG 1 Layer III, 128 kbps, 44.1 kHz: a 417-byte frame.
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const body = tagged ? new Uint8Array(12 + frame.length) : frame;
  if (tagged) {
    body.set([73, 68, 51, 4, 0, 0, 0, 0, 0, 2, 0, 0]);
    body.set(frame, 12);
  }
  fetchMock.mockResolvedValueOnce(new Response(body, { headers: { 'Content-Type': 'application/octet-stream' } }));
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('audio/mpeg');
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
    model: 'openai/tts-1', voice: 'alloy', response_format: 'mp3',
  });
});
