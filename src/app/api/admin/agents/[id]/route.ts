import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { deleteAgent, getAgentById, updateAgent } from '@/server/agents/agent-store';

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
    const body = await req.json();
    const updated = await updateAgent(id, {
      name: body.name,
      icon: body.icon,
      description: body.description,
      systemPrompt: body.systemPrompt,
      modelId: body.modelId,
      category: body.category,
      isActive: body.isActive,
      metadata: body.metadata,
    });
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
    await deleteAgent(id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}
