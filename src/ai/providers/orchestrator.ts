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
import { getMapGenerationSignal, reportMapGenerationEvent } from '@/lib/map-generation-progress-server';
import { getAgentExecution } from '@/server/agents/agent-execution';
import { AgentRoutingError, chooseAgentModel, recordAgentModelOutcome, type AgentProvider } from '@/server/agents/model-catalog';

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

function buildRoutes(request: AIRequest, options: OrchestratorOptions, streaming: boolean, lockedProvider?: AgentProvider) {
  const key = request.apiKey;
  const inferred = key?.startsWith('sk-or-') ? 'openrouter' : key?.startsWith('nvapi-') ? 'nvidia'
    : key?.startsWith('freellmapi-') ? 'freellmapi' : undefined;
  const preference = options.providerOverride || (key ? inferred || 'pollinations' : undefined);
  const sorted = [...names].sort((a, b) => Number(b === preference) - Number(a === preference));
  return sorted.flatMap(name => {
    if (lockedProvider && name !== lockedProvider) return [];
    // Only these adapters enforce a free model; trial credits and custom routers are not a guarantee.
    if (options.freeOnly && name !== 'openrouter' && name !== 'pollinations') return [];
    const adapter: IAIProvider = providers[name];
    const apiKey = lockedProvider ? request.apiKey
      : (name === (inferred || preference) ? key : undefined) || options.apiKeys?.[name] || process.env[envKeys[name]];
    if (!apiKey?.trim() || (request.images?.length && name === 'nvidia')
      || (streaming && !adapter.generateStream) || (request.capability && !adapter.supports(request.capability))) return [];
    return [{ name, adapter, apiKey, ownModel: name === preference || (!preference && name === sorted[0]) ? request.model : undefined }];
  });
}

