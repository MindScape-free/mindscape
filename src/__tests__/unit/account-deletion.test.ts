import { deleteOwnAccountAction } from '@/app/actions/account-deletion';
import { getVerifiedAccountSession } from '@/lib/require-auth';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { hasRecentAuthentication } from '@/lib/account-deletion';

const mockRpc = jest.fn();
jest.mock('@/lib/require-auth', () => ({ getVerifiedAccountSession: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({ getSupabaseAdmin: jest.fn() }));

beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getVerifiedAccountSession).mockResolvedValue({ userId: 'signed-in-owner', recent: true });
    jest.mocked(getSupabaseAdmin).mockReturnValue({ rpc: mockRpc } as never);
    mockRpc.mockResolvedValue({ data: true, error: null });
});

it('accepts only a recent authentication timestamp, not a future or expired timestamp', () => {
    expect(hasRecentAuthentication([{ method: 'oauth', timestamp: 9900 }], 10000)).toBe(true);
    expect(hasRecentAuthentication([{ method: 'password', timestamp: 9399 }], 10000)).toBe(false);
    expect(hasRecentAuthentication([{ timestamp: 10031 }], 10000)).toBe(false);
    expect(hasRecentAuthentication([{ timestamp: '9900' }], 10000)).toBe(false);
});

it('requires a recognized reason and explicit confirmation before opening a deletion transaction', async () => {
    await expect(deleteOwnAccountAction({ reason: 'privacy', confirmed: false })).resolves.toMatchObject({ success: false });
    await expect(deleteOwnAccountAction({ reason: 'freeform', confirmed: true })).resolves.toMatchObject({ success: false });
    expect(getVerifiedAccountSession).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
});

it.each([null, { userId: 'signed-in-owner', recent: false }])('requires a fresh authenticated session (%j)', async session => {
    jest.mocked(getVerifiedAccountSession).mockResolvedValue(session);
    await expect(deleteOwnAccountAction({ reason: 'privacy', confirmed: true })).resolves.toMatchObject({
        success: false, reauthenticate: true,
    });
    expect(mockRpc).not.toHaveBeenCalled();
});

it('uses only the authenticated account and accepts Prefer not to say without typing', async () => {
    const input = { reason: 'prefer_not_to_say', confirmed: true, userId: 'not-the-owner' };
    await expect(deleteOwnAccountAction(input)).resolves.toEqual({ success: true });
    expect(mockRpc).toHaveBeenCalledWith('delete_account_and_record_exit', {
        p_account_id: 'signed-in-owner', p_reason: 'prefer_not_to_say',
    });
});

it('does not report success if the deletion migration is absent', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    await expect(deleteOwnAccountAction({ reason: 'privacy', confirmed: true })).resolves.toMatchObject({
        success: false, error: expect.stringContaining('not set up'),
    });
});
