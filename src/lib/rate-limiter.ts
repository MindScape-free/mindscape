/**
 * Unified in-memory sliding-window rate limiter for verification endpoint (X-R20).
 * Delegates to centralized inMemoryLimiter from '@/lib/rate-limit'.
 */
import { rateLimit } from './rate-limit';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
}

export function checkRateLimit(
  identifier: string,
  _maxRequests = 60,
  _windowMs = 60 * 1000
): RateLimitResult {
  const result = rateLimit(identifier, 'verify');
  return {
    allowed: result.success,
    remaining: result.remaining,
    resetTime: result.reset,
  };
}
