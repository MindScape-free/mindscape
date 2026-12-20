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

export interface AgentRecord {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  systemPrompt: string;
  modelId: string | null;
  model?: Pick<ModelRecord, 'id' | 'name' | 'model' | 'provider' | 'type' | 'isActive'> | null;
  category: AgentCategory;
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
  modelId?: string | null;
  category?: AgentCategory;
  isActive?: boolean;
  metadata?: Record<string, unknown>;
}
