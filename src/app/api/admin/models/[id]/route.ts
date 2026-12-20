import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { deleteModel, getModelById, updateModel } from '@/server/models/model-store';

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
    const model = await getModelById(id);
    if (!model) {
      return NextResponse.json({ error: 'Model not found' }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ model }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch model' },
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
    const updated = await updateModel(id, {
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
    return NextResponse.json({ model: updated }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update model' },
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
    await deleteModel(id);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete model' },
      { status: 500, headers: NO_STORE }
    );
  }
}
