export type VercelAIProviderName = 'pollinations' | 'openrouter' | 'nvidia' | 'freellmapi';

const PROVIDER_BASE_URLS: Record<Exclude<VercelAIProviderName, 'freellmapi'>, string> = {
  pollinations: 'https://gen.pollinations.ai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
};

const DEFAULT_MODELS: Record<VercelAIProviderName, string> = {
  pollinations: 'openai',
  openrouter: 'openrouter/free',
  nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  freellmapi: 'auto',
};

const PROVIDER_ORDER: readonly VercelAIProviderName[] = [
  'pollinations',
  'openrouter',
  'nvidia',
  'freellmapi',
];

export interface VercelProviderTarget {
  providerName: VercelAIProviderName;
  baseURL: string;
  apiKey: string;
  model: string;
}

export function isVercelAiSdkEnabled(flagValue: string | undefined = process.env.USE_VERCEL_AI_SDK): boolean {
  return flagValue?.trim().toLowerCase() === 'true';
}

export function resolveVercelProviderBaseUrl(
  provider: VercelAIProviderName,
  customBaseUrl?: string,
): string | null {
  if (provider === 'freellmapi') {
    const candidate = customBaseUrl?.trim() || process.env.FREELLMAPI_BASE_URL?.trim();
    return candidate ? candidate.replace(/\/+$/, '') : null;
  }
  return PROVIDER_BASE_URLS[provider];
}

export function resolveVercelProviderTarget(params: {
  providerOverride?: string;
  apiKeys: Partial<Record<VercelAIProviderName, string>>;
  baseUrls?: Partial<Record<VercelAIProviderName, string>>;
  requestedModel?: string;
}): VercelProviderTarget | null {
  const override = PROVIDER_ORDER.find(name => name === params.providerOverride);
  const candidates = override
    ? [override, ...PROVIDER_ORDER.filter(name => name !== override)]
    : PROVIDER_ORDER;

  for (const providerName of candidates) {
    const apiKey = params.apiKeys[providerName]?.trim();
    if (!apiKey) continue;
    const baseURL = resolveVercelProviderBaseUrl(providerName, params.baseUrls?.[providerName]);
    if (!baseURL) continue;
    const hint = params.requestedModel?.trim();
    const model = hint && hint.toLowerCase() !== 'auto' ? hint : DEFAULT_MODELS[providerName];
    return { providerName, baseURL, apiKey, model };
  }

  return null;
}
