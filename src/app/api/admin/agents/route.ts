import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { createAgent, listAgents } from '@/server/agents/agent-store';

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
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list agents' },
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
    const body = await req.json();
    if (!body?.name?.trim()) {
      return NextResponse.json(
        { error: 'name is required' },
        { status: 400, headers: NO_STORE }
      );
    }

    const agent = await createAgent({
      name: body.name,
      icon: body.icon,
      description: body.description,
      systemPrompt: body.systemPrompt,
      modelId: body.modelId,
      category: body.category,
      isActive: body.isActive,
      metadata: body.metadata,
    });

    return NextResponse.json({ agent }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create agent' },
      { status: 500, headers: NO_STORE }
    );
  }
}
