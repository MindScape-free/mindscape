import { NextRequest, NextResponse } from 'next/server';
import { listAgents } from '@/server/agents/agent-store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;
    const agents = await listAgents({ category, activeOnly: true });

    const safeAgents = agents.map((a) => ({
      id: a.id,
      name: a.name,
      icon: a.icon,
      description: a.description,
      category: a.category,
      categories: a.categories,
      provider: a.provider,
      metadata: a.metadata,
      model: !a.provider && a.model
        ? {
            id: a.model.id,
            name: a.model.name,
            model: a.model.model,
            provider: a.model.provider,
            type: a.model.type,
          }
        : null,
    }));

    return NextResponse.json({ agents: safeAgents });
  } catch (error) {
    console.error('[GET /api/agents] Failed to list agents:', error);
    return NextResponse.json(
      { error: 'Failed to list agents' },
      { status: 500 }
    );
  }
}
