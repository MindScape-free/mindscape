/**
 * @jest-environment node
 */
import { AIGeneratedMindMapSchema } from '@/ai/mind-map-schema';
import { orchestrate } from '@/ai/providers/orchestrator';
import { chooseFreePollinationsModel } from '@/ai/providers/pollinations-free-catalog';
import { postProcess } from '@/ai/providers/post-processor';

jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }) }));

const originalFetch = global.fetch;
const originalEnv = process.env;
const base = { systemPrompt: 'Return JSON.', userPrompt: 'Explain the topic.', timeout: 5000 };
beforeEach(() => {
  process.env = { ...originalEnv };
  for (const key of ['FREELLMAPI_API_KEY', 'OPENROUTER_API_KEY', 'NVIDIA_API_KEY', 'POLLINATIONS_API_KEY']) delete process.env[key];
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});
const reply = (content: unknown) => Response.json({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] });

it('does not retry the same non-JSON upstream or send a paid model or a foreign key on fallback', async () => {
  const fetch = jest.fn()
    .mockResolvedValueOnce(Response.json({ error: { message: 'OpenRouter returned 200 with a non-JSON body' } }, { status: 502 }))
    .mockResolvedValueOnce(reply('one answer'));
  global.fetch = fetch;
  const result = await orchestrate({ ...base, model: 'openai' }, {
    providerOverride: 'freellmapi', apiKeys: { freellmapi: 'freellmapi-a', openrouter: 'sk-or-b' },
    baseUrls: { freellmapi: 'http://127.0.0.1:31415/v1' },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('auto');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer freellmapi-a');
  expect(JSON.parse(fetch.mock.calls[1][1].body).model).toBe('openrouter/free');
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer sk-or-b');
  expect(fetch.mock.calls[1][0]).toMatch(/^https:\/\/openrouter\.ai\//);
  expect(result.content).toBe('one answer');
});

it('does not call a custom router or a trial-credit provider for video maps', async () => {
  const fetch = jest.fn().mockResolvedValueOnce(reply('free answer'));
  global.fetch = fetch;
  const result = await orchestrate({ ...base, model: 'paid-example' }, {
    freeOnly: true, providerOverride: 'freellmapi',
    apiKeys: { freellmapi: 'freellmapi-example', nvidia: 'nvapi-example', openrouter: 'sk-or-b' },
  });
  expect(result.provider).toBe('openrouter');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body).model).toBe('openrouter/free');
});

const broken = { mode: 'single', topic: 'Space', shortTitle: 'Space', icon: 'star', subTopics: [{ name: 'Evidence', icon: 'book' }] };
const complete = { ...broken, subTopics: [{ name: 'Evidence', icon: 'book', categories: [{
  name: 'Signals', icon: 'radio', subCategories: [{ name: 'Radiation', description: 'Ancient light offers evidence of the early universe.' }],
}] }] };

it('rejects the exact missing-categories shape and falls back to valid output', async () => {
  expect(() => postProcess(JSON.stringify(broken), AIGeneratedMindMapSchema, true)).toThrow(/schema/i);
  const fetch = jest.fn().mockResolvedValueOnce(reply(broken)).mockResolvedValueOnce(reply(complete));
  global.fetch = fetch;
  const result = await orchestrate({ ...base, schema: AIGeneratedMindMapSchema, strict: true }, {
    providerOverride: 'freellmapi', apiKeys: { freellmapi: 'freellmapi-a', openrouter: 'sk-or-b' },
  });
  expect(result.provider).toBe('openrouter');
  expect(result.content).toEqual(complete);
  expect(JSON.parse(fetch.mock.calls[1][1].body).provider).toEqual({ require_parameters: true });
});

it('skips text-only NVIDIA for vision and prompts for just one compatible key', async () => {
  global.fetch = jest.fn();
  await expect(orchestrate({ ...base, images: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] }, {
    providerOverride: 'nvidia', apiKeys: { nvidia: 'nvapi-example' },
  })).rejects.toThrow(/one working API key.*AI Lab/i);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('does not equate non-paid-only with free in freeOnly mode, and allows Quest Pollen (!paid_only) models otherwise', () => {
  const model = {
    id: 'provider/text', category: 'text', paid_only: false, input_modalities: ['text'],
    output_modalities: ['text'], supported_endpoints: ['/v1/chat/completions'],
    supported_parameters: ['response_format', 'stream'], context_length: 32_768,
    pricing: { promptTextTokens: '0', completionTextTokens: '0' },
  };
  const costsPollen = { ...model, id: 'provider/quest', aliases: ['openai'],
    pricing: { promptTextTokens: '0.000001', completionTextTokens: '0.000002' },
  };
  const paidOnly = { ...costsPollen, id: 'provider/paid-only', paid_only: true };
  // freeOnly mode strictly requires zero-cost pricing
  expect(chooseFreePollinationsModel([costsPollen, model], { ...base, model: 'openai', freeOnly: true }, false)).toBe(model.id);
  expect(chooseFreePollinationsModel([model], { ...base, freeOnly: true, images: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] }, false)).toBeUndefined();
  expect(chooseFreePollinationsModel([costsPollen], { ...base, freeOnly: true }, false)).toBeUndefined();
  // Normal Quest Pollen mode allows !paid_only models, but always rejects paid_only: true
  expect(chooseFreePollinationsModel([costsPollen], base, false)).toBe(costsPollen.id);
  expect(chooseFreePollinationsModel([paidOnly], base, false)).toBeUndefined();
});

it('passes the output allowance to NVIDIA without requesting unsupported JSON transport parameters', async () => {
  const fetch = jest.fn().mockResolvedValueOnce(reply(complete));
  global.fetch = fetch;
  const result = await orchestrate({ ...base, schema: AIGeneratedMindMapSchema, strict: true, maxTokens: 4500, capability: 'fast' }, {
    providerOverride: 'nvidia', apiKeys: { nvidia: 'nvapi-example' },
  });
  const payload = JSON.parse(fetch.mock.calls[0][1].body);
  expect(payload.max_tokens).toBe(4500);
  expect(payload.response_format).toBeUndefined();
  expect(result.content).toEqual(complete);
});
