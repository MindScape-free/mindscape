import type { AIRequest } from './types';

type CatalogEntry = {
  id: string; aliases?: string[]; category?: string; community?: boolean; paid_only?: boolean;
  pricing?: Record<string, unknown>; input_modalities?: string[]; output_modalities?: string[];
  supported_parameters?: string[]; supported_endpoints?: string[]; capabilities?: string[];
  context_length?: number; top_provider?: { max_completion_tokens?: number | null };
  health?: { status?: string; success_rate?: number | null };
};

function isZero(value: unknown) {
  return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number(value) === 0;
}

/** Quota-funded paid models are still paid. Only route to explicit zero price. */
export function chooseFreePollinationsModel(catalog: CatalogEntry[], request: AIRequest, streaming: boolean) {
  const tokens = (request.maxTokens || (streaming ? 2048 : 8192));
  const contextNeeded = Math.ceil((request.systemPrompt.length + request.userPrompt.length) / 3) + tokens;
  const eligible = catalog.filter(model =>
    model && typeof model.id === 'string' && model.category === 'text' && !model.community && !model.paid_only
    && isZero(model.pricing?.promptTextTokens) && isZero(model.pricing?.completionTextTokens)
    && model.input_modalities?.includes('text') && model.output_modalities?.includes('text')
    && (!request.images?.length || (model.input_modalities.includes('image') && isZero(model.pricing?.promptImageTokens)))
    && model.supported_endpoints?.includes('/v1/chat/completions')
    && (!request.schema || model.supported_parameters?.includes('response_format'))
    && (!streaming || model.supported_parameters?.includes('stream'))
    && (model.context_length || 0) >= contextNeeded
    && (!model.top_provider?.max_completion_tokens || model.top_provider.max_completion_tokens >= tokens)
    && model.health?.status !== 'down');
  const explicit = eligible.find(model => model.id === request.model || model.aliases?.includes(request.model || ''));
  if (explicit) return explicit.id;
  const score = (model: CatalogEntry) => (model.health?.success_rate ?? 90)
    + (model.capabilities?.includes('reasoning') ? request.capability === 'reasoning' || request.capability === 'coding' ? 6 : request.capability === 'fast' ? -6 : 0 : 0);
  return eligible.sort((a, b) => score(b) - score(a))[0]?.id;
}

let cached: { catalog: CatalogEntry[]; until: number } | undefined;

export async function discoverFreePollinationsModel(request: AIRequest, streaming = false) {
  if (!cached || cached.until < Date.now()) {
    const response = await fetch('https://gen.pollinations.ai/v1/models?source=official&category=text', {
      signal: AbortSignal.timeout(Math.min(3000, request.timeout || 3000)), cache: 'no-store', redirect: 'error',
    });
    if (!response.ok) throw new Error('Pollinations model catalog is unavailable.');
    const body = await response.json();
    if (!Array.isArray(body?.data)) throw new Error('Pollinations model catalog returned non-JSON model data.');
    cached = { catalog: body.data, until: Date.now() + 3 * 60_000 };
  }
  const model = chooseFreePollinationsModel(cached.catalog, request, streaming);
  if (!model) throw new Error('Pollinations has no verified zero-cost model for this task.');
  return model;
}
