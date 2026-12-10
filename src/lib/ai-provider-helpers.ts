import type { AIProvider } from '@/ai/client-dispatcher';
import { mapModel } from '@/ai/providers/model-mapper';

export interface ProviderMeta {
  id: AIProvider;
  label: string;
  shortCode: string;
  badgeClass: string;
  dotClass: string;
  dotGlowClass: string;
  menuActiveClass: string;
}

export const AI_PROVIDER_META: Record<AIProvider, ProviderMeta> = {
  freellmapi: {
    id: 'freellmapi',
    label: 'FreeLLMAPI',
    shortCode: 'FL',
    badgeClass: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30 hover:bg-cyan-500/25',
    dotClass: 'bg-cyan-400',
    dotGlowClass: 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]',
    menuActiveClass: 'text-cyan-400 bg-cyan-500/10 focus:bg-cyan-500/20',
  },
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA',
    shortCode: 'NV',
    badgeClass: 'bg-lime-500/15 text-lime-400 border-lime-500/30 hover:bg-lime-500/25',
    dotClass: 'bg-lime-400',
    dotGlowClass: 'bg-lime-400 shadow-[0_0_8px_rgba(163,230,53,0.8)]',
    menuActiveClass: 'text-lime-400 bg-lime-500/10 focus:bg-lime-500/20',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    shortCode: 'OR',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25',
    dotClass: 'bg-emerald-400',
    dotGlowClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]',
    menuActiveClass: 'text-emerald-400 bg-emerald-500/10 focus:bg-emerald-500/20',
  },
  pollinations: {
    id: 'pollinations',
    label: 'Pollinations',
    shortCode: 'PL',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30 hover:bg-violet-500/25',
    dotClass: 'bg-violet-400',
    dotGlowClass: 'bg-violet-400 shadow-[0_0_8px_rgba(168,85,247,0.8)]',
    menuActiveClass: 'text-violet-400 bg-violet-500/10 focus:bg-violet-500/20',
  },
};

export const AI_PROVIDER_ORDER: AIProvider[] = [
  'freellmapi',
  'nvidia',
  'openrouter',
  'pollinations',
];

export function getProviderMeta(provider?: string): ProviderMeta {
  if (provider && provider in AI_PROVIDER_META) {
    return AI_PROVIDER_META[provider as AIProvider];
  }
  return AI_PROVIDER_META.pollinations;
}

export interface ProviderKeyConfigLike {
  provider?: string;
  apiKey?: string;
  pollinationsApiKey?: string;
  openrouterApiKey?: string;
  nvidiaApiKey?: string;
  freellmapiApiKey?: string;
}

export function resolveActiveProviderApiKey(config: ProviderKeyConfigLike): string {
  if (config.provider === 'pollinations') {
    return config.pollinationsApiKey || '';
  }
  if (config.provider === 'nvidia') {
    return config.nvidiaApiKey || config.apiKey || '';
  }
  if (config.provider === 'freellmapi') {
    return config.freellmapiApiKey || config.apiKey || '';
  }
  if (config.provider === 'openrouter') {
    return config.openrouterApiKey || config.apiKey || '';
  }
  return config.apiKey || '';
}
export function resolveActiveProviderTextModel(config: { provider?: string; textModel?: string; pollinationsModel?: string }) {
  const provider = config.provider || 'pollinations';
  return mapModel(provider, config.textModel || (provider === 'pollinations' ? config.pollinationsModel : undefined));
}
