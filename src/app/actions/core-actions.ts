'use server';

import {
  balanceCache,
} from './core';
import { resolveApiKey, type AIActionOptions } from '@/server/ai/resolve-api-key';

export type { AIActionOptions };

export interface BalanceCacheEntry {
  balance: number | null;
  error: string | null;
  timestamp: number;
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