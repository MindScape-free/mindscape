import { loadProfileAnalytics, loadRecordedMapCreations, PROFILE_MAP_BATCH, summarizeProfileMaps } from '@/lib/profile-analytics';
import { loadProfileMapPage } from '@/lib/profile-map-index';

it('keeps all analytics factual for mixed maps, including historical comparisons', () => {
    const result = summarizeProfileMaps([
        { id: '1', mode: 'compare', depth: 'medium', node_count: 12, is_public: true, ai_persona: 'Cognitive Sage', source_url: 'https://youtu.be/example' },
        { id: '2', mode: 'single', depth: 'quick', node_count: 0 },
        { id: '3', mode: 'multi', parent_map_id: '1', node_count: 99, source_file_type: 'docx' },
        { id: '4', is_sub_map: true, parent_map_id: '1' },
        { id: '5', is_sub_map: true },
    ]);
    expect(result).toMatchObject({ maps: 2, nodes: 12, averageNodes: 6, parents: 1, subMaps: 3, averagePerParent: 2, published: 1, notPublished: 4, publishedPercent: 20 });
    expect(result.modes).toContainEqual({ label: 'Saved comparison', count: 1 });
    expect(result.sources).toContainEqual({ label: 'YouTube', count: 1 });
    expect(result.sources).toContainEqual({ label: 'Text', count: 3 });
    expect(result.sources).not.toContainEqual(expect.objectContaining({ label: 'Not recorded' }));
    expect(result.sources).toContainEqual({ label: 'Document', count: 1 });
    expect(result.personas).toContainEqual({ label: 'Cognitive Sage', count: 1 });
    expect(result.depths).toContainEqual({ label: 'Not recorded', count: 3 });
    expect(summarizeProfileMaps([{ id: 'n' }]).averageNodes).toBeNull();
});

it('counts through more than one map batch instead of reporting only visible rows', async () => {
    const initial = Array.from({ length: PROFILE_MAP_BATCH }, (_, index) => ({ id: 'id-' + index }));
    const q = {
        select: jest.fn(), eq: jest.fn(), gt: jest.fn(), order: jest.fn(), limit: jest.fn(),
        abortSignal: jest.fn().mockResolvedValueOnce({ data: initial }).mockResolvedValueOnce({ data: [{ id: 'last' }] }).mockResolvedValueOnce({ data: [] }),
    };
    for (const method of ['select', 'eq', 'gt', 'order', 'limit'] as const) q[method].mockReturnValue(q);
    await expect(loadProfileAnalytics({ from: () => q } as never, 'owner', new AbortController().signal)).resolves.toMatchObject({ maps: PROFILE_MAP_BATCH + 1 });
    expect(q.eq).toHaveBeenCalledWith('user_id', 'owner');
    expect(q.gt).toHaveBeenCalledWith('id', initial.at(-1)?.id);
});

it('reads recorded top-level creations separately from current saved maps', async () => {
    const q = { select: jest.fn(), eq: jest.fn(), or: jest.fn(), is: jest.fn(), abortSignal: jest.fn().mockResolvedValue({ count: 99 }) };
    for (const method of ['select', 'eq', 'or', 'is'] as const) q[method].mockReturnValue(q);
    await expect(loadRecordedMapCreations({ from: () => q } as never, 'owner', new AbortController().signal)).resolves.toBe(99);
    expect(q.eq).toHaveBeenCalledWith('event_type', 'map_created');
    expect(q.is).toHaveBeenCalledWith('event_data->>parent_map_id', null);
});

it('paginates saved maps, retaining the canonical Community view count', async () => {
    const index = { select: jest.fn(), eq: jest.fn(), or: jest.fn(), is: jest.fn(), order: jest.fn(), range: jest.fn(), abortSignal: jest.fn().mockResolvedValue({ data: Array.from({ length: 9 }, (_, n) => ({ id: 'map-' + n, is_public: n === 0 })) }) };
    for (const method of ['select', 'eq', 'or', 'is', 'order', 'range'] as const) index[method].mockReturnValue(index);
    const published = { select: jest.fn(), eq: jest.fn(), in: jest.fn(), abortSignal: jest.fn().mockResolvedValue({ data: [{ id: 'map-0', views: 3, public_views: 47 }] }) };
    for (const method of ['select', 'eq', 'in'] as const) published[method].mockReturnValue(published);
    const client = { from: (table: string) => table === 'mindmaps' ? index : published };
    const result = await loadProfileMapPage(client as never, 'owner', 1, false, new AbortController().signal);
    expect(result.maps).toHaveLength(8);
    expect(result.hasNext).toBe(true);
    expect(result.maps[0].publicationViews).toBe(47);
    expect(index.range).toHaveBeenCalledWith(8, 16);
    expect(index.is).toHaveBeenCalledWith('parent_map_id', null);
    expect(published.eq).toHaveBeenCalledWith('original_author_id', 'owner');
});

it('recognizes saved Combine Sources maps whose old mode field still says single', () => {
    const analytics = summarizeProfileMaps([{ id: 'legacy', mode: 'single', source_file_type: 'multi' }]);
    expect(analytics.sources).toContainEqual({ label: 'Multiple sources', count: 1 });
    expect(analytics.modes).toContainEqual({ label: 'Combine Sources', count: 1 });
});

it('groups source-less comparisons and sub-maps as Text without overriding known sources', () => {
    const result = summarizeProfileMaps([
        { id: 'old-comparison', mode: 'compare' },
        { id: 'linked-sub-map', mode: 'single', parent_map_id: 'old-comparison' },
        { id: 'unlinked-sub-map', is_sub_map: true },
        { id: 'comparison-with-link', mode: 'compare', source_url: 'https://youtu.be/example' },
        { id: 'pdf-sub-map', is_sub_map: true, source_file_type: 'pdf' },
        { id: 'unknown' },
        { id: 'invalid-old-link', source_url: 'not a URL' },
    ]);
    expect(result.sources).toEqual(expect.arrayContaining([
        { label: 'Text', count: 5 },
        { label: 'YouTube', count: 1 },
        { label: 'PDF', count: 1 },
    ]));
    expect(result.sources.some(source => source.label === 'Not recorded')).toBe(false);
});
