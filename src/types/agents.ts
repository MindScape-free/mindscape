export type ModelType = 'text' | 'image' | 'embedding' | 'audio';

export const MODEL_TYPES: ModelType[] = ['text', 'image', 'embedding', 'audio'];

export const MODEL_PROVIDERS = [
  'openai-compatible',
  'openrouter',
  'pollinations',
  'freellmapi',
  'cloudflare',
  'nvidia',
  'custom',
] as const;

export type ModelProvider = (typeof MODEL_PROVIDERS)[number] | string;

export interface ModelRecord {
  id: string;
  name: string;
  model: string;
  icon?: string;
  description?: string;
  url: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  provider: ModelProvider;
  type: ModelType;
  isActive: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ModelInput {
  name: string;
  model: string;
  icon?: string;
  description?: string;
  url?: string;
  apiKey?: string;
  provider?: ModelProvider;
  type?: ModelType;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}

export const AGENT_CATEGORIES = [
  'general',
  'chat',
  'mindmap',
  'quiz',
  'summary',
  'tutor',
  'image_studio',
  'research',
] as const;

export type AgentCategory = (typeof AGENT_CATEGORIES)[number] | string;


export const AGENT_AUTO_CATEGORIES = ['chat', 'mindmap'] as const;
export type AutoAgentCategory = (typeof AGENT_AUTO_CATEGORIES)[number];

export const AGENT_PROVIDERS = ['openrouter', 'pollinations'] as const;
export type AgentProvider = (typeof AGENT_PROVIDERS)[number];

export interface AgentModelCatalog {
  models: { id: string; name: string }[];
  nativeAuto: boolean;
  fetchedAt: string | null;
  error?: string;
}

export interface AgentRecord {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  systemPrompt: string;
  temperature?: number | null;
  modelId: string | null;
  provider: AgentProvider | null;
  model?: Pick<ModelRecord, 'id' | 'name' | 'model' | 'provider' | 'type' | 'isActive'> | null;
  category: AgentCategory;
  categories?: AutoAgentCategory[];
  isActive: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface AgentInput {
  name: string;
  icon?: string;
  description?: string;
  systemPrompt?: string;
  temperature?: number | null;
  modelId?: string | null;
  provider?: AgentProvider | null;
  category?: AgentCategory;
  categories?: AutoAgentCategory[];
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}

export function readAgentCategories(category: unknown, metadataCategories?: unknown): AutoAgentCategory[] {
  const result = new Set<AutoAgentCategory>();
  if (Array.isArray(metadataCategories)) {
    for (const item of metadataCategories) {
      if (AGENT_AUTO_CATEGORIES.includes(item as AutoAgentCategory)) {
        result.add(item as AutoAgentCategory);
      }
    }
  }
  if (!result.size && typeof category === 'string' && AGENT_AUTO_CATEGORIES.includes(category as AutoAgentCategory)) {
    result.add(category as AutoAgentCategory);
  }
  return [...result];
}

/** null keeps the provider's existing sampling default. Zero is explicitly supported. */
export function readAgentTemperature(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}
