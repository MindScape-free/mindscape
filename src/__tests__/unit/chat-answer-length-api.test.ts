/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/stream/route';
import { readChatStream } from '@/lib/stream-parser';
import { orchestrateStream } from '@/ai/providers/orchestrator';

jest.mock('@/ai/providers/orchestrator', () => ({ orchestrateStream: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user-test' } }, error: null }) } }),
  getUserImageSettingsAdmin: async () => ({ openrouterApiKey: 'mock-key' }),
}));
jest.mock('@/lib/rate-limit', () => ({
  rateLimit: async () => ({ success: true }),
  createRateLimitResponse: () => null,
}));
jest.mock('@/lib/tracker', () => ({ trackChat: async () => {} }));
jest.mock('@/lib/env', () => ({ getEnv: () => ({ aiProviderTimeout: 5000 }) }));
jest.mock('@/ai/search/google-search', () => ({ executeGoogleSearch: async () => null }));

const ask = (question: string, answerLength?: string) => POST(new NextRequest('http://localhost/api/chat/stream', {
  method: 'POST',
  headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
  body: JSON.stringify({ question, answerLength }),
}));

beforeEach(() => jest.clearAllMocks());

it.each([
  ['quick', 'one direct sentence'],
  ['standard', 'up to four bullets'],
  ['deep', 'explain how and why'],
])('sends the %s length preference and the actual user question to the model', async (mode, phrase) => {
  const question = 'What is an eclipse? Give me two bullets.';
  const response = await ask(question, mode);
  expect(response.status).toBe(200);
  await response.text();
  expect(orchestrateStream).toHaveBeenCalledWith(expect.objectContaining({
    userPrompt: question,
    systemPrompt: expect.stringContaining(phrase),
  }), expect.any(Function), expect.any(Object));
  expect(jest.mocked(orchestrateStream).mock.calls[0][0].systemPrompt).toContain('takes priority over this default');
});

it('lets specialized callers keep their own instructions when the setting is absent', async () => {
  const response = await ask('Explain the node with three beginner-friendly examples.');
  await response.text();
  expect(jest.mocked(orchestrateStream).mock.calls[0][0].systemPrompt).not.toContain('## ANSWER LENGTH');
});

it('rejects unknown lengths without contacting a model', async () => {
  expect((await ask('What is an eclipse?', 'unsupported')).status).toBe(400);
  expect(orchestrateStream).not.toHaveBeenCalled();
});

it('streams typed deltas and completes after the provider returns', async () => {
  jest.mocked(orchestrateStream).mockImplementationOnce(async (_request, emit) => {
    emit({ text: 'Answer with R: and [ERROR]', reasoning: 'Think', done: false });
    return {
      content: 'Answer', raw: 'Answer', provider: 'mock', model: 'mock', latencyMs: 0,
      repairApplied: false, salvaged: false,
    };
  });
  const response = await ask('Question');
  expect(response.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
  const onText = jest.fn();
  const onReasoning = jest.fn();
  await expect(readChatStream(response.body!, { onText, onReasoning })).resolves.toBeUndefined();
  expect(onText.mock.calls).toEqual([['Answer with R: and [ERROR]']]);
  expect(onReasoning.mock.calls).toEqual([['Think']]);
});

it.each([false, true])('reports a provider failure after partial output (%s)', async partial => {
  jest.mocked(orchestrateStream).mockImplementationOnce(async (_request, emit) => {
    if (partial) {
      emit({ text: 'Partial answer', done: false });
      emit({ text: '', done: true });
    }
    throw new Error('private provider detail');
  });
  const response = await ask('Question');
  const onText = jest.fn();
  await expect(readChatStream(response.body!, { onText }))
    .rejects.toThrow('Unable to complete response. Please try again.');
  expect(onText.mock.calls).toEqual(partial ? [['Partial answer']] : []);
});
