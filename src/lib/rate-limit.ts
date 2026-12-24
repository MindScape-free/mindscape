type RateLimitConfig = {
  windowMs: number;
  maxRequests: number;
};

type RateLimitResult = {
  success: boolean;
  remaining: number;
  reset: number;
};

const rateLimits: Record<string, RateLimitConfig> = {
  default: { windowMs: 60 * 1000, maxRequests: 60 },
  chat: { windowMs: 60 * 1000, maxRequests: 20 },
  ai: { windowMs: 60 * 1000, maxRequests: 10 },
  agentDraft: { windowMs: 60 * 1000, maxRequests: 4 },
  image: { windowMs: 60 * 1000, maxRequests: 4 },
  scrape: { windowMs: 60 * 1000, maxRequests: 30 },
  youtube: { windowMs: 60 * 1000, maxRequests: 15 },
  auth: { windowMs: 60 * 1000, maxRequests: 10 },
  upload: { windowMs: 60 * 1000, maxRequests: 5 },
  analytics: { windowMs: 60 * 1000, maxRequests: 120 },
  feedback: { windowMs: 15 * 60 * 1000, maxRequests: 5 },
  ghost: { windowMs: 24 * 60 * 60 * 1000, maxRequests: 4 },
  guestLocal: { windowMs: 24 * 60 * 60 * 1000, maxRequests: 4 },
  health: { windowMs: 60 * 1000, maxRequests: 10 },
  verify: { windowMs: 60 * 1000, maxRequests: 60 },
};

/**
 * In-memory rate limiter with automatic eviction of expired entries
 * on every check — no background sweep timer needed.
 *
 * NOTE: In serverless environments (Vercel, Netlify), each cold start
 * creates a fresh instance, making this a best-effort limiter.
 * For strict production rate limiting, replace with Supabase RLS,
 * Vercel KV, or a database-backed approach.
 */
class InMemoryRateLimiter {
  private store: Map<string, { count: number; resetTime: number }> = new Map();
  private readonly MAX_ENTRIES = 10000;

  check(identifier: string, config: RateLimitConfig): RateLimitResult {
    const now = Date.now();
    const key = identifier;

    // Evict expired entries on every check to prevent memory leaks
    // without requiring a background timer.
    if (this.store.size >= this.MAX_ENTRIES) {
      for (const [k, v] of this.store) {
        if (now > v.resetTime) {
          this.store.delete(k);
        }
      }
    }

    const record = this.store.get(key);

    if (!record || now > record.resetTime) {
      // Prevent unbounded growth: if store is at capacity, evict oldest
      if (this.store.size >= this.MAX_ENTRIES) {
        const oldest = this.store.entries().next().value;
        if (oldest) this.store.delete(oldest[0]);
      }
      this.store.set(key, {
        count: 1,
        resetTime: now + config.windowMs,
      });
      return {
        success: true,
        remaining: config.maxRequests - 1,
        reset: now + config.windowMs,
      };
    }

    if (record.count >= config.maxRequests) {
      return {
        success: false,
        remaining: 0,
        reset: record.resetTime,
      };
    }

    record.count++;
    return {
      success: true,
      remaining: config.maxRequests - record.count,
      reset: record.resetTime,
    };
  }

  refund(identifier: string): void {
    const record = this.store.get(identifier);
    if (record && record.count > 0) {
      record.count--;
    }
  }
}

const inMemoryLimiter = new InMemoryRateLimiter();

/**
 * Check rate limit using PostgreSQL shared state (check_rate_limit RPC).
 * Falls back safely to inMemoryLimiter if database client is not configured.
 */
