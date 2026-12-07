/**
 * api-wrapper.ts
 *
 * Provides a `jsonSafe()` wrapper for Next.js API route handlers.
 *
 * Problem it solves:
 *   When a route handler throws an unhandled error, Next.js renders its default
 *   HTML error page. Client-side code that calls `response.json()` on this HTML
 *   crashes with: Unexpected token '<', "<!DOCTYPE "... is not valid JSON.
 *
 * Solution:
 *   Wrap every route handler with `jsonSafe()` so any unhandled throw is caught
 *   and converted to a JSON error response before Next.js can render HTML.
 *
 * Usage:
 *   import { jsonSafe } from '@/lib/api-wrapper';
 *
 *   export const GET = jsonSafe(async (req) => {
 *     return NextResponse.json({ data });
 *   });
 */

import { NextRequest, NextResponse } from 'next/server';

/**
 * Signature for a Next.js App Router route handler.
 * Accepts `Response` (not just `NextResponse`) because some handlers return
 * raw `Response` objects (e.g. from rate-limiting or streaming).
 */
type RouteHandler = (req: NextRequest) => Promise<Response>;

/**
 * Wraps a route handler so it **always** returns a JSON response — even if the
 * handler throws. This prevents Next.js from rendering its HTML error page for
 * API routes, which breaks client-side `response.json()` calls.
 *
 * In development, the error stack is included in the response body.
 */
export function jsonSafe<T extends RouteHandler>(handler: T): T {
  return (async (req: NextRequest) => {
    try {
      return await handler(req);
    } catch (error: any) {
      const pathname = req.nextUrl?.pathname ?? 'unknown';
      console.error(`[API Error] ${req.method} ${pathname}:`, error);

      const isDev = process.env.NODE_ENV === 'development';
      return NextResponse.json(
        {
          error: isDev
            ? (error?.message || 'Internal Server Error')
            : 'An unexpected error occurred. Please try again.',
          ...(isDev && {
            stack: error?.stack,
          }),
        },
        { status: 500 }
      );
    }
  }) as T;
}

/**
 * Composes `jsonSafe` with an inline rate-limit check.
 *
 * Use this when a route needs rate limiting *and* the JSON-safety guarantee.
 * The rate-limit check runs inside the safe wrapper, so if it throws the
 * client still gets JSON.
 */
export function withRateLimit(
  handler: RouteHandler,
  rateLimitType: string = 'default'
): RouteHandler {
  return jsonSafe(async (req: NextRequest) => {
    const { rateLimit, createRateLimitResponse, getClientIdentifier } = await import('@/lib/rate-limit');

    const clientId = getClientIdentifier(req);
    const result = await rateLimit(clientId, rateLimitType as any);
    const rateLimitResponse = createRateLimitResponse(result);

    if (rateLimitResponse) {
      return new NextResponse(rateLimitResponse.body, {
        status: 429,
        headers: Object.fromEntries(rateLimitResponse.headers.entries()),
      });
    }

    return handler(req);
  });
}
