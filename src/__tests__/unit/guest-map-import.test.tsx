import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPendingGuestMapIds, importGuestMaps, requestGuestMapImport, requestGoogleGuestMapImport } from '@/lib/guest-map-import';
import { ghostGetAllMeta, ghostGetMap, ghostSaveMap } from '@/lib/ghost-storage';
import { GuestMapImportNotice } from '@/components/guest-map-import-notice';

jest.mock('@/lib/client', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));
import { useAuth } from '@/lib/auth-context';

const account = { id: 'user-a', email: 'owner@example.com', app_metadata: { provider: 'email' } };
const draft = (topic: string) => ghostSaveMap({ mode: 'single', topic, subTopics: [], isPublic: true });

type Row = { id: string; user_id: string; topic: string; is_public: boolean };
type Result = { data: Row | null; error: { code: string } | null };
function fakeDatabase(handler: (row: Row) => Result | Promise<Result>, existing?: () => Row | null) {
  const equal = jest.fn();
  const lookup = { eq: equal, maybeSingle: async () => ({ data: existing?.(), error: null }) };
  equal.mockReturnValue(lookup);
  const insert = jest.fn((row: Row) => ({ select: () => ({ single: () => handler(row) }) }));
  const client = { from: () => ({ insert, select: () => lookup }) } as unknown as SupabaseClient;
  return { client, insert, equal };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'TextEncoder', { value: TextEncoder, configurable: true });
  Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
});

beforeEach(() => {
  localStorage.clear();
  jest.mocked(useAuth).mockReset();
});
afterEach(cleanup);

it('awaits a matching signed-in account after signup, even after the auth page goes away', () => {
  const first = draft('First map');
  expect(getPendingGuestMapIds(account, false)).toEqual([]);
  requestGuestMapImport('Owner@Example.COM');
  const later = draft('Later map');
  expect(getPendingGuestMapIds({ ...account, email: 'another@example.com' }, false)).toEqual([]);
  expect(getPendingGuestMapIds(account, false)).toEqual([first]);
  expect(getPendingGuestMapIds({ ...account, id: 'user-b' }, false)).toEqual([]);
  expect(ghostGetMap(later)?.topic).toBe('Later map');
});

it('requires the Google callback and binds the request to the resulting account', () => {
  const items = new Map<string, string>();
  jest.mocked(sessionStorage.getItem).mockImplementation(key => items.get(key) ?? null);
  jest.mocked(sessionStorage.setItem).mockImplementation((key, value) => { items.set(key, value); });
  jest.mocked(sessionStorage.removeItem).mockImplementation(key => { items.delete(key); });
  const id = draft('Google map');
  requestGoogleGuestMapImport();
  const google = { ...account, app_metadata: { provider: 'google' } };
  expect(getPendingGuestMapIds(google, false)).toEqual([]);
  expect(getPendingGuestMapIds(account, true)).toEqual([]);
  expect(getPendingGuestMapIds(google, true)).toEqual([id]);
  expect(getPendingGuestMapIds(google, false)).toEqual([id]);
  expect(getPendingGuestMapIds({ ...google, id: 'user-b' }, false)).toEqual([]);
});

it('removes only maps acknowledged by the private account insert', async () => {
  const ok = draft('Saved');
  const fail = draft('Not saved');
  const wrong = draft('Wrong owner');
  const { client, insert } = fakeDatabase(row =>
    row.topic === 'Not saved' ? { data: null, error: { code: '503' } } :
    { data: row.topic === 'Wrong owner' ? { ...row, user_id: 'user-b' } : row, error: null });
  expect(await importGuestMaps(client, account.id, [ok, fail, wrong])).toEqual({ saved: 1, failed: 2 });
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: account.id, is_public: false, parent_map_id: null }));
  expect(ghostGetAllMeta().map(meta => meta.id)).toEqual([fail, wrong]);
});

