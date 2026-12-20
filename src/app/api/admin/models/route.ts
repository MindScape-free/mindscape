import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { createModel, listModels } from '@/server/models/model-store';
import type { ModelType } from '@/types/agents';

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
    const activeOnly = searchParams.get('active') === 'true';
    const type = searchParams.get('type') as ModelType | null;
    const models = await listModels({
      activeOnly,
      type: type || undefined,
    });
    return NextResponse.json({ models }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list models' },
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
    if (!body?.name?.trim() || !body?.model?.trim()) {
      return NextResponse.json(
        { error: 'name and model are required' },
        { status: 400, headers: NO_STORE }
      );
    }

    const created = await createModel({
      name: body.name,
      model: body.model,
      icon: body.icon,
      description: body.description,
      url: body.url,
      apiKey: body.apiKey,
      provider: body.provider,
      type: body.type,
      isActive: body.isActive,
      metadata: body.metadata,
    });

    return NextResponse.json({ model: created }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create model' },
      { status: 500, headers: NO_STORE }
    );
  }
}
