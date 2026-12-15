/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/stats/public/route';
import { getSupabaseAdmin } from '@/lib/supabase-server';

jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: jest.fn(), getConfiguredAdminUserIds: () => [] }));
jest.mock('@/lib/rate-limit', () => ({
    rateLimit: jest.fn(), createRateLimitResponse: () => null, getClientIdentifier: () => 'test',
}));

function setup(failed = false) {
    const mindMaps = [{ node_count: 10 }, { node_count: 30 }, { node_count: null }];
    const profiles = [{ study_time_minutes: 55 }, { study_time_minutes: 65 }];
    const testAccounts = [
        { id: 'test-user', email: 'phase19-a@example.com', display_name: 'Phase test', is_admin: false },
        { id: 'admin', email: 'phase19-admin@example.com', display_name: 'Phase admin', is_admin: true },
    ];
    const mockRange = jest.fn(async (table: string, offset: number) => {
        if (failed && table === 'mindmaps' && offset > 0) return { data: null, error: new Error('page failed') };
        const rows = table === 'mindmaps' ? mindMaps : table === 'users' ? testAccounts : profiles;
        return { data: rows.slice(offset, offset + 1), error: null };
    });
    jest.mocked(getSupabaseAdmin).mockReturnValue({
        from: (table: string) => ({
            select: (_columns: string, options?: { head?: boolean }) => options?.head
                ? Promise.resolve({ count: 3, error: null })
                : (() => {
                    const query = {
                        ilike: jest.fn().mockReturnThis(),
                        order: () => ({ range: (offset: number) => mockRange(table, offset) }),
                    };
                    return query;
                })(),
        }),
    } as never);
    return mockRange;
}

it('aggregates totals across capped database pages', async () => {
    const range = setup();
    const response = await GET(new NextRequest('http://localhost/api/stats/public'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mapsCount: 3, usersCount: 2, nodesCount: 40, studyHours: 2 });
    expect(range).toHaveBeenCalledWith('mindmaps', 3);
});

it('does not cache or publish partial totals after a database failure', async () => {
    setup(true);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        const response = await GET(new NextRequest('http://localhost/api/stats/public'));
        expect(response.status).toBe(500);
        expect(response.headers.get('Cache-Control')).toBeNull();
        expect(await response.json()).not.toHaveProperty('nodesCount');
    } finally {
        log.mockRestore();
    }
});
