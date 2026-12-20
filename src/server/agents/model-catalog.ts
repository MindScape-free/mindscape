import type { AIRequest } from '@/ai/providers/types';
import { AGENT_PROVIDERS, type AgentModelCatalog, type AgentProvider, type AutoAgentCategory } from '@/types/agents';

export type { AgentProvider } from '@/types/agents';
export type AgentCategory = AutoAgentCategory;
type AgentCatalog = AgentModelCatalog;

type Model = AgentCatalog['models'][number] & {
  aliases: string[]; parameters: string[]; image: boolean; context?: number; maxOutput?: number; health?: number;
};

// This is OpenRouter's published free-only routing endpoint, not a default concrete model.
const OPENROUTER_FREE_ROUTER = 'openrouter/free';
const ENDPOINTS: Record<AgentProvider, string> = {
  openrouter: 'https://openrouter.ai/api/v1/models',
  pollinations: 'https://gen.pollinations.ai/v1/models?category=text',
};
const TTL = 3 * 60_000;
const cache = new Map<AgentProvider, { models: Model[]; fetchedAt: number }>();
const pending = new Map<AgentProvider, Promise<{ models: Model[]; fetchedAt: number }>>();
const recentOutcomes = new Map<string, { at: number; ok: boolean }[]>();

export function isAgentProvider(value: unknown): value is AgentProvider {
  return typeof value === 'string' && AGENT_PROVIDERS.some(provider => provider === value);
}

export function getAgentProviderKey(provider: AgentProvider) {
  if (provider === 'openrouter') return process.env.OPENROUTER_API_KEY?.trim();
  return process.env.POLLINATIONS_QUEST_API_KEY?.trim() || process.env.POLLINATIONS_API_KEY?.trim();
}

function record(value: unknown): Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}
function zero(value: unknown): boolean {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number(value) === 0;
}

function isZeroPriceTable(pricing: Record<string, unknown>) {
  return Object.entries(pricing).every(([field, price]) => field === 'currency'
    ? typeof price === 'string' && ['usd', 'pollen'].includes(price.toLowerCase())
    : zero(price));
}

export function parseAgentModels(provider: AgentProvider, entries: unknown[]): Model[] {
  const models = new Map<string, Model>();
  for (const entry of entries) {
    const m = record(entry);
    const id = m.id;
    if (typeof id !== 'string' || !id || id !== id.trim() || m.available === false || m.deprecated === true) continue;
    const pricing = record(m.pricing);
    const health = record(m.health);
    if (health.status === 'down') continue;
    const parameters = strings(m.supported_parameters);
    const architecture = record(m.architecture);
    const topProvider = record(m.top_provider);
    let image = false;

    if (provider === 'openrouter') {
      // Free model variants are explicitly branded by OpenRouter. Missing/unknown prices fail closed.
      if (!id.endsWith(':free') || !zero(pricing.prompt) || !zero(pricing.completion)) continue;
      if (!isZeroPriceTable(pricing)) continue;
      if (!strings(architecture.input_modalities).includes('text') || !strings(architecture.output_modalities).includes('text')) continue;
      image = strings(architecture.input_modalities).includes('image') && zero(pricing.image);
    } else {
      // Nonzero prices can be paid with Quest Pollen. The gateway enforces no Paid Pollen via a verified Quest-only key.
      if (m.category !== 'text' || (m.paid_only !== false && m.paid_only !== undefined)) continue;
      if (!strings(m.input_modalities).includes('text') || !strings(m.output_modalities).includes('text')) continue;
      if (!strings(m.supported_endpoints).includes('/v1/chat/completions')) continue;
      image = strings(m.input_modalities).includes('image');
    }

    const providerRate = health.success_rate;
    const healthScore = typeof providerRate === 'number' && Number.isFinite(providerRate) && providerRate >= 0 && providerRate <= 100
      ? (providerRate > 1 ? providerRate / 100 : providerRate) : undefined;
    models.set(id, {
      id, name: typeof m.name === 'string' ? m.name : typeof m.title === 'string' ? m.title : id,
      aliases: strings(m.aliases), parameters, image, context: positiveNumber(m.context_length),
      maxOutput: positiveNumber(topProvider.max_completion_tokens), health: healthScore,
    });
  }
  return [...models.values()];
}

