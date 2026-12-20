'use server';

import { AIProvider } from '@/ai/client-dispatcher';
import { getAgentExecution } from '@/server/agents/agent-execution';
import {
  balanceCache,
} from './core';

// Type definitions (duplicated here to avoid Turbopack cache issues with core.ts)
export interface AIActionOptions {
  apiKey?: string;
  provider?: AIProvider;
  model?: string;
  userId?: string;
  apiKeys?: Record<string, string>;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  [key: string]: any;
}

export interface BalanceCacheEntry {
  balance: number | null;
  error: string | null;
  timestamp: number;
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
 * Internal helper to resolve the effective API key for AI generation.
 * Prioritizes explicitly provided keys, then user-specific keys from supabase, 
 * and finally falls back to server-side environmental variables.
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
  const hasConnection = (name: AIProvider) => Boolean(apiKeys[name] || envKeys[name]);
  const provider = requested && hasConnection(requested) ? requested : names.find(hasConnection);
  options.provider = provider || requested;
  const effectiveApiKey = provider ? apiKeys[provider] || envKeys[provider] : undefined;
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

/**
 * Check Pollinations balance using the resolved API key
 */
export async function checkPollenBalanceAction(
  options: { apiKey?: string; userId?: string } = {}
): Promise<{ balance: number | null; error: string | null }> {
  try {
    const personalKey = options.apiKey?.trim();
    if (personalKey && /^(sk-or-|nvapi-|freellmapi-)/i.test(personalKey)) {
      return { balance: null, error: 'Enter a Pollinations API key.' };
    }
    const lookup: AIActionOptions = { userId: options.userId, provider: 'pollinations', apiKeys: personalKey ? { pollinations: personalKey } : undefined };
    const effectiveApiKey = await resolveApiKey(lookup);

    if (!effectiveApiKey || lookup.provider !== 'pollinations') {
      return { balance: null, error: 'No API key provided. Please check your settings.' };
    }

    const cacheKey = effectiveApiKey;
    const now = Date.now();
    const cached = balanceCache.get(cacheKey);
    if (cached && now - cached.timestamp < 15000) {
      return { balance: cached.balance, error: cached.error };
    }

    let checkPollinationsBalance;
    try {
      const pollinationsModule = await import('@/ai/pollinations-client');
      checkPollinationsBalance = pollinationsModule.checkPollinationsBalance;
      if (typeof checkPollinationsBalance !== 'function') {
        throw new Error('checkPollinationsBalance is not a function in the imported module');
      }
    } catch (importErr: any) {
      console.error('❌ Failed to import pollinations-client:', importErr.message);
      return { balance: null, error: `Critical error: AI client configuration issue. Please contact support.` };
    }

    const balance = await checkPollinationsBalance(effectiveApiKey);
    if (balance === null) {
        const result: BalanceCacheEntry = { balance: null, error: 'Authorization failed or account balance is empty.', timestamp: now };
        balanceCache.set(cacheKey, result);
        return { balance: null, error: result.error };
    }
    const result: BalanceCacheEntry = { balance, error: null, timestamp: now };
    balanceCache.set(cacheKey, result);
    return { balance: result.balance, error: result.error };
  } catch (error: any) {
    console.error('❌ Error in checkPollenBalanceAction:', error);
    return { balance: null, error: `Failed to verify API key: ${error.message || 'Unknown error'}` };
  }
}