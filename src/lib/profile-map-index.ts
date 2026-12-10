import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnalyticsMapRow } from '@/lib/profile-analytics';

export type ProfileIndexRow = AnalyticsMapRow & {
    topic?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
    publicationViews?: number | null;
};

const MAPS_PER_PAGE = 8;

export async function loadProfileMapPage(client: SupabaseClient, userId: string, page: number, includeSubMaps: boolean, signal: AbortSignal) {
    let query = client.from('mindmaps')
        .select('id, topic, created_at, updated_at, source_file_type, source_url, is_sub_map, parent_map_id, mode, depth, ai_persona, node_count, is_public')
        .eq('user_id', userId);
    if (!includeSubMaps) query = query.or('is_sub_map.is.null,is_sub_map.eq.false').is('parent_map_id', null);
    const offset = page * MAPS_PER_PAGE;
    const { data, error } = await query
        .order('updated_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })
        .range(offset, offset + MAPS_PER_PAGE)
        .abortSignal(signal);
    if (error) throw error;
    const batch: ProfileIndexRow[] = data || [];
    const maps = batch.slice(0, MAPS_PER_PAGE);
    const publishedIds = maps.filter(map => map.is_public).map(map => map.id);
    if (publishedIds.length) {
        const { data: countRows } = await client.from('public_mindmaps')
            .select('id, public_views, views')
            .eq('original_author_id', userId)
            .in('id', publishedIds)
            .abortSignal(signal);
        const views = new Map((countRows || []).map(row => [row.id, row.public_views ?? row.views]));
        for (const map of maps) if (map.is_public) map.publicationViews = views.get(map.id) ?? null;
    }
    return { maps, hasNext: batch.length > MAPS_PER_PAGE };
}
