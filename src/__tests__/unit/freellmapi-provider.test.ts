/**
 * @jest-environment node
 */
import { z } from 'zod';
import { FreeLlmApiAdapter } from '@/ai/providers/freellmapi-adapter';
import { mapModel } from '@/ai/providers/model-mapper';
import { orchestrate, orchestrateStream } from '@/ai/providers/orchestrator';
import {
  getProviderMeta,
  resolveActiveProviderApiKey,
} from '@/lib/ai-provider-helpers';

jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      insert: jest.fn().mockResolvedValue({ error: null }),
    }),
  }),
}));

describe('FreeLLMAPI integration', () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.FREELLMAPI_API_KEY;
    delete process.env.FREELLMAPI_BASE_URL;
    delete process.env.FREELLMAPI_MODEL;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  describe('FreeLlmApiAdapter', () => {
    it('supports all capabilities and exposes provider name', () => {
      const adapter = new FreeLlmApiAdapter();
      expect(adapter.name).toBe('freellmapi');
      expect(adapter.supports('fast')).toBe(true);
      expect(adapter.supports('creative')).toBe(true);
      expect(adapter.supports('reasoning')).toBe(true);
      expect(adapter.supports('coding')).toBe(true);
    });

    it('throws an explicit auth error when no API key is provided', async () => {
      const adapter = new FreeLlmApiAdapter();
      await expect(
        adapter.generate({
          systemPrompt: 'sys',
          userPrompt: 'hello',
        })
      ).rejects.toThrow(/FreeLLMAPI key missing/i);
    });

    it('calls configured endpoint with Bearer key, model auto, and parses JSON schema output', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          model: 'openrouter/free',
          choices: [{ message: { content: '{"status":"ok"}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
      });
      global.fetch = fetchMock as any;

      const adapter = new FreeLlmApiAdapter();
      const schema = z.object({ status: z.string() });
      const res = await adapter.generate({
        systemPrompt: 'You output JSON.',
        userPrompt: 'Ping',
        apiKey: 'freellmapi-test-key',
        baseUrl: 'http://127.0.0.1:31415/v1/',
        schema,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('http://127.0.0.1:31415/v1/chat/completions');
      expect(init.headers.Authorization).toBe('Bearer freellmapi-test-key');

      const body = JSON.parse(init.body);
      expect(body.model).toBe('auto');
      expect(body.response_format).toEqual({ type: 'json_object' });
      expect(res.provider).toBe('freellmapi');
      expect(res.content).toEqual({ status: 'ok' });
      expect(res.model).toBe('openrouter/free');
    });

    it('retries without response_format when routed model rejects json_object', async () => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          json: async () => ({
            error: { message: 'Unsupported parameter: response_format json_object' },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            model: 'auto',
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
        });
      global.fetch = fetchMock as any;

      const adapter = new FreeLlmApiAdapter();
      const res = await adapter.generate({
        systemPrompt: 'sys',
        userPrompt: 'usr',
        apiKey: 'freellmapi-test-key',
        schema: z.object({ ok: z.boolean() }),
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const retryBody = JSON.parse(fetchMock.mock.calls[1][1].body);
      expect(retryBody.response_format).toBeUndefined();
      expect(res.content).toEqual({ ok: true });
    });

    it('streams SSE content and reasoning chunks and terminates on [DONE]', async () => {
      const encoder = new TextEncoder();
      const ssePayload = [
        'data: {"model":"auto","choices":[{"delta":{"reasoning":"thinking..."}}]}\n\n',
        'data: {"model":"auto","choices":[{"delta":{"content":"Hello "}}]}\n\n',
        'data: {"model":"auto","choices":[{"delta":{"content":"world"}}]}\n\n',
        'data: [DONE]\n\n',
      ].join('');

      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          controller.close();
        },
      });

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        body: stream,
      }) as any;

      const chunks: any[] = [];
      const adapter = new FreeLlmApiAdapter();
      const res = await adapter.generateStream(
        {
          systemPrompt: 'sys',
          userPrompt: 'hi',
          apiKey: 'freellmapi-test-key',
        },
        (c) => chunks.push(c)
      );

      expect(res.raw).toBe('Hello world');
      expect(chunks.some((c) => c.reasoning === 'thinking...')).toBe(true);
      expect(chunks.some((c) => c.text === 'Hello ')).toBe(true);
      expect(chunks.some((c) => c.text === 'world')).toBe(true);
      expect(chunks[chunks.length - 1]).toEqual({
        text: '',
        done: true,
        model: 'auto',
      });
    });
  });

  describe('model-mapper for freellmapi', () => {
    it('uses the automatic router instead of pinning legacy or arbitrary models', () => {
      expect(mapModel('freellmapi', 'openai')).toBe('auto');
      expect(mapModel('freellmapi', 'pollinations/gemini-search')).toBe('auto');
      expect(mapModel('freellmapi', 'auto')).toBe('auto');
      expect(mapModel('freellmapi', 'fusion')).toBe('auto');
      expect(mapModel('freellmapi', 'gemini-3.8-flash')).toBe('auto');
      expect(mapModel('freellmapi', 'auto:fast')).toBe('auto:fast');
    });
  });

  describe('orchestrator routing', () => {
    it('routes explicitly to freellmapi with custom baseUrl and maps legacy model', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          model: 'auto',
          choices: [{ message: { content: 'Mind map ready' } }],
        }),
      });
      global.fetch = fetchMock as any;

      const res = await orchestrate(
        {
          systemPrompt: 'sys',
          userPrompt: 'Explain AI',
          model: 'openai',
        },
        {
          providerOverride: 'freellmapi',
          apiKeys: { freellmapi: 'freellmapi-abc' },
          baseUrls: { freellmapi: 'http://127.0.0.1:31415/v1' },
        }
      );

      expect(res.provider).toBe('freellmapi');
      expect(res.content).toBe('Mind map ready');
      expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:31415/v1/chat/completions');
      const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(sentBody.model).toBe('auto');
    });

    it('detects freellmapi- key prefix automatically in stream mode', async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"Streamed"}}]}\n\ndata: [DONE]\n\n')
          );
          controller.close();
        },
      });
      const fetchMock = jest.fn().mockResolvedValue({ ok: true, body: stream });
      global.fetch = fetchMock as any;

      const received: string[] = [];
      const res = await orchestrateStream(
        {
          systemPrompt: 'sys',
          userPrompt: 'hi',
          apiKey: 'freellmapi-prefix-key',
        },
        (chunk) => {
          if (chunk.text) received.push(chunk.text);
        }
      );

      expect(res.provider).toBe('freellmapi');
      expect(received.join('')).toBe('Streamed');
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer freellmapi-prefix-key');
    });
  });

  describe('ai-provider-helpers', () => {
    it('resolves active API key and metadata for freellmapi', () => {
      const meta = getProviderMeta('freellmapi');
      expect(meta.label).toBe('FreeLLMAPI');
      expect(meta.shortCode).toBe('FL');

      expect(
        resolveActiveProviderApiKey({
          provider: 'freellmapi',
          freellmapiApiKey: 'freellmapi-123',
          openrouterApiKey: 'sk-or-999',
        })
      ).toBe('freellmapi-123');
    });
  });
});
