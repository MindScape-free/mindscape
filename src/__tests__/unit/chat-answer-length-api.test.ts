/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/chat/stream/route';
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