async function fetchCatalog(provider: AgentProvider, apiKey?: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(7000);
  const response = await fetch(ENDPOINTS[provider], {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!response.ok) throw new Error('Catalog unavailable');
  const body = record(await response.json());
  if (!Array.isArray(body.data)) throw new Error('Invalid catalog');
  return { models: parseAgentModels(provider, body.data), fetchedAt: Date.now() };
}

// Only public snapshots may enter this cache. Authenticated Pollinations lists
// can contain private models and vary by key, so they are fetched separately.
async function loadPublicCatalog(provider: AgentProvider, refresh = false) {
  const cached = cache.get(provider);
  if (cached && Date.now() - cached.fetchedAt < (refresh ? 15_000 : TTL)) return cached;
  const active = pending.get(provider);
  if (active) return active;

  const read = (async () => {
    try {
      const result = await fetchCatalog(provider);
      cache.set(provider, result);
      return result;
    } catch {
      // Never use a stale free-price verdict after its TTL, even during a provider outage.
      if (cached && Date.now() - cached.fetchedAt < TTL) return cached;
      throw new AgentRoutingError('Could not verify the provider’s current free model list. Try refreshing.');
    }
  })();
  pending.set(provider, read);
  try { return await read; }
  finally { if (pending.get(provider) === read) pending.delete(provider); }
}

function eligibleModels(models: Model[], provider: AgentProvider, category: AgentCategory, request?: AIRequest, streaming = false) {
  const budget = request?.maxTokens ?? (category === 'mindmap' ? 8192 : 2048);
  const estimatedInput = request ? Math.ceil((request.systemPrompt.length + request.userPrompt.length) / 3) : 0;
  return models.filter(model =>
    ((category !== 'mindmap' && !request?.schema) || model.parameters.includes('response_format') || model.parameters.includes('structured_outputs'))
    && (provider !== 'pollinations' || !streaming || model.parameters.includes('stream'))
    && (request?.temperature === undefined || model.parameters.includes('temperature'))
    && (!request?.images?.length || model.image)
    && (!request || !model.context || estimatedInput + budget <= model.context)
    && (!request || !model.maxOutput || budget <= model.maxOutput),
  );
}

export class AgentRoutingError extends Error {}

type Connection = { apiKey: string; allowedModels: Set<string> | null };

async function verifyConnection(provider: AgentProvider, signal?: AbortSignal, personalKey?: string): Promise<Connection> {
  const isPersonal = personalKey !== undefined;
  const apiKey = isPersonal ? personalKey.trim() : getAgentProviderKey(provider);
  if (!apiKey) throw new AgentRoutingError(provider === 'pollinations'
    ? (isPersonal
      ? 'Connect a personal Pollinations key in Profile → AI Lab before using this Agent.'
      : 'Configure a Quest-only Pollinations key to activate this Agent.')
    : 'This provider connection is not configured on the server.');
  if (provider === 'openrouter') return { apiKey, allowedModels: null };

  // Check on every Agent request, without generation. For server keys, a mixed balance can fall
  // back to Paid Pollen; only the provider's key-level Quest restriction enforces that boundary.
  let info: Record<string, unknown>;
  try {
    const timeout = AbortSignal.timeout(6500);
    const response = await fetch('https://gen.pollinations.ai/account/key', {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store', redirect: 'error',
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    if (response.status === 401 || response.status === 403) {
      throw new AgentRoutingError(isPersonal
        ? 'Pollinations rejected your personal API key. Check your key in Profile → AI Lab.'
        : 'Pollinations rejected the server key. Configure a valid Quest-only key.');
    }
    if (!response.ok) throw new Error('Key verification failed');
    info = record(await response.json());
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AgentRoutingError) throw error;
    throw new AgentRoutingError(isPersonal
      ? 'Could not verify your Pollinations key. No model request was sent.'
      : 'Could not verify the Pollinations key as Quest-only. No model request was sent.');
  }

  if (info.valid !== true) {
    throw new AgentRoutingError(isPersonal
      ? 'Pollinations did not verify your personal API key as valid.'
      : 'Pollinations did not verify the server key as valid.');
  }
  if (!isPersonal && info.questPollenOnly !== true) {
    throw new AgentRoutingError('This Pollinations Agent requires a verified Quest-only key. Paid Pollen is not allowed.');
  }

  const allowed = record(info.permissions).models;
  if (allowed != null && (!Array.isArray(allowed) || allowed.some(value => typeof value !== 'string'))) {
    throw new AgentRoutingError('Could not verify the Pollinations key’s model permissions. No model request was sent.');
  }
  return { apiKey, allowedModels: Array.isArray(allowed) ? new Set(strings(allowed)) : null };
}

function restrictToConnection(models: Model[], connection: Connection) {
  const allowed = connection.allowedModels;
  // Pollinations permissions can contain a model ID, alias, or an entire category.
  // Models have already been narrowed to text; the provider's authenticated list is authoritative.
  return !allowed || allowed.has('text') ? models
    : models.filter(model => allowed.has(model.id) || model.aliases.some(alias => allowed.has(alias)));
}

async function loadConnectedCatalog(provider: AgentProvider, connection: Connection, refresh = false, signal?: AbortSignal) {
  if (provider === 'openrouter') return loadPublicCatalog(provider, refresh);
  signal?.throwIfAborted();
  try {
    // Use the same verified key for discovery and generation; do not fall back to the public list.
    return await fetchCatalog(provider, connection.apiKey, signal);
  } catch {
    signal?.throwIfAborted();
    throw new AgentRoutingError('Could not load the models allowed by the Pollinations key. Try refreshing.');
  }
}

export async function readAgentModelCatalog(provider: AgentProvider, category: AgentCategory, refresh = false): Promise<AgentCatalog> {
  const connection = await verifyConnection(provider).then(value => ({ value, error: undefined }), error => ({
    value: null, error: error instanceof AgentRoutingError ? error.message : 'Could not verify the provider connection.',
  }));
  try {
    const snapshot = connection.value
      ? await loadConnectedCatalog(provider, connection.value, refresh)
      : await loadPublicCatalog(provider, refresh);
    const available = eligibleModels(snapshot.models, provider, category, undefined, category === 'chat');
    const models = connection.value ? restrictToConnection(available, connection.value) : available;
    return {
      models: models.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
      nativeAuto: provider === 'openrouter' && Boolean(connection.value) && models.length > 0,
      fetchedAt: new Date(snapshot.fetchedAt).toISOString(),
      error: connection.error,
    };
  } catch (error) {
    return { models: [], nativeAuto: false, fetchedAt: null, error: connection.error || (error instanceof AgentRoutingError ? error.message : 'Could not verify the provider\'s model list.') };
  }
}

function outcomeKey(provider: AgentProvider, category: AgentCategory, model: string) {
  return `${provider}:${category}:${model}`;
}
function modelScore(provider: AgentProvider, category: AgentCategory, model: Model) {
  const recent = recentOutcomes.get(outcomeKey(provider, category, model.id))?.filter(x => Date.now() - x.at < 30 * 60_000) ?? [];
  const observed = recent.length >= 3 ? recent.filter(x => x.ok).length / recent.length : undefined;
  return observed != null && model.health != null ? (observed * 2 + model.health) / 3 : observed ?? model.health ?? 0.7;
}
export function recordAgentModelOutcome(provider: AgentProvider, category: AgentCategory, model: string, ok: boolean) {
  const key = outcomeKey(provider, category, model);
  const history = recentOutcomes.get(key) ?? [];
  recentOutcomes.delete(key);
  recentOutcomes.set(key, [...history.slice(-11), { at: Date.now(), ok }]);
  if (recentOutcomes.size > 128) {
    const oldest = recentOutcomes.keys().next().value;
    if (oldest) recentOutcomes.delete(oldest);
  }
}

export async function chooseAgentModel(provider: AgentProvider, category: AgentCategory, request: AIRequest, streaming: boolean, personalKey?: string) {
  const connection = await verifyConnection(provider, request.signal, personalKey);
  const snapshot = await loadConnectedCatalog(provider, connection, false, request.signal);
  const candidates = restrictToConnection(eligibleModels(snapshot.models, provider, category, request, streaming), connection);
  if (!candidates.length) throw new AgentRoutingError(provider === 'pollinations'
    ? 'No Quest-eligible Pollinations model permitted by this key supports the request.'
    : 'This provider has no verified free model that supports this request.');
  // The provider guarantees this route stays in its free pool and filters capabilities per request.
  if (provider === 'openrouter') return { model: OPENROUTER_FREE_ROUTER, apiKey: connection.apiKey };
  candidates.sort((a, b) => modelScore(provider, category, b) - modelScore(provider, category, a) || a.id.localeCompare(b.id));
  return { model: candidates[0].id, apiKey: connection.apiKey };
}
