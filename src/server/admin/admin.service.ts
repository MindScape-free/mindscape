import { readDatabasePages } from '@/lib/database-pages';
import { getSupabaseAdmin } from '@/lib/supabase-server';

export interface AdminStats {
  totalCreated: number;
  activeCount: number;
  deletedCount: number;
  publicCount: number;
  privateCount: number;
  totalNodes: number;
  lastUpdatedAt: number;
}

export interface MindmapListItem {
  id: string;
  userId: string;
  title: string;
  summary?: string;
  mode: string;
  depth: string;
  isPublic: boolean;
  isDeleted: boolean;
  nodeCount: number;
  views: number;
  createdAt: number;
  updatedAt: number;
  sourceType?: string;
  persona?: string;
}

function sanitizeTimestamp(value: any): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const date = new Date(value);
    return isNaN(date.getTime()) ? 0 : date.getTime();
  }
  // Handle case where it might be a Supabase/Postgres timestamp object or number
  return 0;
}

export async function getAdminStats(): Promise<AdminStats> {
  const supabase = getSupabaseAdmin();
  
  if (!supabase) {
    throw new Error('Supabase not initialized');
  }

  // Deleted maps are physically removed. Count recorded deletions, not absent columns.
  const deletedRequest = supabase.from('user_events').select('id', { count: 'exact', head: true }).eq('event_type', 'map_deleted');
  const aggregate = async () => {
    let activeCount = 0;
    let publicCount = 0;
    let totalNodes = 0;
    for await (const rows of readDatabasePages((offset, size) => supabase.from('mindmaps')
        .select('node_count, is_public').order('id').range(offset, offset + size - 1))) {
      activeCount += rows.length;
      for (const row of rows) {
        if (row.is_public) publicCount++;
        totalNodes += row.node_count ?? 0;
      }
    }
    return { activeCount, publicCount, totalNodes };
  };
  const [deleted, counts] = await Promise.all([deletedRequest, aggregate()]);
  if (deleted.error || deleted.count == null) throw deleted.error ?? new Error('Deleted map count unavailable');
  return {
    ...counts,
    totalCreated: counts.activeCount + deleted.count,
    deletedCount: deleted.count,
    privateCount: counts.activeCount - counts.publicCount,
    lastUpdatedAt: Date.now(),
  };

}

export async function getMindmapsList(options: {
  limit?: number;
  offset?: number;
} = {}): Promise<{
  data: MindmapListItem[];
  total: number;
  hasMore: boolean;
}> {
  const supabase = getSupabaseAdmin();
  
  if (!supabase) {
    throw new Error('Supabase not initialized');
  }

  const { limit = 20, offset = 0 } = options;

  const { data: rows, count, error } = await supabase
    .from('mindmaps')
    .select('id, user_id, topic, summary, mode, depth, is_public, node_count, created_at, updated_at, source_file_type, ai_persona', { count: 'exact' })
    .order('created_at', { ascending: false, nullsFirst: false })
    .order('id')
    .range(offset, offset + limit - 1);

  if (error || count == null) throw error ?? new Error('Map list count unavailable');

  const ids = (rows ?? []).filter(row => row.is_public).map(row => row.id);
  const views = new Map<string, number>();
  if (ids.length) {
    const { data: published, error: viewsError } = await supabase.from('public_mindmaps')
      .select('id, public_views, views').in('id', ids);
    if (viewsError) throw viewsError;
    for (const item of published ?? []) views.set(item.id, item.public_views ?? item.views ?? 0);
  }

  const data: MindmapListItem[] = (rows || []).map(mapData => ({
    id: mapData.id,
    userId: mapData.user_id || 'unknown',
    title: mapData.topic || 'Untitled',
    summary: mapData.summary || '',
    mode: mapData.mode || 'single',
    depth: mapData.depth || 'medium',
    isPublic: mapData.is_public === true,
    isDeleted: false,
    nodeCount: mapData.node_count || 0,
    views: views.get(mapData.id) ?? 0,
    createdAt: sanitizeTimestamp(mapData.created_at),
    updatedAt: sanitizeTimestamp(mapData.updated_at),
    sourceType: mapData.source_file_type ?? undefined,
    persona: mapData.ai_persona ?? undefined,
  }));

  const total = count || 0;
  const hasMore = offset + data.length < total;

  return { data, total, hasMore };
}
