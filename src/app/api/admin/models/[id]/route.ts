import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { deleteModel, getModelById, updateModel } from '@/server/models/model-store';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };
const UpdateModelSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  icon: z.string().max(120).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  url: z.string().max(2048).optional().nullable(),
  apiKey: z.string().max(1024).optional().nullable(),
  provider: z.string().max(80).optional().nullable(),
  type: z.enum(['text', 'image', 'embedding', 'audio']).optional(),
  isActive: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
});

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
    console.error('[GET /api/admin/models/[id]] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to fetch model' },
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
    const raw = await req.json();
    const parsed = UpdateModelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid model update payload' },
        { status: 400, headers: NO_STORE }
      );
    }
    const body = parsed.data;
    const updated = await updateModel(id, {
      name: body.name,
      model: body.model,
      icon: body.icon ?? undefined,
      description: body.description ?? undefined,
      url: body.url ?? undefined,
      apiKey: body.apiKey ?? undefined,
      provider: body.provider ?? undefined,
      type: body.type,
      isActive: body.isActive,
      metadata: body.metadata,
    });
    return NextResponse.json({ model: updated }, { headers: NO_STORE });
  } catch (error) {
    console.error('[PATCH /api/admin/models/[id]] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to update model' },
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
    console.error('[DELETE /api/admin/models/[id]] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to delete model' },
      { status: 500, headers: NO_STORE }
    );
  }
}
