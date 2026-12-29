import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { createModel, listModels } from '@/server/models/model-store';
import type { ModelType } from '@/types/agents';

export const runtime = 'nodejs';
const NO_STORE = { 'Cache-Control': 'no-store' };
const ModelTypeSchema = z.enum(['text', 'image', 'embedding', 'audio']);
const CreateModelSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(120),
  model: z.string().trim().min(1, 'model is required').max(200),
  icon: z.string().max(120).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  url: z.string().max(2048).optional().nullable(),
  apiKey: z.string().max(1024).optional().nullable(),
  provider: z.string().max(80).optional().nullable(),
  type: ModelTypeSchema.optional(),
  isActive: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
});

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
    const rawType = searchParams.get('type');
    let type: ModelType | undefined;
    if (rawType) {
      const parsedType = ModelTypeSchema.safeParse(rawType);
      if (!parsedType.success) {
        return NextResponse.json({ error: 'Invalid model type filter' }, { status: 400, headers: NO_STORE });
      }
      type = parsedType.data;
    }
    const models = await listModels({
      activeOnly,
      type,
    });
    return NextResponse.json({ models }, { headers: NO_STORE });
  } catch (error) {
    console.error('[GET /api/admin/models] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to list models' },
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
    const raw = await req.json();
    const parsed = CreateModelSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid model payload' },
        { status: 400, headers: NO_STORE }
      );
    }
    const body = parsed.data;

    const created = await createModel({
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

    return NextResponse.json({ model: created }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error('[POST /api/admin/models] Failed:', error);
    return NextResponse.json(
      { error: 'Failed to create model' },
      { status: 500, headers: NO_STORE }
    );
  }
}