it('confirms duplicates by stable ID and authenticated owner without overwriting edits', async () => {
  const id = draft('Original guest map');
  let ownerRow: Row | null = null;
  let attempt = 0;
  const { client, insert, equal } = fakeDatabase(row => {
    ownerRow ??= { ...row, topic: 'Account edit' };
    return { data: null, error: { code: ++attempt === 1 ? '503' : '23505' } };
  }, () => ownerRow);
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 0, failed: 1 });
  expect(ghostGetMap(id)).not.toBeNull();
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 1, failed: 0 });
  expect(insert.mock.calls[0][0].id).toBe(insert.mock.calls[1][0].id);
  expect(equal).toHaveBeenCalledWith('user_id', account.id);
  expect(ghostGetMap(id)).toBeNull();
});

it('leaves the draft recoverable when the signed-in session changes during the save', async () => {
  const id = draft('Still here');
  let isCurrent = true;
  const { client } = fakeDatabase(row => {
    isCurrent = false;
    return { data: row, error: null };
  });
  expect(await importGuestMaps(client, account.id, [id], () => isCurrent)).toEqual({ saved: 0, failed: 0 });
  expect(ghostGetMap(id)).not.toBeNull();
});

it('offers a recovery button for a user who already signed up and reports confirmed saving', async () => {
  const id = draft('Already signed up');
  const { client } = fakeDatabase(row => ({ data: row, error: null }));
  jest.mocked(useAuth).mockReturnValue({ session: { user: account }, supabase: client } as ReturnType<typeof useAuth>);
  render(<GuestMapImportNotice />);
  fireEvent.click(await screen.findByRole('button', { name: 'Save guest maps to Library' }));
  expect(await screen.findByText('Saved 1 guest map privately to your Library.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open Library' })).toHaveAttribute('href', '/library');
  expect(ghostGetMap(id)).toBeNull();
});

it('imports automatically after auth appears and nowhere before that', async () => {
  const id = draft('Before signup');
  requestGuestMapImport(account.email);
  const { client, insert } = fakeDatabase(row => ({ data: row, error: null }));
  jest.mocked(useAuth).mockReturnValue({ session: null, supabase: client } as ReturnType<typeof useAuth>);
  const { rerender } = render(<GuestMapImportNotice />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(insert).not.toHaveBeenCalled();
  jest.mocked(useAuth).mockReturnValue({ session: { user: account }, supabase: client } as ReturnType<typeof useAuth>);
  await act(async () => { rerender(<GuestMapImportNotice />); });
  expect(await screen.findByText('Saved 1 guest map privately to your Library.')).toBeInTheDocument();
  expect(ghostGetMap(id)).toBeNull();
});

it('records the signup handoff through AuthProvider and saves only after email confirmation produces a session', async () => {
  const id = draft('Guest created using Create Map');
  let onAuthEvent: ((event: string, session: unknown) => void) | undefined;
  const { client, insert } = fakeDatabase(row => ({ data: row, error: null }));
  const realAuth = jest.requireActual<typeof import('@/lib/auth-context')>('@/lib/auth-context');
  const { createClient } = jest.requireMock('@/lib/client') as { createClient: jest.Mock };
  const fromMindMaps = client.from;
  createClient.mockReturnValue({
    ...client,
    from: (table: string) => table === 'users'
      ? { select: () => ({ eq: () => ({ single: async () => ({ data: { is_admin: false } }) }) }) }
      : fromMindMaps.call(client, table),
    auth: {
      onAuthStateChange: (callback: typeof onAuthEvent) => {
        onAuthEvent = callback;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: async () => ({ data: { session: null }, error: null }),
      signUp: async () => ({ data: { session: null }, error: null }),
    },
  });
  jest.mocked(useAuth).mockImplementation(realAuth.useAuth);
  function SignupHarness() {
    const { signUp } = realAuth.useAuth();
    return <button onClick={() => void signUp(account.email, 'test-password')}>Submit signup</button>;
  }

  render(<realAuth.AuthProvider><SignupHarness /><GuestMapImportNotice /></realAuth.AuthProvider>);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Submit signup' })); });
  expect(insert).not.toHaveBeenCalled();
  expect(ghostGetMap(id)).not.toBeNull();
  await act(async () => { onAuthEvent?.('SIGNED_IN', { user: account }); });
  expect(await screen.findByText('Saved 1 guest map privately to your Library.')).toBeInTheDocument();
  expect(ghostGetMap(id)).toBeNull();
});
