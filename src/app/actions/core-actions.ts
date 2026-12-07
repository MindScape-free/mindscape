'use server';

import { AIProvider } from '@/ai/client-dispatcher';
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
const apiKeyCache = new Map<string, { key: string | undefined; apiKeys?: Record<string, string>; timestamp: number }>();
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

  let effectiveApiKey = options.apiKey;
  const provider = options.provider || 'pollinations';
  let source = effectiveApiKey ? 'options' : 'none';

  // If no API key provided, try to fetch from user profile on server
  if (!effectiveApiKey && options.userId) {
    const cacheKey = `${options.userId}-${provider}`;
    const cached = apiKeyCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < API_KEY_CACHE_TTL) {
      effectiveApiKey = cached.key;
      if (cached.apiKeys) {
        Object.defineProperty(options, 'apiKeys', {
          value: cached.apiKeys,
          enumerable: false,
          writable: true,
          configurable: true,
        });
      }
      source = `supabase-cache-${provider}`;
    } else {
      try {
        const { getUserImageSettingsAdmin } = await import('@/lib/supabase-server');
        if (typeof getUserImageSettingsAdmin !== 'function') {
          throw new Error('getUserImageSettingsAdmin is not a function');
        }
        const userSettings = await getUserImageSettingsAdmin(options.userId);
        if (userSettings) {
          const resolvedKeys = {
            freellmapi: userSettings.freellmapiApiKey || '',
            openrouter: userSettings.openrouterApiKey || '',
            pollinations: userSettings.pollinationsApiKey || '',
            nvidia: userSettings.nvidiaApiKey || '',
          };
          Object.defineProperty(options, 'apiKeys', {
            value: resolvedKeys,
            enumerable: false,
            writable: true,
            configurable: true,
          });

          if (userSettings.freellmapiBaseUrl) {
            try {
              const { assertSafeFreeLlmBaseUrl } = await import('@/lib/ssrf-guard');
              const safeBaseUrl = await assertSafeFreeLlmBaseUrl(userSettings.freellmapiBaseUrl);
              Object.defineProperty(options, 'baseUrls', {
                value: { freellmapi: safeBaseUrl },
                enumerable: false,
                writable: true,
                configurable: true,
              });
            } catch {
              console.warn('[resolveApiKey] Ignoring unsafe freellmapiBaseUrl in user_settings');
            }
          }

          const hasFreeLlmApiKey = !!(userSettings.freellmapiApiKey || process.env.FREELLMAPI_API_KEY);
          const hasNvidiaKey = !!(userSettings.nvidiaApiKey || process.env.NVIDIA_API_KEY);
          const hasOpenRouterKey = !!(userSettings.openrouterApiKey || process.env.OPENROUTER_API_KEY);
          const hasPollinationsKey = !!(userSettings.pollinationsApiKey || process.env.POLLINATIONS_API_KEY);

          // Determine effective provider
          let effectiveProvider = provider;

          // Only switch away from the requested provider if neither user nor env has a key for it
          if (effectiveProvider === 'freellmapi' && !hasFreeLlmApiKey) {
            effectiveProvider = hasNvidiaKey ? 'nvidia' : (hasOpenRouterKey ? 'openrouter' : (hasPollinationsKey ? 'pollinations' : 'freellmapi'));
          } else if (effectiveProvider === 'nvidia' && !hasNvidiaKey) {
            effectiveProvider = hasFreeLlmApiKey ? 'freellmapi' : (hasOpenRouterKey ? 'openrouter' : (hasPollinationsKey ? 'pollinations' : 'nvidia'));
          } else if (effectiveProvider === 'openrouter' && !hasOpenRouterKey) {
            effectiveProvider = hasFreeLlmApiKey ? 'freellmapi' : (hasNvidiaKey ? 'nvidia' : (hasPollinationsKey ? 'pollinations' : 'openrouter'));
          } else if (effectiveProvider === 'pollinations' && !hasPollinationsKey) {
            effectiveProvider = hasFreeLlmApiKey ? 'freellmapi' : (hasNvidiaKey ? 'nvidia' : (hasOpenRouterKey ? 'openrouter' : 'pollinations'));
          }

          // If no provider override was requested, set the primary one
          if (!options.provider) {
            if (userSettings.freellmapiApiKey || process.env.FREELLMAPI_API_KEY) {
              effectiveProvider = 'freellmapi';
            } else if (userSettings.nvidiaApiKey) {
              effectiveProvider = 'nvidia';
            } else if (userSettings.openrouterApiKey) {
              effectiveProvider = 'openrouter';
            } else if (userSettings.pollinationsApiKey) {
              effectiveProvider = 'pollinations';
            }
          }

          options.provider = effectiveProvider as any;

          if (effectiveProvider === 'freellmapi' && (userSettings.freellmapiApiKey || process.env.FREELLMAPI_API_KEY)) {
            effectiveApiKey = userSettings.freellmapiApiKey || process.env.FREELLMAPI_API_KEY;
            source = userSettings.freellmapiApiKey ? 'supabase-admin-freellmapi' : 'system-default-freellmapi';
          } else if (effectiveProvider === 'nvidia' && userSettings.nvidiaApiKey) {
            effectiveApiKey = userSettings.nvidiaApiKey;
            source = 'supabase-admin-nvidia';
          } else if (effectiveProvider === 'openrouter' && userSettings.openrouterApiKey) {
            effectiveApiKey = userSettings.openrouterApiKey;
            source = 'supabase-admin-openrouter';
          } else if (effectiveProvider === 'pollinations' && userSettings.pollinationsApiKey) {
            effectiveApiKey = userSettings.pollinationsApiKey;
            source = 'supabase-admin-pollinations';
          }

          // Cache the result
          apiKeyCache.set(cacheKey, { key: effectiveApiKey, apiKeys: resolvedKeys, timestamp: Date.now() });
          console.log(`🔑 Using ${effectiveProvider} API key from supabase Admin for user: ${options.userId?.slice(0, 8)}...`);
        } else {
          // Cache the miss too (avoid repeated supabase reads)
          apiKeyCache.set(cacheKey, { key: undefined, timestamp: Date.now() });
        }
      } catch (err: any) {
        console.warn(`⚠️ resolveApiKey: Failed to fetch user API key from supabase Admin (${err.message}). Using server default.`);
      }
    }
  }

  // Use server-side environment variable as primary default
  if (!effectiveApiKey) {
    if (provider === 'freellmapi') {
      effectiveApiKey = process.env.FREELLMAPI_API_KEY;
      if (effectiveApiKey) {
        source = 'system-default-freellmapi';
      }
    } else if (provider === 'nvidia') {
      effectiveApiKey = process.env.NVIDIA_API_KEY;
      if (effectiveApiKey) {
        source = 'system-default-nvidia';
      }
    } else if (provider === 'openrouter') {
      effectiveApiKey = process.env.OPENROUTER_API_KEY;
      if (effectiveApiKey) {
        source = 'system-default-openrouter';
      }
    } else {
      effectiveApiKey = process.env.POLLINATIONS_API_KEY;
      if (effectiveApiKey) {
        source = 'system-default-pollinations';
      }
    }
  }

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

  console.log(`🔑 resolveApiKey -> [${source}] ${effectiveApiKey ? 'Success' : 'Missing'}`);

  return effectiveApiKey;
}

/**
 * Check Pollinations balance using the resolved API key
 */
export async function checkPollenBalanceAction(
  options: { apiKey?: string; userId?: string } = {}
): Promise<{ balance: number | null; error: string | null }> {
  try {
    const effectiveApiKey = await resolveApiKey(options);

    if (!effectiveApiKey) {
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