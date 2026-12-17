import { NextResponse } from 'next/server';
import { rateLimit, createRateLimitResponse, getClientIdentifier } from '@/lib/rate-limit';
import { getEnv } from '@/lib/env';

/**
 * GET /api/health/ai
 * 
 * Quick health check for the AI provider pipeline.
 * Supports ?provider=freellmapi to probe the local FreeLLMAPI router,
 * or defaults to the Pollinations keyless endpoint.
 */
export async function GET(request: Request) {
  const clientId = getClientIdentifier(request);
  const rateLimitResult = await rateLimit(clientId, 'health');
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) {
    return new NextResponse(rateLimitResponse.body, {
      status: 429,
      headers: Object.fromEntries(rateLimitResponse.headers.entries()),
    });
  }

  const { searchParams } = new URL(request.url);
  const rawProvider = searchParams.get('provider') || 'pollinations';
  if (rawProvider !== 'pollinations' && rawProvider !== 'freellmapi') {
    return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 });
  }
  const requestedProvider = rawProvider;
  const startTime = Date.now();

  if (requestedProvider === 'freellmapi') {
    try {
      const { freellmapiBaseUrl, freellmapiApiKey } = getEnv();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const headers: Record<string, string> = {};
      if (freellmapiApiKey) {
        headers['Authorization'] = `Bearer ${freellmapiApiKey}`;
      }
      const response = await fetch(`${freellmapiBaseUrl}/models`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const latencyMs = Date.now() - startTime;

      if (!response.ok) {
        return NextResponse.json({
          status: 'degraded',
          provider: 'freellmapi',
          latencyMs,
          error: `HTTP ${response.status}`,
          timestamp: new Date().toISOString(),
        });
      }

      const data = await response.json();
      if (!Array.isArray(data?.data)) {
        return NextResponse.json(
          {
            status: 'degraded',
            provider: 'freellmapi',
            latencyMs,
            error: 'Malformed models payload',
            timestamp: new Date().toISOString(),
          },
          { status: 503 }
        );
      }

      const availableCount = data.data.filter((m: any) => m.available !== false).length;
      if (availableCount === 0) {
        return NextResponse.json(
          {
            status: 'degraded',
            provider: 'freellmapi',
            availableModels: 0,
            latencyMs,
            error: 'No models available',
            timestamp: new Date().toISOString(),
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        status: 'healthy',
        provider: 'freellmapi',
        availableModels: availableCount,
        latencyMs,
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;
      const isTimeout = error?.name === 'AbortError';
      return NextResponse.json(
        {
          status: 'down',
          provider: 'freellmapi',
          latencyMs,
          error: isTimeout ? 'timeout (5s)' : 'Provider unavailable',
          timestamp: new Date().toISOString(),
        },
        { status: 503 }
      );
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const pollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();

    const response = pollinationsKey
      ? await fetch('https://gen.pollinations.ai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${pollinationsKey}`,
          },
          body: JSON.stringify({
            model: 'openai',
            messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
            max_tokens: 5,
          }),
          signal: controller.signal,
        })
      : await fetch('https://gen.pollinations.ai/text/models', {
          method: 'GET',
          signal: controller.signal,
        });

    clearTimeout(timeoutId);

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      return NextResponse.json(
        {
          status: 'degraded',
          provider: 'pollinations',
          latencyMs,
          error: `HTTP ${response.status}`,
          timestamp: new Date().toISOString(),
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      status: 'healthy',
      provider: 'pollinations',
      latencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    const isTimeout = error?.name === 'AbortError';

    return NextResponse.json(
      {
        status: 'down',
        provider: 'pollinations',
        latencyMs,
        error: isTimeout ? 'timeout (10s)' : 'Provider unavailable',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