export async function checkRateLimit(
  identifier: string,
  type: keyof typeof rateLimits = 'default'
): Promise<RateLimitResult> {
  const config = rateLimits[type] || rateLimits.default;
  if (type === 'guestLocal') return inMemoryLimiter.check(`${type}:${identifier}`, config);
  const windowSeconds = Math.ceil(config.windowMs / 1000);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (supabaseUrl && supabaseKey) {
    try {
      // Dynamic import to avoid bundling supabase-js into pure client bundles if imported
      const { createClient } = await import('@supabase/supabase-js');
      const supabase = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data, error } = await supabase.rpc('check_rate_limit', {
        p_key: `${type}:${identifier}`,
        p_max_requests: config.maxRequests,
        p_window_seconds: windowSeconds,
      });

      if (!error && data && typeof data === 'object') {
        const payload = data as { allowed: boolean; remaining: number; reset: number };
        return {
          success: Boolean(payload.allowed),
          remaining: Number(payload.remaining),
          reset: Number(payload.reset),
        };
      }
      if (error && type === 'ghost') {
        return {
          success: false,
          remaining: 0,
          reset: Date.now() + config.windowMs,
        };
      }
    } catch (err) {
      console.warn('[RateLimit] Database rate check failed:', err);
      if (type === 'ghost') {
        return {
          success: false,
          remaining: 0,
          reset: Date.now() + config.windowMs,
        };
      }
    }
  }

  return inMemoryLimiter.check(`${type}:${identifier}`, config);
}

/**
 * Best-effort refund of one consumed rate-limit slot (e.g. when a guest
 * generation fails before producing a map).
 */
export async function refundRateLimit(
  identifier: string,
  type: keyof typeof rateLimits = 'default'
): Promise<void> {
  inMemoryLimiter.refund(`${type}:${identifier}`);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return;

  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const fullKey = `${type}:${identifier}`;
    const { data } = await supabase
      .from('rate_limits')
      .select('count')
      .eq('key', fullKey)
      .maybeSingle();
    if (data && typeof data.count === 'number' && data.count > 0) {
      await supabase
        .from('rate_limits')
        .update({ count: data.count - 1 })
        .eq('key', fullKey);
    }
  } catch (err) {
    console.warn('[RateLimit] Failed to refund rate limit:', err);
  }
}

/**
 * Hybrid rate limiter function:
 * Can be awaited for shared PostgreSQL DB rate limiting (RULE-16),
 * or evaluated synchronously for in-memory checks.
 */
export function rateLimit(
  identifier: string,
  type: keyof typeof rateLimits = 'default'
): RateLimitResult & Promise<RateLimitResult> {
  const config = rateLimits[type] || rateLimits.default;
  const hasDb = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  const dbPromise = checkRateLimit(identifier, type);
  const syncFallback = hasDb
    ? { success: true, remaining: config.maxRequests - 1, reset: Date.now() + config.windowMs }
    : inMemoryLimiter.check(`${type}:${identifier}`, config);

  const hybrid: any = {
    ...syncFallback,
    then(onfulfilled?: any, onrejected?: any) {
      return dbPromise.then(onfulfilled, onrejected);
    },
    catch(onrejected?: any) {
      return dbPromise.catch(onrejected);
    },
    finally(onfinally?: any) {
      return dbPromise.finally(onfinally);
    }
  };

  return hybrid;
}

export function createRateLimitResponse(result: RateLimitResult): Response | null {
  if (!result.success) {
    return new Response(
      JSON.stringify({
        error: 'Too many requests. Please try again later.',
        reset: new Date(result.reset).toISOString(),
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(Math.ceil((result.reset - Date.now()) / 1000)),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(result.reset),
        },
      }
    );
  }
  return null;
}

export function getClientIdentifierFromHeaders(headers: Pick<Headers, 'get'>): string {
  const vercelIp = process.env.VERCEL ? headers.get('x-vercel-forwarded-for') : null;
  const realIp = headers.get('x-real-ip');
  const forwarded = headers.get('x-forwarded-for');
  const lastForwarded = forwarded ? forwarded.split(',').pop()?.trim() : undefined;
  const raw = vercelIp?.split(',')[0]?.trim() || realIp?.trim() || lastForwarded || 'unknown';
  return raw.slice(0, 128) || 'unknown';
}

export function getClientIdentifier(request: Request): string {
  return getClientIdentifierFromHeaders(request.headers);
}
