import type { SupabaseClient } from '@supabase/supabase-js';

export type AnalyticsMapRow = {
    id: string;
    is_sub_map?: boolean | null;
    parent_map_id?: string | null;
    node_count?: number | null;
    is_public?: boolean | null;
    mode?: string | null;
    depth?: string | null;
    source_file_type?: string | null;
    source_url?: string | null;
    ai_persona?: string | null;
};

export const PROFILE_MAP_BATCH = 250;

function countLabel(value: string | null | undefined, aliases: Record<string, string>, fallback = 'Not recorded') {
    const key = value?.trim().toLowerCase();
    if (!key) return fallback;
    return Object.hasOwn(aliases, key) ? aliases[key] : 'Other';
}

const MODE = { single: 'Create Map', multi: 'Combine Sources', compare: 'Saved comparison' };
const DEPTH = { low: 'Quick', quick: 'Quick', medium: 'Balanced', balanced: 'Balanced', deep: 'Detailed', detailed: 'Detailed' };
const SOURCE = { text: 'Text', pdf: 'PDF', image: 'Image', website: 'Website', url: 'Website', youtube: 'YouTube', multi: 'Multiple sources', doc: 'Document', docx: 'Document', document: 'Document' };
const PERSONA = { teacher: 'Teacher', concise: 'Concise', creative: 'Creative', sage: 'Cognitive Sage', 'cognitive sage': 'Cognitive Sage' };

export function profileSourceLabel(map: Pick<AnalyticsMapRow, 'source_file_type' | 'source_url' | 'mode'>) {
    if (map.source_file_type?.trim()) return countLabel(map.source_file_type, SOURCE);
    if (map.mode === 'multi') return 'Multiple sources';
    try {
        const host = map.source_url ? new URL(map.source_url).hostname.toLowerCase() : '';
        if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) return 'YouTube';
        if (host) return 'Website';
    } catch { /* A malformed URL does not identify a source type. */ }
    // Use Text for maps with no usable source metadata. This is a display
    // category only and does not change stored provenance.
    return 'Text';
}

export const profileModeLabel = (value: AnalyticsMapRow['mode']) => countLabel(value, MODE);
export const profileStoredModeLabel = (map: Pick<AnalyticsMapRow, 'mode' | 'source_file_type'>) =>
    map.mode !== 'compare' && map.source_file_type?.trim().toLowerCase() === 'multi' ? MODE.multi : profileModeLabel(map.mode);
export const profileDepthLabel = (value: AnalyticsMapRow['depth']) => countLabel(value, DEPTH);
export const profilePersonaLabel = (value: AnalyticsMapRow['ai_persona']) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    const key = trimmed.toLowerCase();
    if (!key) return 'Not recorded';
    return Object.hasOwn(PERSONA, key) ? PERSONA[key as keyof typeof PERSONA] : trimmed;
};

export function summarizeProfileMaps(rows: AnalyticsMapRow[]) {
    const roots = rows.filter(row => !row.is_sub_map && !row.parent_map_id);
    const nested = rows.filter(row => row.is_sub_map || row.parent_map_id);
    const withNodes = roots.filter(row => typeof row.node_count === 'number' && row.node_count >= 0);
    const nodes = withNodes.reduce((sum, row) => sum + (row.node_count ?? 0), 0);
    const attached = nested.filter(row => row.parent_map_id);
    const parents = new Set(attached.map(row => row.parent_map_id)).size;
    const published = rows.filter(row => row.is_public).length;
    const makeBreakdown = (labels: string[], lookup: (row: AnalyticsMapRow) => string) => {
        const counts = new Map(labels.map(label => [label, 0]));
        for (const row of rows) {
            const label = lookup(row);
            counts.set(label, (counts.get(label) ?? 0) + 1);
        }
        return Array.from(counts, ([label, count]) => ({ label, count }));
    };
    return {
        maps: roots.length, subMaps: nested.length, nodes: withNodes.length ? nodes : null,
        averageNodes: withNodes.length ? Math.round(nodes / withNodes.length) : null,
        parents, averagePerParent: parents ? Math.round(attached.length / parents * 10) / 10 : null,
        published, notPublished: rows.length - published,
        publishedPercent: rows.length ? Math.round(published / rows.length * 100) : null,
        modes: makeBreakdown(Object.values(MODE), profileStoredModeLabel),
        depths: makeBreakdown(['Quick', 'Balanced', 'Detailed'], row => profileDepthLabel(row.depth)),
        sources: makeBreakdown(['Text', 'PDF', 'Website', 'Image', 'YouTube', 'Multiple sources', 'Document'], profileSourceLabel),
        personas: makeBreakdown(Object.values(PERSONA), row => profilePersonaLabel(row.ai_persona)),
    };
}

export async function loadProfileAnalytics(client: SupabaseClient, userId: string, signal: AbortSignal) {
    const rows: AnalyticsMapRow[] = [];
    let after: string | undefined;
    for (;;) {
        if (signal.aborted) throw new Error('Cancelled');
        let query = client.from('mindmaps')
            .select('id, is_sub_map, parent_map_id, node_count, is_public, mode, depth, source_file_type, source_url, ai_persona')
            .eq('user_id', userId);
        if (after) query = query.gt('id', after);
        const { data, error } = await query.order('id', { ascending: true }).limit(PROFILE_MAP_BATCH).abortSignal(signal);
        if (error) throw error;
        const batch = data || [];
        rows.push(...batch);
        if (!batch.length) return summarizeProfileMaps(rows);
        after = batch.at(-1)?.id;
    }
}

export async function loadRecordedMapCreations(client: SupabaseClient, userId: string, signal: AbortSignal) {
    const { count, error } = await client.from('user_events').select('id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('event_type', 'map_created')
        .or('event_data->>is_sub_map.is.null,event_data->>is_sub_map.eq.false')
        .is('event_data->>parent_map_id', null).abortSignal(signal);
    if (error || count === null) throw error || new Error('Creation count unavailable');
    return count;
}
