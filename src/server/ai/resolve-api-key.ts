import 'server-only';

import type { AIProvider } from '@/ai/client-dispatcher';
import { getAgentExecution } from '@/server/agents/agent-execution';

export interface AIActionOptions {
  apiKey?: string;
  provider?: AIProvider;
  model?: string;
  userId?: string;
  apiKeys?: Record<string, string>;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  enforceFreeMapQuota?: boolean;
  [key: string]: any;
}

// Server-side API key cache: userId -> { key, timestamp }
// Avoids repeated supabase reads for the same user within a short window
// Evicts entries older than TTL on every access
const apiKeyCache = new Map<string, { apiKeys: Record<string, string>; baseUrls: Record<string, string>; timestamp: number }>();
const API_KEY_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Periodically sweep stale entries to prevent unbounded growth
if (typeof setInterval !== 'undefined') {
  const timer = setInterval(() => {
    const cutoff = Date.now() - API_KEY_CACHE_TTL;
    for (const [key, entry] of apiKeyCache.entries()) {
      if (entry.timestamp < cutoff) apiKeyCache.delete(key);
    }
  }, 5 * 60 * 1000);
  timer.unref?.();
}

/**
 * Internal server-only helper to resolve the effective API key for AI generation.
 * Prioritizes explicitly provided keys, then user-specific keys from supabase,
 * and finally falls back to server-side environmental variables.
 *
 * SECURITY: Kept in a `server-only` module (never `'use server'`) so it cannot
 * be invoked directly as a Next.js Server Action HTTP endpoint.
 */
export async function resolveApiKey(options: AIActionOptions): Promise<string | undefined> {
  // P0 SECURITY: All AI generation must come from an authenticated session.
  // Force the verified session userId — the client-supplied userId is never
  // trusted, preventing attackers from passing another user's ID to fetch
  // their stored API keys via getUserImageSettingsAdmin().
  const { requireAuth } = await import('@/lib/require-auth');
  const { rateLimit } = await import('@/lib/rate-limit');

  const verifiedUserId = await requireAuth();
  options.userId = verifiedUserId;

  // Rate-limit check per authenticated user to protect AI provider quotas (P0 security)
  const limiterResult = await rateLimit(`user-ai:${verifiedUserId}`, 'ai');
  if (!limiterResult.success) {
    const retrySeconds = Math.ceil((limiterResult.reset - Date.now()) / 1000);
    throw new Error(`Rate limit reached for AI generation. Please wait ${retrySeconds}s before trying again.`);
  }

  // Agent credentials are supplied by the verified route, not the legacy resolver.
  if (getAgentExecution()?.category === 'mindmap') return undefined;

  const explicitKey = options.apiKey?.trim();
  const names: AIProvider[] = ['freellmapi', 'openrouter', 'nvidia', 'pollinations'];
  const requested = names.find(name => name === options.provider);
  const envKeys: Record<AIProvider, string | undefined> = {
    freellmapi: process.env.FREELLMAPI_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    nvidia: process.env.NVIDIA_API_KEY,
    pollinations: process.env.POLLINATIONS_API_KEY,
  };
  const explicitProvider = explicitKey?.startsWith('freellmapi-') ? 'freellmapi'
    : explicitKey?.startsWith('sk-or-') ? 'openrouter'
    : explicitKey?.startsWith('nvapi-') ? 'nvidia' : requested || 'pollinations';

  let cached = apiKeyCache.get(verifiedUserId);
  if (!cached || Date.now() - cached.timestamp >= API_KEY_CACHE_TTL) {
    cached = undefined;
    try {
      const { getUserImageSettingsAdmin } = await import('@/lib/supabase-server');
      const settings = await getUserImageSettingsAdmin(verifiedUserId);
      const apiKeys = {
        freellmapi: settings?.freellmapiApiKey || '',
        openrouter: settings?.openrouterApiKey || '',
        nvidia: settings?.nvidiaApiKey || '',
        pollinations: settings?.pollinationsApiKey || '',
      };
      const baseUrls: Record<string, string> = {};
      if (settings?.freellmapiBaseUrl) {
        try {
          const { assertSafeFreeLlmBaseUrl } = await import('@/lib/ssrf-guard');
          baseUrls.freellmapi = await assertSafeFreeLlmBaseUrl(settings.freellmapiBaseUrl);
        } catch {
          console.warn('[resolveApiKey] Ignored an invalid FreeLLMAPI URL.');
        }
      }
      cached = { apiKeys, baseUrls, timestamp: Date.now() };
      apiKeyCache.set(verifiedUserId, cached);
    } catch {
      console.warn('[resolveApiKey] Stored provider settings unavailable; using configured defaults.');
    }
  }

  const apiKeys = { ...cached?.apiKeys };
  for (const name of names) {
    const provided = options.apiKeys?.[name];
    if (typeof provided === 'string' && provided.trim()) apiKeys[name] = provided.trim();
  }
  if (explicitKey) apiKeys[explicitProvider] = explicitKey;
  const hasPersonalKey = names.some(name => Boolean(apiKeys[name]));

  let provider: AIProvider | undefined;
  let effectiveApiKey: string | undefined;

  if (!hasPersonalKey && options.enforceFreeMapQuota) {
    const { assertFreeMapQuotaOrThrow } = await import('@/server/ai/free-map-quota');
    await assertFreeMapQuotaOrThrow(verifiedUserId);
    const serverPollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();
    if (!serverPollinationsKey) {
      throw new Error('Starter map generation is temporarily unavailable. Add your own API key in Profile → AI Lab to continue.');
    }
    provider = 'pollinations';
    effectiveApiKey = serverPollinationsKey;
  } else {
    const hasConnection = (name: AIProvider) => Boolean(apiKeys[name] || envKeys[name]);
    provider = requested && hasConnection(requested) ? requested : names.find(hasConnection);
    effectiveApiKey = provider ? apiKeys[provider] || envKeys[provider] : undefined;
  }

  options.provider = provider || requested;
  Object.defineProperty(options, 'apiKeys', { value: apiKeys, enumerable: false, writable: true, configurable: true });
  // P0 SECURITY: Never accept client-supplied options.baseUrls, and never pair a user-stored
  // FreeLLMAPI baseUrl with the server's FREELLMAPI_API_KEY fallback.
  const safeBaseUrls = apiKeys.freellmapi ? { ...cached?.baseUrls } : {};
  Object.defineProperty(options, 'baseUrls', {
    value: safeBaseUrls, enumerable: false, writable: true, configurable: true,
  });

  // Strip plain enumerable API keys to prevent log exposure in Next.js action serializations
  if ('apiKey' in options) delete (options as any).apiKey;
  if ('pollinationsApiKey' in options) delete (options as any).pollinationsApiKey;
  if ('openrouterApiKey' in options) delete (options as any).openrouterApiKey;
  if ('nvidiaApiKey' in options) delete (options as any).nvidiaApiKey;
  if ('freellmapiApiKey' in options) delete (options as any).freellmapiApiKey;

  if (effectiveApiKey) {
    Object.defineProperty(options, 'apiKey', {
      value: effectiveApiKey,
      enumerable: false,
      writable: true,
      configurable: true,
    });
  }

  return effectiveApiKey;
}
