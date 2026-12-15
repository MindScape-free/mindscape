/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/unified/route';
import { getConfiguredAdminUserIds, getSupabaseAdmin, verifyAdminRequest } from '@/lib/supabase-server';

jest.mock('@/lib/supabase-server', () => ({
  getConfiguredAdminUserIds: jest.fn(),
  getSupabaseAdmin: jest.fn(),
  verifyAdminRequest: jest.fn(),
  verifyBearerUser: jest.fn(),
}));

const dbAdmin = 'c0000000-0000-4000-8000-000000000001';
const configuredAdmin = 'c0000000-0000-4000-8000-000000000002';
const member = 'c0000000-0000-4000-8000-000000000003';

test('includes signed-up accounts before analytics, without losing existing metrics or roles', async () => {
  jest.mocked(verifyAdminRequest).mockResolvedValue({ authorized: true });
  jest.mocked(getConfiguredAdminUserIds).mockReturnValue([configuredAdmin]);
  const rowsByTable: Record<string, unknown[]> = {
    user_profiles: [{ user_id: dbAdmin, display_name: 'Old analytics name', total_maps: 7 }],
    users: [
      { id: dbAdmin, display_name: 'Current name', email: 'first@example.test', is_admin: true },
      { id: configuredAdmin, display_name: 'Phase admin', email: 'phase19-admin@example.com', is_admin: false },
      { id: member, email: 'new-member@example.test', is_admin: false },
      { id: 'test-fixture', display_name: 'Phase 19 Test', email: 'phase19-fixture@example.com', is_admin: false },
    ],
  };
  const select = jest.fn();
  jest.mocked(getSupabaseAdmin).mockReturnValue({
    from: (table: string) => {
      const chain = {
        select: (fields: string) => { select(table, fields); return chain; },
        eq: () => chain,
        order: () => chain,
        range: async (start: number, end: number) => ({ data: rowsByTable[table]?.slice(start, end + 1) ?? [], error: null }),
        single: async () => ({ data: null, error: null }),
        limit: async () => ({ data: [], error: null }),
      };
      return chain;
    },
  } as never);

  const response = await GET(new NextRequest('http://localhost/api/admin/unified?scope=full'));
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(select).toHaveBeenCalledWith('users', 'id, email, display_name, photo_url, created_at, is_admin');
  const body = await response.json();
  expect(body.platform.total_users).toBe(3);
  expect(body.meta).toMatchObject({ totalProfiles: 3, excludedTestAccounts: 1 });
  expect(body.testProfiles).toEqual([expect.objectContaining({ id: 'test-fixture', isTestAccount: true })]);
  expect(body.metrics.latestUsers).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'test-fixture' })]));
  expect(body.profiles).toEqual([
    expect.objectContaining({ id: dbAdmin, displayName: 'Current name', isAdmin: true, statistics: expect.objectContaining({ totalMapsCreated: 7 }) }),
    expect.objectContaining({ id: configuredAdmin, isAdmin: true }),
    expect.objectContaining({ id: member, displayName: 'new-member', isAdmin: false, statistics: expect.objectContaining({ totalMapsCreated: 0 }) }),
  ]);
});

test('the directory denies requests without admin access', async () => {
  jest.mocked(verifyAdminRequest).mockResolvedValue({ authorized: false });
  jest.mocked(getSupabaseAdmin).mockClear();
  const response = await GET(new NextRequest('http://localhost/api/admin/unified?scope=full'));
  expect(response.status).toBe(403);
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
});
