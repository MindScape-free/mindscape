/** @jest-environment node */
import { adminGetUserLoginDatesAction } from '@/app/actions/admin';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { requireAdmin } from '@/lib/require-auth';

jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: jest.fn(), logActivityAdmin: jest.fn() }));
jest.mock('@/lib/require-auth', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/app/actions/core', () => ({ toSafeActionError: (_error: unknown, fallback: string) => fallback }));

const id = '00000000-0000-4000-8000-000000000001';
const rpc = jest.fn();
const getUserById = jest.fn();
const maybeSingle = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireAdmin).mockResolvedValue(id);
  jest.mocked(getSupabaseAdmin).mockReturnValue({ rpc, auth: { admin: { getUserById } } } as never);
  rpc.mockReturnValue({ maybeSingle });
});

it('denies access before querying the database if the caller is not an admin', async () => {
  jest.mocked(requireAdmin).mockRejectedValue(new Error('Unauthorized'));
  expect(await adminGetUserLoginDatesAction(id)).toMatchObject({ success: false });
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
});

it('requests dates only for the selected account', async () => {
  const row = { first_sign_in_at: '2026-10-01T00:00:00Z', last_sign_in_at: '2026-12-10T00:00:00Z' };
  maybeSingle.mockResolvedValue({ data: row, error: null });
  expect(await adminGetUserLoginDatesAction(id)).toEqual({ success: true, data: row });
  expect(rpc).toHaveBeenCalledWith('get_admin_user_login_dates', { p_user_id: id });
  expect(getUserById).not.toHaveBeenCalled();
});

it('uses Auth as a fallback before the migration, discarding private fields', async () => {
  maybeSingle.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
  getUserById.mockResolvedValue({ data: { user: { email: 'test@example.com', created_at: '2026-10-01T00:00:00Z', last_sign_in_at: '2026-12-10T00:00:00Z' } }, error: null });
  const res = await adminGetUserLoginDatesAction(id);
  expect(res).toEqual({ success: true, data: {
    account_created_at: '2026-10-01T00:00:00Z',
    first_sign_in_at: null,
    earliest_recorded_sign_in_at: '2026-12-10T00:00:00Z',
    last_sign_in_at: '2026-12-10T00:00:00Z',
  } });
});
