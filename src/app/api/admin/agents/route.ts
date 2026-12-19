import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest, getSupabaseAdmin } from '@/lib/supabase-server';
import {
  defaultConfigForCapability,
  type AgentCapability,
} from '@/lib/agent-workspace';
import { getConnectedProviders, listAppAgents } from '@/server/agents/agent-workspace-store';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };
const VALID_CAPABILITIES = new Set<AgentCapability>(['image_studio']);

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  const { agents, persisted } = await listAppAgents();
  return NextResponse.json(
    {
      agents,
      persisted,
      connectedProviders: getConnectedProviders(),
    },
    { headers: NO_STORE }
  );
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  let body: { name?: unknown; capability?: unknown };
  try {
    body = (await req.json()) as { name?: unknown; capability?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400, headers: NO_STORE });
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 64) : '';
  const capability = body.capability as AgentCapability;
  if (!name) {
    return NextResponse.json({ error: 'Agent name is required.' }, { status: 400, headers: NO_STORE });
  }
  if (!VALID_CAPABILITIES.has(capability)) {
    return NextResponse.json({ error: 'Unsupported agent capability.' }, { status: 400, headers: NO_STORE });
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const id = `agent-${slug || 'custom'}-${Date.now().toString(36)}`;
  const draftConfig = defaultConfigForCapability(capability);

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('app_agents' as never)
      .insert({
        id,
        name,
        capability,
        status: 'draft',
        is_builtin: false,
        draft_config: draftConfig,
        draft_revision: 1,
        routing: { destinations: [], access: 'authenticated', isDefault: false },
      } as never)
      .select('*')
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: 'Database agent tables are not available yet. Run pending Supabase migrations first.' },
        { status: 503, headers: NO_STORE }
      );
    }

    return NextResponse.json({ id, agent: data }, { status: 201, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'Could not reach database to create draft agent.' },
      { status: 503, headers: NO_STORE }
    );
  }
}
