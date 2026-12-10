import { getAdminStats, getMindmapsList } from '@/server/admin/admin.service';
import { getSupabaseAdmin } from '@/lib/supabase-server';

jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: jest.fn() }));

it('uses the deletion event log and reads every page of active maps', async () => {
    const eventFilter = jest.fn().mockResolvedValue({ count: 2, error: null });
    const range = jest.fn().mockResolvedValueOnce({ data: [{ node_count: 4, is_public: true }], error: null })
        .mockResolvedValueOnce({ data: [{ node_count: 9, is_public: false }], error: null })
        .mockResolvedValueOnce({ data: [], error: null });
    jest.mocked(getSupabaseAdmin).mockReturnValue({
        from: (table: string) => ({ select: () => table === 'user_events' ? { eq: eventFilter } : { order: () => ({ range }) } }),
    } as never);
    await expect(getAdminStats()).resolves.toMatchObject({
        totalCreated: 4, activeCount: 2, deletedCount: 2, publicCount: 1, privateCount: 1, totalNodes: 13,
    });
    expect(eventFilter).toHaveBeenCalledWith('event_type', 'map_deleted');
});

it('reads views from the published map, not from nonexistent private-map columns', async () => {
    const query = { order: jest.fn(), range: jest.fn().mockResolvedValue({ data: [{ id: 'one', is_public: true }], count: 1, error: null }) };
    query.order.mockReturnValue(query);
    const inIds = jest.fn().mockResolvedValue({ data: [{ id: 'one', public_views: 7, views: 2 }], error: null });
    jest.mocked(getSupabaseAdmin).mockReturnValue({
        from: (table: string) => ({ select: () => table === 'public_mindmaps' ? { in: inIds } : query }),
    } as never);
    await expect(getMindmapsList()).resolves.toMatchObject({ data: [{ id: 'one', views: 7, isDeleted: false }], total: 1, hasMore: false });
    expect(inIds).toHaveBeenCalledWith('id', ['one']);
});
