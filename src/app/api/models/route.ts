import { NextResponse } from 'next/server';
import { jsonSafe } from '@/lib/api-wrapper';
import { getEnv } from '@/lib/env';
import { isFreeLlmAutoModel } from '@/ai/providers/model-mapper';
import { rateLimit, createRateLimitResponse, getClientIdentifier } from '@/lib/rate-limit';

const ALLOWED_TYPES = new Set(['text', 'image', 'all']);
const ALLOWED_PROVIDERS = new Set(['pollinations', 'openrouter', 'freellmapi']);

// In-memory cache
let pollinationsTextCache: any = null;
let pollinationsImageCache: any = null;
let pollinationsLastFetch = 0;

let openrouterTextCache: any = null;
let openrouterLastFetch = 0;

let freellmapiTextCache: any = null;
let freellmapiLastFetch = 0;

const CACHE_TTL = 30 * 60 * 1000; // 30 minutes
const LOCAL_CACHE_TTL = 5 * 60 * 1000; // 5 minutes for local FreeLLMAPI

export const GET = jsonSafe(async (req: Request) => {
  const clientId = getClientIdentifier(req);
  const rateLimitResult = await rateLimit(clientId, 'default');
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) return rateLimitResponse;

  const { searchParams } = new URL(req.url);
  const rawType = searchParams.get('type') || 'all';
  const rawProvider = searchParams.get('provider') || 'pollinations';
  if (!ALLOWED_TYPES.has(rawType) || !ALLOWED_PROVIDERS.has(rawProvider)) {
    return NextResponse.json({ error: 'Invalid query parameter' }, { status: 400 });
  }
  const type = rawType;
  const provider = rawProvider;

  const now = Date.now();

  if (provider === 'freellmapi') {
    const isExpired = now - freellmapiLastFetch > LOCAL_CACHE_TTL;
    if (isExpired || !freellmapiTextCache) {
      try {
        const { freellmapiBaseUrl, freellmapiApiKey } = getEnv();
        const headers: Record<string, string> = {};
        if (freellmapiApiKey) {
          headers['Authorization'] = `Bearer ${freellmapiApiKey}`;
        }
        const response = await fetch(`${freellmapiBaseUrl}/models`, {
          headers,
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error(`FreeLLMAPI returned ${response.status}`);

        const data = await response.json();
        if (data?.data && Array.isArray(data.data)) {
          const priorityOrder = ['auto'];
          freellmapiTextCache = data.data
            .filter((m: any) => m?.available !== false && isFreeLlmAutoModel(m?.id))
            .map((m: any) => ({
              id: m.id,
              name: m.name || m.id,
              description: m.name || `${m.id} via FreeLLMAPI`,
              feature: m.id.includes('reasoning') || m.id.includes('thinking') || m.id === 'fusion' ? 'reasoning' : 'creative',
              cost: 0,
              isFree: true,
            }))
            .sort((a: any, b: any) => {
              const idxA = priorityOrder.indexOf(a.id);
              const idxB = priorityOrder.indexOf(b.id);
              if (idxA !== -1 && idxB !== -1) return idxA - idxB;
              if (idxA !== -1) return -1;
              if (idxB !== -1) return 1;
              return a.id.localeCompare(b.id);
            });
        }
        freellmapiLastFetch = now;
      } catch (error) {
        console.warn('⚠️ Failed to fetch FreeLLMAPI models, using fallback:', error);
      }
    }

    const fallbackModels = [
      {
        id: 'auto',
        name: 'Auto (Router)',
        description: 'Auto router picks the best available model',
        feature: 'creative',
        cost: 0,
        isFree: true,
      },
    ];
    const headers = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30' };
    if (type === 'text' || type === 'all') {
      const models = freellmapiTextCache && freellmapiTextCache.length > 0 ? freellmapiTextCache : fallbackModels;
      return NextResponse.json({ models }, { headers });
    }
    return NextResponse.json({ models: [] }, { headers });
  }

  if (provider === 'openrouter') {
    const isExpired = now - openrouterLastFetch > CACHE_TTL;
    if (isExpired || !openrouterTextCache) {
      try {
        console.log('🌐 Fetching latest models from OpenRouter...');
        const response = await fetch('https://openrouter.ai/api/v1/models', {
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`OpenRouter returned ${response.status}`);
        
        const data = await response.json();
        if (data.data && Array.isArray(data.data)) {
          openrouterTextCache = data.data
            // OpenRouter models are mostly text models, filter out embedding/image generation if needed, but typically all are text/multimodal
            .map((m: any) => {
              const zeroPrice = (price: unknown) => (typeof price === 'number' ||
                (typeof price === 'string' && price.trim() !== '')) && Number(price) === 0;
              const costCompletion = Number(m.pricing?.completion ?? NaN);
              const isFree = typeof m.id === 'string' && m.id.endsWith(':free') &&
                zeroPrice(m.pricing?.prompt) && zeroPrice(m.pricing?.completion);
              
              return {
                id: m.id,
                name: m.name || m.id,
                description: m.description || m.name || m.id,
                feature: m.context_length > 32000 ? 'reasoning' : 'creative',
                cost: costCompletion * 1000000, // Normalized to something displayable
                isFree
              };
            });
            // Let's sort them so free models or popular models are near the top, or just alphabetize
            openrouterTextCache.sort((a: any, b: any) => (a.isFree === b.isFree ? 0 : a.isFree ? -1 : 1));
        }
        openrouterLastFetch = now;
      } catch (error) {
        console.warn('⚠️ Failed to fetch OpenRouter models:', error);
      }
    }

    const headers = { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=120' };
    if (type === 'text' || type === 'all') {
      return NextResponse.json({ models: openrouterTextCache || [] }, { headers });
    }
    // OpenRouter doesn't have a specific image models list API that matches Pollinations structure for this app right now
    return NextResponse.json({ models: [] }, { headers });
  }

  // Pollinations logic
  const isExpired = now - pollinationsLastFetch > CACHE_TTL;
  if (isExpired || !pollinationsTextCache || !pollinationsImageCache) {
    try {
      console.log('🌐 Fetching latest models from Pollinations...');
      
      // Fetch unified models list
      const response = await fetch('https://gen.pollinations.ai/models', {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`Pollinations returned ${response.status}`);
      
      const allModelsRes = await response.json();

      if (Array.isArray(allModelsRes)) {
        // Process Text Models — text-capable
        pollinationsTextCache = allModelsRes
          .filter((m: any) => m.output_modalities?.includes('text') && m.category === 'text')
          .map((m: any) => {
            const cost = m.pricing?.completionTextTokens ? parseFloat(m.pricing.completionTextTokens) : 0;
            // Quest Pollen eligibility is not the same as zero token price.
            const isFree = m.paid_only === false;
            
            return {
              id: m.name,
              name: m.title || m.name,
              description: m.description || m.name,
              feature: m.reasoning ? 'reasoning' : m.tools ? 'creative' : 'fast',
              cost,
              isFree
            };
          });

        // Process Image Models — only image-output
        pollinationsImageCache = allModelsRes
          .filter((m: any) => m.output_modalities?.includes('image') && m.category === 'image')
          .map((m: any) => {
            const cost = m.pricing?.completionImageTokens ? parseFloat(m.pricing.completionImageTokens) : 0.04;
            const isFree = m.paid_only === false;

            return {
              id: m.name,
              name: m.title || m.name,
              description: m.description || m.name,
              cost,
              quality: 'high',
              isFree
            };
          });
      }

      pollinationsLastFetch = now;
    } catch (error) {
      console.warn('⚠️ Failed to fetch dynamic models, using stale cache or empty fallback:', error);
      // Don't throw — use stale cache if available, or let the route return empty arrays gracefully
    }
  }

  const headers = { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=120' };

  const textList = pollinationsTextCache || [];
  const imageList = pollinationsImageCache || [];

  if (type === 'text') return NextResponse.json({ models: textList }, { headers });
  if (type === 'image') return NextResponse.json({ models: imageList }, { headers });
  
  return NextResponse.json({ 
    models: [...textList, ...imageList],
    textModels: textList, 
    imageModels: imageList 
  }, { headers });
});
