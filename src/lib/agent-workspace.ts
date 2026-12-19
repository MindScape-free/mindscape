import {
  DEFAULT_ASPECT_RATIOS,
  DEFAULT_COLOR_PALETTES,
  DEFAULT_COMPOSITIONS,
  DEFAULT_IMAGE_STYLES,
  DEFAULT_LIGHTING,
  DEFAULT_MOODS,
  DEFAULT_QUICK_CHIPS,
  type AspectRatioOption,
  type ImageStyleOption,
  type QuickChipOption,
} from '@/lib/image-agent-config';

export type AgentCapability = 'image_studio';
export type AgentStatus = 'draft' | 'live' | 'paused';

export interface CatalogModelOption {
  id: string;
  label: string;
  provider: 'cloudflare-workers-ai';
  capability: AgentCapability;
  freeOnly: true;
}

export interface AgentCatalog {
  styles: ImageStyleOption[];
  models: CatalogModelOption[];
  presets: {
    quickChips: QuickChipOption[];
    moods: string[];
    lighting: string[];
    compositions: string[];
    colorPalettes: string[];
    aspectRatios: AspectRatioOption[];
  };
}

export interface ImageStudioAgentConfig {
  model: string;
  fallbackModel: string;
  defaultStyle: string;
  defaultAspectRatio: '1:1' | '16:9' | '9:16';
  enableConceptIdeation: boolean;
  enableSafetyPreflight: boolean;
  enableAutoStyleSuggestion: boolean;
  maxPromptWords: number;
  customInstruction: string;
  ideationInstruction: string;
}

export type AnyAgentConfig = ImageStudioAgentConfig;

export interface AgentRoutingConfig {
  destinations: string[];
  access: 'authenticated' | 'admin';
  isDefault: boolean;
}

export interface AgentTestSummary {
  ok: boolean;
  summary: string;
  outputPreview?: string;
  imageUrl?: string;
  error?: string;
  testedAt: string;
}

export interface AppAgentRecord {
  id: string;
  name: string;
  capability: AgentCapability;
  status: AgentStatus;
  isBuiltin: boolean;
  draftConfig: AnyAgentConfig;
  draftRevision: number;
  lastTestedRevision: number | null;
  lastTestedAt: string | null;
  lastTestSummary: AgentTestSummary | null;
  publishedConfig: AnyAgentConfig | null;
  publishedRevision: number | null;
  publishedBy: string | null;
  publishedAt: string | null;
  routing: AgentRoutingConfig;
  updatedAt: string;
}

export interface AppAgentHistoryEntry {
  id: string;
  agentId: string;
  revision: number;
  action: 'published' | 'rolled_back' | 'paused' | 'resumed';
  config: AnyAgentConfig;
  routing: AgentRoutingConfig;
  actor: string | null;
  createdAt: string;
}

export const CAPABILITY_META: Record<
  AgentCapability,
  {
    label: string;
    shortLabel: string;
    description: string;
    destinations: { id: string; label: string }[];
    samplePromptPlaceholder: string;
    defaultTestInput: string;
  }
> = {
  image_studio: {
    label: 'Image Studio',
    shortLabel: 'Image',
    description: 'Generates map cover thumbnails and node illustrations.',
    destinations: [
      { id: 'library-map-thumbnail', label: 'Library map cover' },
      { id: 'canvas-node-image', label: 'Canvas node illustration' },
    ],
    samplePromptPlaceholder: 'Enter a sample topic, e.g. Solar system orbital mechanics',
    defaultTestInput: 'Solar system orbital mechanics',
  },
};

export const DEFAULT_CATALOG_MODELS: CatalogModelOption[] = [
  {
    id: 'flux-2-klein-4b',
    label: 'FLUX.2 Klein 4B (Free)',
    provider: 'cloudflare-workers-ai',
    capability: 'image_studio',
    freeOnly: true,
  },
];

export const DEFAULT_AGENT_CATALOG: AgentCatalog = {
  styles: DEFAULT_IMAGE_STYLES,
  models: DEFAULT_CATALOG_MODELS,
  presets: {
    quickChips: DEFAULT_QUICK_CHIPS,
    moods: DEFAULT_MOODS,
    lighting: DEFAULT_LIGHTING,
    compositions: DEFAULT_COMPOSITIONS,
    colorPalettes: DEFAULT_COLOR_PALETTES,
    aspectRatios: DEFAULT_ASPECT_RATIOS,
  },
};

export function defaultConfigForCapability(_capability: AgentCapability): ImageStudioAgentConfig {
  return {
    model: 'flux-2-klein-4b',
    fallbackModel: 'none',
    defaultStyle: 'none',
    defaultAspectRatio: '16:9',
    enableConceptIdeation: true,
    enableSafetyPreflight: true,
    enableAutoStyleSuggestion: true,
    maxPromptWords: 65,
    customInstruction: '',
    ideationInstruction: '',
  };
}

export const DEFAULT_BUILTIN_AGENTS: AppAgentRecord[] = [
  {
    id: 'builtin-image-director',
    name: 'Image Studio',
    capability: 'image_studio',
    status: 'live',
    isBuiltin: true,
    draftConfig: defaultConfigForCapability('image_studio'),
    draftRevision: 1,
    lastTestedRevision: 1,
    lastTestedAt: null,
    lastTestSummary: null,
    publishedConfig: defaultConfigForCapability('image_studio'),
    publishedRevision: 1,
    publishedBy: null,
    publishedAt: null,
    routing: {
      destinations: ['library-map-thumbnail', 'canvas-node-image'],
      access: 'authenticated',
      isDefault: true,
    },
    updatedAt: new Date(0).toISOString(),
  },
];

export function validateAgentDraft(
  _capability: AgentCapability,
  raw: Record<string, unknown>
): Record<string, string> {
  const errors: Record<string, string> = {};
  const words = Number(raw.maxPromptWords);
  if (!Number.isFinite(words) || words < 25 || words > 120) {
    errors.maxPromptWords = 'Must be between 25 and 120 words.';
  }
  if (typeof raw.model !== 'string' || !raw.model.trim()) {
    errors.model = 'Select a primary image model.';
  }
  return errors;
}
