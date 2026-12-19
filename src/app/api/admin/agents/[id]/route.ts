import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest, getSupabaseAdmin } from '@/lib/supabase-server';
import {
  validateAgentDraft,
  type AgentRoutingConfig,
  type AgentTestSummary,
  type ImageStudioAgentConfig,
} from '@/lib/agent-workspace';
import { getAgentCatalog, getAppAgentById } from '@/server/agents/agent-workspace-store';
import { enhanceImagePrompt } from '@/ai/flows/enhance-image-prompt';
import { runImagePromptPreflight } from '@/lib/image-agent-config';
import { getImageRendererConfig, renderCleanImage } from '@/server/images/cloudflare-image';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  const { id } = await context.params;
  const result = await getAppAgentById(id);
  if (!result.agent) {
    return NextResponse.json({ error: 'Agent not found.' }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json(result, { headers: NO_STORE });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  const { id } = await context.params;
  const existing = await getAppAgentById(id);
  if (!existing.agent) {
    return NextResponse.json({ error: 'Agent not found.' }, { status: 404, headers: NO_STORE });
  }
  if (!existing.persisted) {
    return NextResponse.json(
      { error: 'Database agent tables are not available yet. Run pending Supabase migrations first.' },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: {
    name?: string;
    draftConfig?: Record<string, unknown>;
    routing?: AgentRoutingConfig;
    status?: 'paused' | 'live';
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const supabase = getSupabaseAdmin();

  // Handle pause / resume directly without modifying draft_config
  if (body.status && (body.status === 'paused' || body.status === 'live') && !body.draftConfig) {
    if (body.status === 'live' && !existing.agent.publishedConfig) {
      return NextResponse.json(
        { error: 'Test and publish a draft before activating this agent.' },
        { status: 400, headers: NO_STORE }
      );
    }
    const { error } = await supabase
      .from('app_agents' as never)
      .update({ status: body.status, updated_at: new Date().toISOString() } as never)
      .eq('id', id);
    if (error) {
      return NextResponse.json({ error: 'Could not update agent status.' }, { status: 500, headers: NO_STORE });
    }
    await supabase.from('app_agent_history' as never).insert({
      agent_id: id,
      revision: existing.agent.publishedRevision || existing.agent.draftRevision,
      action: body.status === 'paused' ? 'paused' : 'resumed',
      config: existing.agent.publishedConfig || existing.agent.draftConfig,
      routing: existing.agent.routing,
      actor: auth.uid,
    } as never);
    return NextResponse.json(await getAppAgentById(id), { headers: NO_STORE });
  }

  const nextDraft = body.draftConfig || (existing.agent.draftConfig as unknown as Record<string, unknown>);
  const fieldErrors = validateAgentDraft(existing.agent.capability, nextDraft);
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { error: 'Please fix the highlighted fields.', fieldErrors },
      { status: 400, headers: NO_STORE }
    );
  }

  const nextName =
    typeof body.name === 'string' && body.name.trim()
      ? body.name.trim().slice(0, 64)
      : existing.agent.name;
  const nextRouting = body.routing || existing.agent.routing;
  const nextRevision = existing.agent.draftRevision + 1;

  const { error } = await supabase
    .from('app_agents' as never)
    .update({
      name: nextName,
      draft_config: nextDraft,
      routing: nextRouting,
      draft_revision: nextRevision,
      updated_at: new Date().toISOString(),
    } as never)
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: 'Could not save draft.' }, { status: 500, headers: NO_STORE });
  }

  return NextResponse.json(await getAppAgentById(id), { headers: NO_STORE });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  const { id } = await context.params;
  const existing = await getAppAgentById(id);
  if (!existing.agent) {
    return NextResponse.json({ error: 'Agent not found.' }, { status: 404, headers: NO_STORE });
  }
  if (!existing.persisted) {
    return NextResponse.json(
      { error: 'Database agent tables are not available yet. Run pending Supabase migrations first.' },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: { action?: 'test' | 'publish' | 'rollback'; sampleInput?: string; historyId?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const supabase = getSupabaseAdmin();

  if (body.action === 'publish') {
    if (existing.agent.lastTestedRevision !== existing.agent.draftRevision) {
      return NextResponse.json(
        { error: 'Test the latest saved draft revision before publishing.' },
        { status: 400, headers: NO_STORE }
      );
    }
    const { error } = await supabase.rpc('publish_app_agent' as never, {
      p_agent_id: id,
      p_actor: auth.uid,
    } as never);
    if (error) {
      return NextResponse.json({ error: error.message || 'Publish failed.' }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json(await getAppAgentById(id), { headers: NO_STORE });
  }

  if (body.action === 'rollback') {
    if (!body.historyId) {
      return NextResponse.json({ error: 'historyId is required.' }, { status: 400, headers: NO_STORE });
    }
    const { error } = await supabase.rpc('rollback_app_agent' as never, {
      p_agent_id: id,
      p_history_id: body.historyId,
      p_actor: auth.uid,
    } as never);
    if (error) {
      return NextResponse.json({ error: error.message || 'Rollback failed.' }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json(await getAppAgentById(id), { headers: NO_STORE });
  }

  if (body.action === 'test') {
    const sample = (body.sampleInput || '').trim();
    if (!sample) {
      return NextResponse.json({ error: 'Enter sample input to run a test.' }, { status: 400, headers: NO_STORE });
    }

    const agent = existing.agent;
    const testedAt = new Date().toISOString();
    let testSummary: AgentTestSummary;

    try {
      if (agent.capability !== 'image_studio') {
        throw new Error('Unsupported agent capability.');
      }
      const cfg = agent.draftConfig as ImageStudioAgentConfig;
      const { catalog } = await getAgentCatalog();
      const styleOpt = catalog.styles.find(s => s.value === cfg.defaultStyle);
      const preflight = cfg.enableSafetyPreflight ? runImagePromptPreflight(sample) : null;
      const enhanced = await enhanceImagePrompt({
        prompt: preflight?.cleanedPrompt || sample,
        style: cfg.defaultStyle,
        styleHint: styleOpt?.promptHint,
        customInstruction: cfg.customInstruction,
        maxPromptWords: cfg.maxPromptWords,
        enableAutoStyleSuggestion: cfg.enableAutoStyleSuggestion,
      });
      const rendererCfg = getImageRendererConfig();
      if (!rendererCfg) {
        testSummary = {
          ok: false,
          summary: 'Prompt refined, but image renderer is not configured.',
          outputPreview: enhanced.enhancedPrompt,
          error: 'Cloudflare Workers AI image renderer is not configured on this server.',
          testedAt,
        };
      } else {
        const width = cfg.defaultAspectRatio === '9:16' ? 576 : 1024;
        const height = cfg.defaultAspectRatio === '16:9' ? 576 : 1024;
        const imageUrl = await renderCleanImage(rendererCfg, {
          prompt: enhanced.enhancedPrompt,
          width,
          height,
          style: cfg.defaultStyle,
        });
        testSummary = {
          ok: true,
          summary: `Rendered ${width}×${height} image with ${cfg.model}.`,
          outputPreview: enhanced.enhancedPrompt,
          imageUrl,
          testedAt,
        };
      }
    } catch (err) {
      testSummary = {
        ok: false,
        summary: 'Draft test failed.',
        error: err instanceof Error ? err.message : 'Test execution failed.',
        testedAt,
      };
    }

    await supabase
      .from('app_agents' as never)
      .update({
        last_tested_revision: testSummary.ok ? agent.draftRevision : null,
        last_tested_at: testedAt,
        last_test_summary: testSummary,
        updated_at: testedAt,
      } as never)
      .eq('id', id);

    const updated = await getAppAgentById(id);
    return NextResponse.json({ ...updated, testSummary }, { status: testSummary.ok ? 200 : 422, headers: NO_STORE });
  }

  return NextResponse.json({ error: 'Invalid action.' }, { status: 400, headers: NO_STORE });
}