async function recordTelemetry(request: AIRequest, task: string, route: string, model: string, result?: AIResponse, error?: string, durationMs?: number) {
  try {
    const { error: writeError } = await getSupabaseAdmin().from('ai_calls').insert({
      task_type: task, provider: result?.provider || route, model: result?.model || model,
      duration_ms: result?.latencyMs ?? durationMs ?? 0, was_error: !result, error_message: error || null,
      user_id: request.userId || null, repair_applied: result?.repairApplied || false, salvaged: result?.salvaged || false,
      metadata: { requestedModel: model }, created_at: new Date().toISOString(),
    }).abortSignal(AbortSignal.timeout(3000));
    if (writeError) console.warn('[Orchestrator] AI telemetry unavailable.');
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

async function runPersonalAgent(
  agent: NonNullable<ReturnType<typeof getAgentExecution>>,
  request: AIRequest,
  options: OrchestratorOptions,
  onChunk?: AIStreamCallback,
): Promise<AIResponse> {
  const personal = agent.personalConnection;
  if (!personal?.apiKey.trim()) throw new AgentRoutingError('Connect a personal provider key in Profile → AI Lab before using an agent.');
  request.signal?.throwIfAborted();
  const task = options.taskType || request.taskType || 'unknown';
  const budget = request.timeout || options.latencyBudget || (agent.category === 'mindmap' ? 150_000 : 70_000);
  const deadline = Date.now() + budget;
  const timeoutSignal = AbortSignal.timeout(budget);
  const signal = request.signal ? AbortSignal.any([request.signal, timeoutSignal]) : timeoutSignal;
  const input: AIRequest = {
    ...request, apiKey: undefined, baseUrl: undefined, model: undefined, exactModel: true, temperature: agent.temperature,
    systemPrompt: agent.style ? `${request.systemPrompt}\n\nTeaching style (apply only where compatible with the response requirements above):\n${agent.style}` : request.systemPrompt,
    signal, taskType: task, attempt: 0,
  };
  const prepare = async (provider: Name, key?: string, baseUrl?: string) => {
    if (provider === 'nvidia' && input.images?.length) {
      throw new AgentRoutingError('The selected NVIDIA connection does not accept images. Choose a vision-capable provider in AI Lab.');
    }
    if (provider === 'pollinations' || provider === 'openrouter') {
      const route = await chooseAgentModel(provider, agent.category, input, Boolean(onChunk), key);
      return { provider, ...route, baseUrl: undefined };
    }
    if (!key || (provider === 'freellmapi' && !baseUrl)) {
      throw new AgentRoutingError('Complete your personal provider setup in Profile → AI Lab before using this agent.');
    }
    return { provider, apiKey: key, baseUrl: baseUrl ? await assertSafeFreeLlmBaseUrl(baseUrl) : undefined,
      model: provider === 'freellmapi' ? 'auto' : undefined };
  };
  let primary: Awaited<ReturnType<typeof prepare>>;
  try {
    primary = await prepare(personal.provider, personal.apiKey, personal.baseUrl);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AgentRoutingError) throw error;
    throw new AgentRoutingError('Check your personal provider connection in Profile → AI Lab.');
  }

  let emitted = false;
  let attemptedPrimary = false;
  const attempt = async (route: typeof primary, backup: boolean) => {
    signal.throwIfAborted();
    const available = deadline - Date.now();
    if (available <= 500) throw new AgentRoutingError('There is not enough time left to complete the agent request.');
    const maxTime = backup ? available : Math.min(available, Math.max(500, Math.floor(available * 0.65)));
    const attemptSignal = AbortSignal.any([signal, AbortSignal.timeout(maxTime)]);
    const req: AIRequest = { ...input, signal: attemptSignal, timeout: maxTime, model: route.model, apiKey: route.apiKey,
      baseUrl: route.baseUrl, freeOnly: route.provider === 'pollinations' || route.provider === 'openrouter' };
    const adapter = providers[route.provider];
    const started = Date.now();
    const model = route.model || 'auto';
    reportMapGenerationEvent({ kind: 'provider_start', provider: route.provider, model,
      message: backup ? 'Trying MindScape’s Quest-only Pollinations backup' : `Trying your ${route.provider} connection` });
    try {
      if (!backup) attemptedPrimary = true;
      const result = onChunk
        ? await adapter.generateStream!(req, chunk => {
          if (chunk.done || (!chunk.text && !chunk.reasoning)) return;
          emitted = true;
          onChunk(chunk);
        })
        : await adapter.generate(req);
      attemptSignal.throwIfAborted();
      if (!result.raw?.trim()) throw new Error('Provider returned an empty response.');
      if (!onChunk && req.schema && req.strict && !req.schema.safeParse(result.content).success) {
        throw new StructuredOutputError('AI response did not match the required schema structure.', result.raw);
      }
      if (onChunk) onChunk({ text: '', done: true, model: result.model });
      if (backup && route.model) recordAgentModelOutcome('pollinations', agent.category, route.model, true);
      reportMapGenerationEvent({ kind: 'provider_success', provider: result.provider, model: result.model,
        durationMs: result.latencyMs, message: backup ? 'Quest-only Pollinations backup succeeded' : 'Your provider succeeded' });
      const telemetry = recordTelemetry(input, task, route.provider, model, result);
      if (agent.category === 'mindmap') await telemetry;
      else void telemetry;
      return result;
    } catch (error) {
      request.signal?.throwIfAborted();
      const reason = classify(error);
      if (backup && route.model && !signal.aborted && !['quota', 'credentials'].includes(reason)) {
        recordAgentModelOutcome('pollinations', agent.category, route.model, false);
      }
      const durationMs = Date.now() - started;
      reportMapGenerationEvent({ kind: 'provider_failed', provider: route.provider, model, durationMs, reason,
        message: backup ? 'Quest-only Pollinations backup failed' : 'Your provider did not complete the request' });
      void recordTelemetry(input, task, route.provider, model, undefined, reason, durationMs);
      throw error;
    }
  };

  return withLegacyQuota(options.verifiedUserId, task,
    estimateLegacyTokens(input.systemPrompt + input.userPrompt, input.maxTokens, input.images?.length),
    async () => {
      try {
        return await attempt(primary, false);
      } catch (error) {
        signal.throwIfAborted();
        if (!attemptedPrimary) throw error;
        if (emitted) throw new AgentRoutingError('Your provider stopped after the answer started. Retry to start a new response.');
        // A provider safety refusal is not an outage, and should not be retried with another provider.
        if (error instanceof Error && /moderation|content.filter|safety policy|blocked content/i.test(error.message)) {
          throw new AgentRoutingError('Your provider declined this request. No backup was attempted.');
        }
      }
      try {
        const backup = await prepare('pollinations');
        return await attempt(backup, true);
      } catch {
        signal.throwIfAborted();
        if (emitted) throw new AgentRoutingError('The Quest-only backup stopped after the answer started. Try again.');
        throw new AgentRoutingError('Your provider failed and the Quest-only Pollinations backup was unavailable. Paid Pollen was not used.');
      }
    }, result => result.usage);
}

async function run(request: AIRequest, options: OrchestratorOptions, onChunk?: AIStreamCallback): Promise<AIResponse> {
  const mapSignal = getMapGenerationSignal();
  if (mapSignal) request = { ...request, signal: request.signal ? AbortSignal.any([mapSignal, request.signal]) : mapSignal };
  request.signal?.throwIfAborted();
  const task = options.taskType || request.taskType || 'unknown';
  const isMapGen = task === 'generate-mind-map' || task.startsWith('generate-mind-map-') || task === 'generate-mindmap-website';
  if (isMapGen) {
    // Both progressive and non-streamed calls must be attributed to the
    // authenticated account, even when the optional legacy ledger is disabled.
    const verifiedUserId = await (await import('@/lib/require-auth')).requireAuth();
    options = { ...options, verifiedUserId };
    request = { ...request, userId: verifiedUserId };
  }
  request.signal?.throwIfAborted();
  const agent = getAgentExecution();
  if (agent) {
    if (agent.started) throw new AgentRoutingError('The selected Agent already attempted this request. Retry to start a new run.');
    request.signal?.throwIfAborted();
    if (agent.personalConnection !== undefined) {
      agent.started = true;
      return runPersonalAgent(agent, request, options, onChunk);
    }
    const agentRequest: AIRequest = {
      ...request,
      apiKey: undefined, baseUrl: undefined, model: undefined, exactModel: true, temperature: agent.temperature, freeOnly: true,
      systemPrompt: agent.style ? `${request.systemPrompt}\n\nTeaching style (apply only where compatible with the response requirements above):\n${agent.style}` : request.systemPrompt,
    };
    const { model, apiKey } = await chooseAgentModel(agent.provider, agent.category, agentRequest, Boolean(onChunk));
    request.signal?.throwIfAborted();
    if (agent.started) throw new AgentRoutingError('The selected Agent already attempted this request. Retry to start a new run.');
    agent.started = true;
    request = { ...agentRequest, model, apiKey };
    options = { ...options, freeOnly: true, providerOverride: agent.provider, apiKeys: undefined, baseUrls: undefined };
  }

  const routes = buildRoutes(request, options, Boolean(onChunk), agent?.provider);
  if (!routes.length) {
    if (agent) throw new AgentRoutingError('The selected Agent’s provider connection is unavailable.');
    if (options.freeOnly) throw new Error('No free video map model is available. Try again later.');
    throw new Error('No compatible AI provider is configured. Add one working API key in Profile > AI Lab. Image inputs need a vision-capable provider.');
  }
  // Remove forced 70s deadline for mind map generation; only apply explicit caller timeout/budget.
  const budgetMs = request.timeout || options.latencyBudget || (isMapGen ? undefined : 70_000);
  const deadline = budgetMs ? Date.now() + budgetMs : undefined;
  const failures: string[] = [];
  let invalidOutput: StructuredOutputError | undefined;

  for (const [index, route] of routes.entries()) {
    request.signal?.throwIfAborted();
    if (deadline !== undefined && deadline - Date.now() <= 500) break;
    const model = agent ? route.ownModel : mapModel(route.name, route.ownModel);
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
      request.signal?.throwIfAborted();
      const input = { ...request, apiKey: route.apiKey, baseUrl, model, timeout, taskType: task, attempt: 0, freeOnly: options.freeOnly };
      console.log('[Orchestrator] Attempting ' + route.name + ': Task=' + task + ', Model=' + (model || 'auto'));
      reportMapGenerationEvent({
        kind: 'provider_start',
        provider: route.name,
        model: model || 'auto',
        message: `Trying ${route.name} (${model || 'auto'})`,
      });
      const call = async () => {
        request.signal?.throwIfAborted();
        return onChunk
        ? await route.adapter.generateStream!(input, chunk => {
          if (chunk.done) return;
          if (chunk.text || chunk.reasoning) emitted = true;
          onChunk(chunk);
        })
        : await route.adapter.generate(input);
      };
      const result = await withLegacyQuota(options.verifiedUserId, task, estimateLegacyTokens(input.systemPrompt + input.userPrompt, input.maxTokens, input.images?.length), call, r => r.usage);
      request.signal?.throwIfAborted();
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
      if (agent && model) recordAgentModelOutcome(agent.provider, agent.category, model, true);
      const telemetry = recordTelemetry(request, task, route.name, model || 'auto', result);
      if (isMapGen) await telemetry;
      else void telemetry;
      return result;
    } catch (error) {
      request.signal?.throwIfAborted();
      if (error instanceof LegacyQuotaError) throw error;
      const reason = classify(error);
      if (error instanceof StructuredOutputError) invalidOutput = error;
      failures.push(reason);
      if (agent && model && !request.signal?.aborted && !['quota', 'credentials'].includes(reason)) {
        recordAgentModelOutcome(agent.provider, agent.category, model, false);
      }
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
      if (emitted) {
        if (agent) throw new AgentRoutingError('The selected Agent stopped before finishing. Retry to start a new response.');
        throw new Error('The response stopped before it finished. Try again.');
      }
      request.signal?.throwIfAborted();
    }
  }

  if (agent) {
    const reason = failures[0];
    if (reason === 'quota') throw new AgentRoutingError(agent.provider === 'pollinations'
      ? 'The Pollinations Quest balance or rate limit blocked this request. Paid Pollen was not used.'
      : 'The selected provider’s free quota is unavailable. Retry later or choose another Agent.');
    if (reason === 'credentials') throw new AgentRoutingError('The selected Agent’s provider connection could not authenticate.');
    if (reason === 'invalid_output') throw new AgentRoutingError('The selected Agent did not return a valid result. Retry or choose another Agent.');
    throw new AgentRoutingError('The selected Agent’s provider could not complete this request. Retry or choose another Agent.');
  }
  if (invalidOutput) throw invalidOutput;
  if (failures.length && failures.every(reason => reason === 'quota')) {
    throw new Error('The available free providers reached their rate limit. Try again later or connect another provider in Profile > AI Lab.');
  }
  if (failures.length && failures.every(reason => reason === 'provider_protocol')) {
    throw new Error('The connected AI endpoint returned an unreadable response. Check its connection in Profile > AI Lab or connect a different provider.');
  }
  if (failures.length && failures.every(reason => reason === 'credentials')) {
    throw new Error('The connected AI provider rejected your API key (401/403). Check or replace it in Profile > AI Lab.');
  }
  if (failures.length && failures.every(reason => reason === 'timeout')) {
    throw new Error('The connected AI provider timed out. Please try again or switch providers.');
  }
  if (failures.length && failures.every(reason => reason === 'no_free_model')) {
    throw new Error('Pollinations has no verified zero-cost model available right now. Switch providers or pick a persona agent.');
  }
  throw new Error('No connected AI provider completed this request. Check your API key and connection in Profile > AI Lab, or connect another compatible provider.');
}

export async function orchestrate(request: AIRequest, options: OrchestratorOptions = {}) {
  return run(request, options);
}

export async function orchestrateStream(request: AIRequest, onChunk: AIStreamCallback, options: OrchestratorOptions = {}) {
  return run(request, options, onChunk);
}
