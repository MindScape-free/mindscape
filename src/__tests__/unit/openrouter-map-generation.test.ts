/** @jest-environment node */
import { z } from 'zod';
import { OpenRouterAdapter } from '@/ai/providers/openrouter-adapter';
import { orchestrate } from '@/ai/providers/orchestrator';

jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => ({ from: () => ({ insert: jest.fn().mockResolvedValue({ error: null }) }) }),
}));

const request = {
  apiKey: 'sk-or-test',
  taskType: 'generate-mind-map',
  systemPrompt: 'Return JSON.',
  userPrompt: 'Create a map.',
  schema: z.object({ subTopics: z.array(z.object({ name: z.string() })).min(2) }),
  strict: true,
  timeout: 5000,
};
const full = { subTopics: [{ name: 'A' }, { name: 'B' }] };
const reply = (value: unknown, finish = 'stop') => Response.json({
  model: 'nvidia/nemotron-3.5-super-vl:free',
  choices: [{ message: { content: JSON.stringify(value) }, finish_reason: finish }],
});

describe('OpenRouter production map routing', () => {
  afterEach(() => jest.restoreAllMocks());

  it('passes the map task through the dispatcher route and starts with the verified free model', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce(reply(full));
    const result = await orchestrate({ ...request, taskType: undefined }, {
      taskType: 'generate-mind-map', providerOverride: 'openrouter',
    });
    expect(result.content).toEqual(full);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({
      model: 'nvidia/nemotron-3.5-super-vl:free',
      reasoning: { effort: 'none', exclude: true },
      response_format: { type: 'json_object' },
      provider: { require_parameters: true },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['length', 'stop'])('retries truncated or incomplete branches once on the free router (%s)', async finish => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(reply({ subTopics: [{ name: 'A' }] }, finish))
      .mockResolvedValueOnce(reply(full));
    expect((await new OpenRouterAdapter().generate(request)).content).toEqual(full);
    expect(fetchMock.mock.calls.map(call => JSON.parse(String(call[1]?.body)).model))
      .toEqual(['nvidia/nemotron-3.5-super-vl:free', 'openrouter/free']);
  });

  it('does not retry account-wide authentication or quota failures', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 429 }));
    await expect(new OpenRouterAdapter().generate(request)).rejects.toThrow(/429/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not reroute other structured tasks or image requests to the text map model', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(reply(full)).mockResolvedValueOnce(reply(full));
    const adapter = new OpenRouterAdapter();
    await adapter.generate({ ...request, taskType: 'unknown' });
    await adapter.generate({ ...request, images: [{ inlineData: { mimeType: 'image/png', data: 'test' } }] });
    expect(fetchMock.mock.calls.map(call => JSON.parse(String(call[1]?.body)).model))
      .toEqual(['openrouter/free', 'openrouter/free']);
  });
});
