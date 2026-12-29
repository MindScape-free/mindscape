import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { createAgent, listAgents } from '@/server/agents/agent-store';
import { agentDraftInput } from '@/server/agents/agent-input';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;
    const activeOnly = searchParams.get('active') === 'true';
    const agents = await listAgents({ category, activeOnly });
    return NextResponse.json({ agents }, { headers: NO_STORE });
  } catch (error) {
    console.error('[GET /api/admin/agents] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to list agents' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error || 'Forbidden' },
      { status: auth.uid ? 403 : 401, headers: NO_STORE }
    );
  }

  try {
    const parsed = agentDraftInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter an agent name, enter a valid icon, and select a valid job.' }, { status: 400, headers: NO_STORE });
    }
    const agent = await createAgent(parsed.data);

    return NextResponse.json({ agent }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error('[POST /api/admin/agents] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to create agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}
