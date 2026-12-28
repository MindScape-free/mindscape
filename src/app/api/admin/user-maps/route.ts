import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin, verifyAdminRequest } from '@/lib/supabase-server';
import { collectDatabasePages } from '@/lib/database-pages';

const headers = { 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAdminRequest(request);
    if (!auth.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers });
    const userId = request.nextUrl.searchParams.get('userId');
    if (!userId || !UUID.test(userId)) return NextResponse.json({ error: 'Invalid user ID' }, { status: 400, headers });

    const supabase = getSupabaseAdmin();
    const [maps, publicMaps] = await Promise.all([
      collectDatabasePages((offset, size) => supabase.from('mindmaps')
        .select('id,topic,created_at,updated_at,node_count,is_public,is_sub_map,parent_map_id,depth,mode,ai_persona,source_file_type,source_url')
        .eq('user_id', userId).order('updated_at', { ascending: false }).order('id').range(offset, offset + size - 1)),
      collectDatabasePages((offset, size) => supabase.from('public_mindmaps')
        .select('id,public_views').eq('original_author_id', userId).eq('is_public', true)
        .order('id').range(offset, offset + size - 1)),
    ]);
    const publicViews = new Map(publicMaps.map(row => [row.id, row.public_views]));
    const summaries = maps.map(row => ({
      id: row.id,
      topic: row.topic,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      nodeCount: row.node_count || 0,
      isPublic: row.is_public === true,
      hasPublishedCopy: publicViews.has(row.id),
      publicViews: publicViews.get(row.id) || 0,
      isSubMap: row.is_sub_map === true,
      parentMapId: row.parent_map_id,
      depth: row.depth,
      mode: row.mode,
      aiPersona: row.ai_persona,
      sourceFileType: row.source_url?.includes('youtube.com') || row.source_url?.includes('youtu.be')
        ? 'youtube' : row.source_file_type || (row.source_url ? 'website' : 'text'),
    }));
    // Do not return the workspace content, source URLs, pinned messages or attachments.
    return NextResponse.json({ maps: summaries }, { headers });
  } catch {
    return NextResponse.json({ error: 'Could not load map summaries.' }, { status: 500, headers });
  }
}
