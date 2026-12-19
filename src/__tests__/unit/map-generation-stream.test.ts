/** @jest-environment node */
import { POST } from '@/app/api/map-generation/route';
import { generateMindMapAction, generateMindMapFromWebsiteAction } from '@/app/actions/generation';
import { ghostGenerateMindMap } from '@/app/ghost-actions';
import { readMapGeneration } from '@/lib/map-generation-client';
import { extractPartialMindMap } from '@/lib/partial-mind-map';
import { reportMapGenerationEvent, reportMapGenerationPartial, reportMapGenerationStage } from '@/lib/map-generation-progress-server';
import type { MapGenerationLogEvent } from '@/lib/map-generation-progress';

jest.mock('@/app/actions/generation', () => ({
  generateMindMapAction: jest.fn(),
  generateMindMapFromWebsiteAction: jest.fn(),
}));
jest.mock('@/app/ghost-actions', () => ({ ghostGenerateMindMap: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({
  verifyApiUser: jest.fn(),
}));

import { verifyApiUser } from '@/lib/supabase-server';

const request = (kind: string, input: object, headers: Record<string, string> = {}) => new Request('http://localhost/api/map-generation', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ kind, input }),
});
beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(verifyApiUser).mockResolvedValue({ authorized: true, uid: 'test-user' } as never);
});

it('streams real stages before the model finishes and does not fabricate transitions', async () => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  jest.mocked(generateMindMapFromWebsiteAction).mockImplementation(async () => {
    reportMapGenerationStage('link');
    await pending;
    reportMapGenerationStage('drafting');
    reportMapGenerationStage('drafting');
    reportMapGenerationStage('formatting');
    return { data: null, error: 'Test result' };
  });
  const response = await POST(request('website', { url: 'https://example.org/lesson' }));
  const early: string[] = [];
  const read = readMapGeneration(response, stage => early.push(stage));
  for (let i = 0; i < 20 && early.length < 2; i++) await new Promise(resolve => setImmediate(resolve));
  expect(early).toEqual(['preparing', 'link']);
  finish();
  expect(await read).toEqual({ data: null, error: 'Test result' });
  expect(early).toEqual(['preparing', 'link', 'drafting', 'formatting']);
});

it('does not invent model progress for cache hits or quota failures', async () => {
  jest.mocked(generateMindMapAction).mockImplementation(async () => {
    reportMapGenerationStage('cache');
    reportMapGenerationEvent({ kind: 'provider_start', provider: 'pollinations', model: 'auto', message: 'Trying pollinations (auto)' });
    return { data: { topic: 'A map', mode: 'single' } as never, error: null };
  });
  const seen: string[] = [];
  const events: MapGenerationLogEvent[] = [];
  const result = await readMapGeneration(
    await POST(request('topic', { topic: 'A map' })),
    stage => seen.push(stage),
    evt => events.push(evt)
  );
  expect(result.data?.topic).toBe('A map');
  expect(seen).toEqual(['preparing', 'cache']);
  expect(events).toHaveLength(1);
  expect(events[0].message).toBe('Trying pollinations (auto)');

  jest.mocked(ghostGenerateMindMap).mockResolvedValue({ data: null, error: 'Daily guest map limit reached.', remaining: 0, isGhost: true });
  const quota: string[] = [];
  expect((await readMapGeneration(await POST(request('guest-topic', { topic: 'A map' })), stage => quota.push(stage))).error).toMatch(/limit/);
  expect(quota).toEqual(['preparing']);
});

it('does not dispatch invalid kinds or browser cross-site requests', async () => {
  expect((await POST(request('other', {}))).status).toBe(400);
  expect((await POST(request('topic', { topic: 'A map' }, { 'Sec-Fetch-Site': 'cross-site' }))).status).toBe(403);
  expect(generateMindMapAction).not.toHaveBeenCalled();
});

it('keeps independently running requests isolated', async () => {
  jest.mocked(generateMindMapAction).mockImplementation(async () => {
    await new Promise(resolve => setImmediate(resolve));
    reportMapGenerationStage('search');
    return { data: null, error: 'topic' };
  });
  jest.mocked(generateMindMapFromWebsiteAction).mockImplementation(async () => {
    await new Promise(resolve => setImmediate(resolve));
    reportMapGenerationStage('link');
    return { data: null, error: 'link' };
  });
  const a: string[] = [];
  const b: string[] = [];
  await Promise.all([
    POST(request('topic', { topic: 'topic' })).then(r => readMapGeneration(r, stage => a.push(stage))),
    POST(request('website', { url: 'https://example.org' })).then(r => readMapGeneration(r, stage => b.push(stage))),
  ]);
  expect(a).toEqual(['preparing', 'search']);
  expect(b).toEqual(['preparing', 'link']);
});

it('delivers the live preview to the Canvas client before the final result', async () => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const partial = extractPartialMindMap('{"topic":"Space","subTopics":[{"name":"Planets"');
  jest.mocked(generateMindMapAction).mockImplementation(async () => {
    reportMapGenerationStage('drafting');
    if (partial) reportMapGenerationPartial(partial);
    await pending;
    return { data: { topic: 'Space', mode: 'single' } as never, error: null };
  });
  const seen = jest.fn();
  const result = readMapGeneration(await POST(request('topic', { topic: 'Space' })), () => {}, undefined, seen);
  try {
    for (let i = 0; i < 20 && !seen.mock.calls.length; i++) await new Promise(resolve => setImmediate(resolve));
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({
      previewMap: expect.objectContaining({
        subTopics: [expect.objectContaining({ id: 'stream-b-0', name: 'Planets' })],
      }),
    }));
  } finally {
    finish();
  }
  expect((await result).data?.topic).toBe('Space');
});
