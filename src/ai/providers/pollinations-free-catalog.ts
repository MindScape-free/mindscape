import type { AIRequest } from './types';

type CatalogEntry = {
  id: string; aliases?: string[]; category?: string; community?: boolean; paid_only?: boolean;
  pricing?: Record<string, unknown>; input_modalities?: string[]; output_modalities?: string[];
  supported_parameters?: string[]; supported_endpoints?: string[]; capabilities?: string[];
  context_length?: number; top_provider?: { max_completion_tokens?: number | null };
  health?: { status?: string; success_rate?: number | null };
};

function isZeroOrOmitted(value: unknown) {
  if (value === undefined || value === null) return true;
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number(value) === 0;
}

function isZero(value: unknown) {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number(value) === 0;
}

function tokenCost(pricing?: Record<string, unknown>) {
  const prompt = Number(pricing?.promptTextTokens ?? 0);
  const completion = Number(pricing?.completionTextTokens ?? 0);
  return (Number.isFinite(prompt) ? prompt : 0) + (Number.isFinite(completion) ? completion : 0);
}

/**
 * Selects a Pollinations model usable on Quest Pollen balance (`!paid_only`).
 * When `request.freeOnly` is true, strictly restricts to zero-cost / unbilled models.
 */
export function chooseFreePollinationsModel(
  catalog: CatalogEntry[],
  request: AIRequest,
  streaming: boolean,
  options?: { requireTools?: boolean },
) {
  const tokens = (request.maxTokens || (streaming ? 2048 : 8192));
  const contextNeeded = Math.ceil((request.systemPrompt.length + request.userPrompt.length) / 3) + tokens;
  const eligible = catalog.filter(model => {
    if (!model || typeof model.id !== 'string' || model.category !== 'text' || model.paid_only) return false;
    const hasExplicitZero = isZero(model.pricing?.promptTextTokens) && isZero(model.pricing?.completionTextTokens);
    const hasNoTokenPrice =
      model.pricing?.promptTextTokens === undefined &&
      model.pricing?.completionTextTokens === undefined &&
      isZeroOrOmitted(model.pricing?.promptImageTokens);
    if (request.freeOnly && !hasExplicitZero && !hasNoTokenPrice) return false;
    if (!model.input_modalities?.includes('text') || !model.output_modalities?.includes('text')) return false;
    if (request.images?.length && !model.input_modalities.includes('image')) return false;
    if (request.freeOnly && request.images?.length && !isZero(model.pricing?.promptImageTokens)) return false;
    if (!model.supported_endpoints?.includes('/v1/chat/completions')) return false;
    if (Array.isArray(model.supported_parameters)) {
      if (request.schema && !model.supported_parameters.includes('response_format')) return false;
      if (streaming && !model.supported_parameters.includes('stream')) return false;
      if (options?.requireTools && !model.supported_parameters.includes('tools')) return false;
    } else if (options?.requireTools) {
      return false;
    }
    if (typeof model.context_length === 'number' && model.context_length < contextNeeded) return false;
    if (model.top_provider?.max_completion_tokens && model.top_provider.max_completion_tokens < tokens) return false;
    if (model.health?.status === 'down') return false;
    return true;
  });
  const explicit = eligible.find(model => model.id === request.model || model.aliases?.includes(request.model || ''));
  if (explicit) return explicit.id;
  const score = (model: CatalogEntry) => {
    const cost = tokenCost(model.pricing);
    return (
      (cost === 0 ? 150 : Math.max(0, 80 - cost * 1e7))
      + (model.community ? 0 : 100)
      + (typeof model.context_length === 'number' ? 20 + Math.min(10, Math.floor(model.context_length / 100_000)) : 0)
      + (model.health?.status === 'healthy' ? 15 : 0)
      + (model.health?.success_rate ?? 90)
      + (model.capabilities?.includes('reasoning') ? request.capability === 'reasoning' || request.capability === 'coding' ? 6 : request.capability === 'fast' ? -6 : 0 : 0)
    );
  };
  return eligible.sort((a, b) => score(b) - score(a))[0]?.id;
}

let cached: { catalog: CatalogEntry[]; until: number } | undefined;

export async function discoverFreePollinationsModel(
  request: AIRequest,
  streaming = false,
  options?: { requireTools?: boolean },
) {
  request.signal?.throwIfAborted();
  if (!cached || cached.until < Date.now()) {
    const timeout = AbortSignal.timeout(Math.min(5000, request.timeout || 5000));
    const response = await fetch('https://gen.pollinations.ai/v1/models?category=text', {
      signal: request.signal ? AbortSignal.any([request.signal, timeout]) : timeout, cache: 'no-store', redirect: 'error',
    });
    if (!response.ok) throw new Error('Pollinations model catalog is unavailable.');
    const body = await response.json();
    if (!Array.isArray(body?.data)) throw new Error('Pollinations model catalog returned non-JSON model data.');
    cached = { catalog: body.data, until: Date.now() + 3 * 60_000 };
  }
  const model = chooseFreePollinationsModel(cached.catalog, request, streaming, options);
  if (!model) throw new Error('Pollinations has no verified zero-cost model for this task.');
  return model;
}
