/** Routes each request through the configured providers that can handle it. */
import type { AIRequest, AIResponse, AIStreamCallback, IAIProvider, OrchestratorOptions } from './types';
import { PollinationsAdapter } from './pollinations-adapter';
import { OpenRouterAdapter } from './openrouter-adapter';
import { NvidiaAdapter } from './nvidia-adapter';
import { FreeLlmApiAdapter } from './freellmapi-adapter';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { assertSafeFreeLlmBaseUrl } from '@/lib/ssrf-guard';
import { mapModel } from './model-mapper';
import { StructuredOutputError } from './post-processor';
import { withLegacyQuota, estimateLegacyTokens, LegacyQuotaError } from '@/lib/legacy-agent-quota';
import { reportMapGenerationEvent } from '@/lib/map-generation-progress-server';

const providers = {
  freellmapi: new FreeLlmApiAdapter(),
  openrouter: new OpenRouterAdapter(),
  nvidia: new NvidiaAdapter(),
  pollinations: new PollinationsAdapter(),
};
const names = ['freellmapi', 'openrouter', 'nvidia', 'pollinations'] as const;
type Name = typeof names[number];
const envKeys: Record<Name, string> = {
  freellmapi: 'FREELLMAPI_API_KEY', openrouter: 'OPENROUTER_API_KEY',
  nvidia: 'NVIDIA_API_KEY', pollinations: 'POLLINATIONS_API_KEY',
};

function buildRoutes(request: AIRequest, options: OrchestratorOptions, streaming: boolean) {
  const key = request.apiKey;
  const inferred = key?.startsWith('sk-or-') ? 'openrouter' : key?.startsWith('nvapi-') ? 'nvidia'
    : key?.startsWith('freellmapi-') ? 'freellmapi' : undefined;
  const preference = options.providerOverride || (key ? inferred || 'pollinations' : undefined);
  const sorted = [...names].sort((a, b) => Number(b === preference) - Number(a === preference));
  return sorted.flatMap(name => {
    // Only these adapters enforce a free model; trial credits and custom routers are not a guarantee.
    if (options.freeOnly && name !== 'openrouter' && name !== 'pollinations') return [];
    const adapter: IAIProvider = providers[name];
    const apiKey = (name === (inferred || preference) ? key : undefined) || options.apiKeys?.[name] || process.env[envKeys[name]];
    if (!apiKey?.trim() || (request.images?.length && name === 'nvidia')
      || (streaming && !adapter.generateStream) || (request.capability && !adapter.supports(request.capability))) return [];
    return [{ name, adapter, apiKey, ownModel: name === preference || (!preference && name === sorted[0]) ? request.model : undefined }];
  });
}

async function recordTelemetry(request: AIRequest, task: string, route: string, model: string, result?: AIResponse, error?: string, durationMs?: number) {
  try {
    await getSupabaseAdmin().from('ai_calls').insert({
      task_type: task, provider: result?.provider || route, model: result?.model || model,
      duration_ms: result?.latencyMs ?? durationMs ?? 0, was_error: !result, error_message: error || null,
      user_id: request.userId || null, repair_applied: result?.repairApplied || false, salvaged: result?.salvaged || false,
      metadata: { requestedModel: model }, created_at: new Date().toISOString(),
    });
  } catch {
    console.warn('[Orchestrator] AI telemetry unavailable.');
  }
}

function classify(error: unknown): string {
  const text = error instanceof Error ? error.message : '';
  if (error instanceof StructuredOutputError) return 'invalid_output';
  if (/non.json|protocol|endpoint is not openai.compatible|event.stream/i.test(text)) return 'provider_protocol';
  if (/timed? ?out|timeout|abort/i.test(text)) return 'timeout';
  if (/429|rate.limit|exhausted|balance|quota/i.test(text)) return 'quota';
  if (/401|403|authentication|api key/i.test(text)) return 'credentials';
  if (/no verified zero.cost model/i.test(text)) return 'no_free_model';
  return 'unavailable';
}

