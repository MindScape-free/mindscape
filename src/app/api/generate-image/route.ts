import { withLegacyQuota, LegacyQuotaError } from '@/lib/legacy-agent-quota';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { verifyApiUser } from '@/lib/supabase-server';
import {
  CLEAN_IMAGE_MODEL,
  ImageRenderError,
  getImageRendererConfig,
  renderCleanImage,
} from '@/server/images/cloudflare-image';
import { getImageAgentConfig } from '@/server/images/image-agent-settings';

export const maxDuration = 60;
export const runtime = 'nodejs';

const setting = z.string().trim().max(64).optional();
const requestSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  model: z.enum(['auto', CLEAN_IMAGE_MODEL.id]).default('auto'),
  requestId: z.string().uuid(),
  width: z.number().int().min(256).max(1024).multipleOf(16).default(1024),
  height: z.number().int().min(256).max(1024).multipleOf(16).default(1024),
  style: setting,
  composition: setting,
  mood: setting,
  colorPalette: setting,
  lighting: setting,
}).strict();

const inFlight = new Set<string>();
const NO_STORE = { 'Cache-Control': 'no-store' };

function failure(status: number, code: string, error: string, headers?: Record<string, string>) {
  return NextResponse.json({ error, code }, { status, headers: { ...NO_STORE, ...headers } });
}

export async function GET(req: NextRequest) {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) return failure(401, 'SIGN_IN', 'Sign in to generate images.');
  const available = getImageRendererConfig() !== null;
  const { config: agentConfig } = await getImageAgentConfig();
  const effectiveAvailable = available && agentConfig.enabled;
  return NextResponse.json({
    models: effectiveAvailable ? [CLEAN_IMAGE_MODEL] : [],
    available: effectiveAvailable,
    agentConfig: {
      enableConceptIdeation: agentConfig.enableConceptIdeation,
      enableSafetyPreflight: agentConfig.enableSafetyPreflight,
      enableAutoStyleSuggestion: agentConfig.enableAutoStyleSuggestion,
      defaultStyle: agentConfig.defaultStyle,
      styles: agentConfig.styles,
      quickChips: agentConfig.quickChips,
      moods: agentConfig.moods,
      lighting: agentConfig.lighting,
      compositions: agentConfig.compositions,
      colorPalettes: agentConfig.colorPalettes,
      aspectRatios: agentConfig.aspectRatios,
    },
    ...(effectiveAvailable
      ? {}
      : {
          message: !agentConfig.enabled
            ? 'Image generation is currently disabled by an administrator.'
            : 'The free image renderer has not been set up yet.',
        }),
  }, { headers: NO_STORE });
}

export async function POST(req: NextRequest) {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) return failure(401, 'SIGN_IN', 'Sign in to generate images.');

  const { config: agentConfig } = await getImageAgentConfig();
  if (!agentConfig.enabled) {
    return failure(503, 'DISABLED', 'Image generation is currently disabled by an administrator.');
  }

  const config = getImageRendererConfig();
  if (!config) return failure(503, 'NOT_CONFIGURED', 'The free image renderer has not been set up yet.');

  if (Number(req.headers.get('content-length') || 0) > 24_000) {
    return failure(413, 'INVALID_INPUT', 'The image request is too large.');
  }
  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 24_000) return failure(413, 'INVALID_INPUT', 'The image request is too large.');
    body = JSON.parse(raw);
  } catch {
    return failure(400, 'INVALID_INPUT', 'Enter a valid image prompt.');
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return failure(400, 'INVALID_INPUT', 'Check the prompt, image model, and size.');

  const userId = auth.uid;
  // Per-process duplicate protection. The provider's Free plan is the hard spend ceiling.
  if (inFlight.has(userId)) return failure(409, 'ALREADY_GENERATING', 'An image is already generating. Wait for it to finish.');
  inFlight.add(userId);
  try {
    const limit = await checkRateLimit(userId, 'image');
    if (!limit.success) {
      return failure(429, 'RATE_LIMIT', 'Too many image requests. Wait a moment and try again.', {
        'Retry-After': String(Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))),
      });
    }
    const { requestId, ...settings } = parsed.data;
    const imageUrl = await withLegacyQuota(userId,'image',8192,()=>renderCleanImage(config, settings),undefined,requestId);
    return NextResponse.json({
      imageUrl,
      requestId,
      provider: CLEAN_IMAGE_MODEL.provider,
      model: CLEAN_IMAGE_MODEL.label,
      modelId: CLEAN_IMAGE_MODEL.id,
    }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof LegacyQuotaError) return failure(error.status, 'USAGE_LIMIT', error.message);
    if (error instanceof ImageRenderError) return failure(error.status, error.code, error.message);
    return failure(503, 'UNAVAILABLE', 'The image renderer is unavailable. Your prompt is unchanged.');
  } finally {
    inFlight.delete(userId);
  }
}
