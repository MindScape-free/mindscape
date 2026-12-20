export const mapGenerationStages = {
  opening: ['Opening Canvas', 'Getting your workspace ready.'],
  preparing: ['Preparing your request', 'Checking the map settings and input.'],
  cache: ['Checking for a matching map', 'Looking for a result that can be reused.'],
  search: ['Looking up sources', 'Finding relevant web sources for this topic.'],
  link: ['Reading your link', 'Looking for usable content at the source.'],
  transcript: ['Checking the video transcript', 'Looking for a transcript or useful video details.'],
  document: ['Finding key ideas in your document', 'Extracting concepts from the document text.'],
  drafting: ['Generating your mind map', 'Waiting for the AI to return the map structure.'],
  formatting: ['Preparing the map for Canvas', 'Organizing the returned branches and cards.'],
  saving: ['Saving the updated map', 'Writing the changes to your Library.'],
} as const;

export type MapGenerationStage = keyof typeof mapGenerationStages;

const providerLabels: Record<string, string> = {
  pollinations: 'Pollinations', openrouter: 'OpenRouter', nvidia: 'NVIDIA', freellmapi: 'FreeLLMAPI',
};

export type MapGenerationSource =
  | { kind: 'provider'; provider: string; model?: string }
  | { kind: 'cache' }
  | { kind: 'unknown' };

export function generationProviderLabel(provider?: string) {
  return provider && Object.hasOwn(providerLabels, provider) ? providerLabels[provider] : undefined;
}

export function generationModelLabel(value?: string) {
  const model = typeof value === 'string' ? value.trim() : undefined;
  if (!model || model.includes('://') || !/^[a-z0-9][a-z0-9._:/-]{0,119}$/i.test(model) ||
    /^(?:auto|free|default|unknown|openrouter[/](?:auto|free))$/i.test(model) ||
    /^(?:sk|pk|nvapi|key|token)[_-]/i.test(model)) return undefined;
  return model;
}

export function describeMapGenerationSource(source: MapGenerationSource) {
  if (source.kind === 'cache') return 'Reused cached map · No new model call';
  if (source.kind === 'unknown') return 'Generation source not recorded';
  return `Generated with ${generationProviderLabel(source.provider) || 'AI'} · ${generationModelLabel(source.model) || 'Model not reported'}`;
}

export type MapGenerationLogEvent = {
  id: string;
  timestamp: number;
  kind: 'stage' | 'provider_start' | 'provider_failed' | 'provider_success' | 'cache_hit';
  message: string;
  stage?: MapGenerationStage;
  provider?: string;
  model?: string;
  reason?: string;
  durationMs?: number;
};

export type MapGenerationPartialBranch = {
  name: string;
  categoryCount: number;
  conceptCount: number;
};

export type MapGenerationPartialPreviewConcept = {
  id: string;
  name: string;
  description: string;
  icon?: string;
};

export type MapGenerationPartialPreviewCategory = {
  id: string;
  name: string;
  icon: string;
  insight?: string;
  subCategories: MapGenerationPartialPreviewConcept[];
};

export type MapGenerationPartialPreviewBranch = {
  id: string;
  name: string;
  icon: string;
  insight?: string;
  categories: MapGenerationPartialPreviewCategory[];
};

export type MapGenerationPartialPreviewMap = {
  topic: string;
  shortTitle?: string;
  icon: string;
  subTopics: MapGenerationPartialPreviewBranch[];
};

export type MapGenerationPartial = {
  shortTitle?: string;
  branches: MapGenerationPartialBranch[];
  totalConcepts: number;
  previewMap?: MapGenerationPartialPreviewMap;
};

const LOG_KINDS = new Set(['stage', 'provider_start', 'provider_failed', 'provider_success', 'cache_hit']);

export function isMapGenerationStage(value: unknown): value is MapGenerationStage {
  return typeof value === 'string' && Object.hasOwn(mapGenerationStages, value);
}

export function isMapGenerationLogEvent(value: unknown): value is MapGenerationLogEvent {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.timestamp === 'number' &&
    typeof v.kind === 'string' &&
    LOG_KINDS.has(v.kind) &&
    typeof v.message === 'string'
  );
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isLabel = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const isOptionalText = (value: unknown) => value === undefined || typeof value === 'string';
const isCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isNamedNode = (value: unknown): value is Record<string, unknown> =>
  isObject(value) && isLabel(value.id) && isLabel(value.name);

function isPreviewMap(value: unknown): boolean {
  return isObject(value) && isLabel(value.topic) && isLabel(value.icon) &&
    isOptionalText(value.shortTitle) && Array.isArray(value.subTopics) &&
    value.subTopics.every(branch =>
      isNamedNode(branch) && isLabel(branch.icon) && isOptionalText(branch.insight) &&
      Array.isArray(branch.categories) && branch.categories.every(category =>
        isNamedNode(category) && isLabel(category.icon) && isOptionalText(category.insight) &&
        Array.isArray(category.subCategories) && category.subCategories.every(concept =>
          isNamedNode(concept) && typeof concept.description === 'string' && isOptionalText(concept.icon)
        )
      )
    );
}

export function isMapGenerationPartial(value: unknown): value is MapGenerationPartial {
  return isObject(value) && isOptionalText(value.shortTitle) && isCount(value.totalConcepts) &&
    Array.isArray(value.branches) && value.branches.every(branch =>
      isObject(branch) && isLabel(branch.name) && isCount(branch.categoryCount) && isCount(branch.conceptCount)
    ) && (value.previewMap === undefined || isPreviewMap(value.previewMap));
}