async function run(request: AIRequest, options: OrchestratorOptions, onChunk?: AIStreamCallback): Promise<AIResponse> {
  const routes = buildRoutes(request, options, Boolean(onChunk));
  const task = options.taskType || request.taskType || 'unknown';
  if (!routes.length) {
    if (options.freeOnly) throw new Error('No free video map model is available. Try again later.');
    throw new Error('No compatible AI provider is configured. Add one working API key in Profile > AI Lab. Image inputs need a vision-capable provider.');
  }
  // Remove forced 70s deadline for mind map generation; only apply explicit caller timeout/budget.
  const isMapGen = task === 'generate-mind-map' || task.startsWith('generate-mind-map-');
  const budgetMs = request.timeout || options.latencyBudget || (isMapGen ? undefined : 70_000);
  const deadline = budgetMs ? Date.now() + budgetMs : undefined;
  const failures: string[] = [];
  let invalidOutput: StructuredOutputError | undefined;

  for (const [index, route] of routes.entries()) {
    if (request.signal?.aborted) break;
    if (deadline !== undefined && deadline - Date.now() <= 500) break;
    const model = mapModel(route.name, route.ownModel);
    const started = Date.now();
    let emitted = false;
    try {
      // A custom router URL belongs only to FreeLLMAPI, never to a fallback provider.
      const candidateUrl = route.name === 'freellmapi'
        ? options.baseUrls?.freellmapi || (options.providerOverride === 'freellmapi' ? request.baseUrl : undefined) : undefined;
      const baseUrl = candidateUrl ? await assertSafeFreeLlmBaseUrl(candidateUrl) : undefined;
      let timeout: number | undefined;
      if (deadline !== undefined) {
        const providerTime = deadline - Date.now();
        if (providerTime <= 500) break;
        timeout = index < routes.length - 1 ? Math.ceil(providerTime * .62) : providerTime;
      }
      const input = { ...request, apiKey: route.apiKey, baseUrl, model, timeout, taskType: task, attempt: 0, freeOnly: options.freeOnly };
      console.log('[Orchestrator] Attempting ' + route.name + ': Task=' + task + ', Model=' + (model || 'auto'));
      reportMapGenerationEvent({
        kind: 'provider_start',
        provider: route.name,
        model: model || 'auto',
        message: `Trying ${route.name} (${model || 'auto'})`,
      });
      const call = async () => onChunk
        ? await route.adapter.generateStream!(input, chunk => {
          if (chunk.done) return;
          if (chunk.text || chunk.reasoning) emitted = true;
          onChunk(chunk);
        })
        : await route.adapter.generate(input);
      const result = await withLegacyQuota(options.verifiedUserId, task, estimateLegacyTokens(input.systemPrompt + input.userPrompt, input.maxTokens, input.images?.length), call, r => r.usage);
      if (!onChunk && request.schema && request.strict && (!result.content || !request.schema.safeParse(result.content).success)) {
        throw new StructuredOutputError('AI response did not match the required schema structure.', result.raw);
      }
      if (onChunk) {
        if (!result.raw?.trim()) throw new Error('Provider returned an empty response.');
        onChunk({ text: '', done: true, model: result.model });
      }
      reportMapGenerationEvent({
        kind: 'provider_success',
        provider: result.provider || route.name,
        model: result.model || model || 'auto',
        durationMs: result.latencyMs ?? Date.now() - started,
        message: `${result.provider || route.name} succeeded`,
      });
      void recordTelemetry(request, task, route.name, model || 'auto', result);
      return result;
    } catch (error) {
      if (error instanceof LegacyQuotaError) throw error;
      const reason = classify(error);
      if (error instanceof StructuredOutputError) invalidOutput = error;
      failures.push(reason);
      const durationMs = Date.now() - started;
      console.warn('[Orchestrator] ' + route.name + ' failed: ' + reason);
      reportMapGenerationEvent({
        kind: 'provider_failed',
        provider: route.name,
        model: model || 'auto',
        reason,
        durationMs,
        message: `${route.name} failed (${reason})`,
      });
      void recordTelemetry(request, task, route.name, model || 'auto', undefined, reason, durationMs);
      // Never append a second provider's answer after streaming part of the first.
      if (emitted) throw new Error('The response stopped before it finished. Try again.');
      if (request.signal?.aborted) break;
    }
  }

  if (invalidOutput) throw invalidOutput;
  if (failures.length && failures.every(reason => reason === 'quota')) {
    throw new Error('The available free providers reached their rate limit. Try again later or connect another provider in Profile > AI Lab.');
  }
  if (failures.length && failures.every(reason => reason === 'provider_protocol')) {
    throw new Error('The connected AI endpoint returned an unreadable response. Check its connection in Profile > AI Lab or connect a different provider.');
  }
  throw new Error('No connected AI provider completed this request. Check your API key and connection in Profile > AI Lab, or connect another compatible provider.');
}

export async function orchestrate(request: AIRequest, options: OrchestratorOptions = {}) {
  return run(request, options);
}

export async function orchestrateStream(request: AIRequest, onChunk: AIStreamCallback, options: OrchestratorOptions = {}) {
  return run(request, options, onChunk);
}
