import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { isAgentProvider, readAgentModelCatalog } from '@/server/agents/model-catalog';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized) return NextResponse.json({ error: auth.error || 'Forbidden' }, { status: auth.uid ? 403 : 401, headers: NO_STORE });

  const params = req.nextUrl.searchParams;
  const provider = params.get('provider');
  const category = params.get('category');
  if (!isAgentProvider(provider) || (category !== 'chat' && category !== 'mindmap')) {
    return NextResponse.json({ error: 'Choose a supported provider and Agent category.' }, { status: 400, headers: NO_STORE });
  }

  const catalog = await readAgentModelCatalog(provider, category, params.get('refresh') === '1');
  return NextResponse.json(catalog, { headers: NO_STORE });
}
