import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest, getSupabaseAdmin } from '@/lib/supabase-server';
import { CLEAN_IMAGE_MODEL, getImageRendererConfig } from '@/server/images/cloudflare-image';
import { getImageAgentConfig, saveImageAgentConfig } from '@/server/images/image-agent-settings';
import {
  DEFAULT_IMAGE_AGENT_CONFIG,
  IMAGE_AGENT_ID,
  runImagePromptPreflight,
} from '@/lib/image-agent-config';
import { enhanceImagePrompt, ideateImageConcepts } from '@/ai/flows/enhance-image-prompt';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };

async function getRecentImageTelemetry() {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('ai_calls')
      .select('id, task_type, provider, model, duration_ms, was_error, created_at')
      .in('task_type', ['enhance-image-prompt', 'image'])
      .order('created_at', { ascending: false })
      .limit(15);
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Forbidden' }, { status: auth.uid ? 403 : 401, headers: NO_STORE });
  }

  const [{ config, persisted }, recentCalls] = await Promise.all([
    getImageAgentConfig(),
    getRecentImageTelemetry(),
  ]);

  return NextResponse.json(
    {
      id: IMAGE_AGENT_ID,
      name: 'Image Studio Director',
      rendererAvailable: getImageRendererConfig() !== null,
      model: CLEAN_IMAGE_MODEL,
      config,
      persisted,
      recentCalls,
    },
    { headers: NO_STORE }
  );
}

export async function PUT(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Forbidden' }, { status: auth.uid ? 403 : 401, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const saved = await saveImageAgentConfig(body, auth.uid);
  return NextResponse.json(
    {
      config: saved.config,
      persisted: saved.persisted,
      ...(saved.error ? { warning: saved.error } : {}),
    },
    { headers: NO_STORE }
  );
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Forbidden' }, { status: auth.uid ? 403 : 401, headers: NO_STORE });
  }

  let body: { prompt?: string; style?: string; target?: 'node' | 'thumbnail' };
  try {
    body = (await req.json()) as { prompt?: string; style?: string; target?: 'node' | 'thumbnail' };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const prompt = (body.prompt || '').trim();
  if (!prompt) {
    return NextResponse.json({ error: 'Enter a test topic or prompt.' }, { status: 400, headers: NO_STORE });
  }

  const { config } = await getImageAgentConfig();
  const preflight = config.enableSafetyPreflight ? runImagePromptPreflight(prompt) : null;
  const style = body.style || config.defaultStyle;
  const target = body.target === 'thumbnail' ? 'thumbnail' : 'node';
  const matchedStyle = config.styles.find(s => s.value === style);

  const [enhanced, ideated] = await Promise.all([
    enhanceImagePrompt({
      prompt,
      style,
      styleHint: matchedStyle?.promptHint,
      customInstruction: config.customInstruction,
      maxPromptWords: config.maxPromptWords,
      enableAutoStyleSuggestion: config.enableAutoStyleSuggestion,
    }),
    config.enableConceptIdeation
      ? ideateImageConcepts({
          nodeName: prompt,
          target,
          style,
          ideationInstruction: config.ideationInstruction,
          availableStyles: config.styles.filter(s => s.value !== 'none').map(s => s.label),
        })
      : Promise.resolve({ concepts: [] }),
  ]);

  return NextResponse.json(
    {
      enhancedPrompt: enhanced.enhancedPrompt,
      concepts: ideated.concepts,
      preflight,
    },
    { headers: NO_STORE }
  );
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error || 'Forbidden' }, { status: auth.uid ? 403 : 401, headers: NO_STORE });
  }

  const saved = await saveImageAgentConfig(DEFAULT_IMAGE_AGENT_CONFIG, auth.uid);
  return NextResponse.json(
    {
      config: saved.config,
      persisted: saved.persisted,
      ...(saved.error ? { warning: saved.error } : {}),
    },
    { headers: NO_STORE }
  );
}
