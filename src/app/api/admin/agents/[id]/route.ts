import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { deleteAgent, getAgentById, updateAgent } from '@/server/agents/agent-store';
import { agentUpdateInput, isAutoAgentCategory, validateAgentIdentity } from '@/server/agents/agent-input';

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

  try {
    const { id } = await context.params;
    const agent = await getAgentById(id);
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ agent }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PATCH(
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

  try {
    const { id } = await context.params;
    const parsed = agentUpdateInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid Agent settings.' }, { status: 400, headers: NO_STORE });
    }
    const current = await getAgentById(id);
    if (!current) return NextResponse.json({ error: 'Agent not found' }, { status: 404, headers: NO_STORE });
    if (!isAutoAgentCategory(current.category)) {
      return NextResponse.json({ error: 'This legacy Agent is read-only here.' }, { status: 409, headers: NO_STORE });
    }
    if (parsed.data.category && parsed.data.category !== current.category) {
      return NextResponse.json({ error: 'Create a new Agent to use a different category.' }, { status: 409, headers: NO_STORE });
    }

    const identityError = validateAgentIdentity(parsed.data, current);
    if (identityError) return NextResponse.json({ error: identityError }, { status: 422, headers: NO_STORE });

    // Keep the exact stored representation when a legacy icon has not changed.
    const changes = { ...parsed.data };
    if (changes.icon === current.icon?.trim()) delete changes.icon;
    const updated = await updateAgent(id, changes);
    return NextResponse.json({ agent: updated }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(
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

  try {
    const { id } = await context.params;
    const current = await getAgentById(id);
    if (!current) return NextResponse.json({ error: 'Agent not found' }, { status: 404, headers: NO_STORE });
    if (!isAutoAgentCategory(current.category)) {
      return NextResponse.json({ error: 'This legacy Agent is read-only here.' }, { status: 409, headers: NO_STORE });
    }
    // Keep the original Agent and any history available for lookup.
    await deleteAgent(id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}
