import { webcrypto } from 'node:crypto';
import { TextEncoder } from 'node:util';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPendingGuestMapIds, importGuestMaps, requestGuestMapImport, requestGoogleGuestMapImport } from '@/lib/guest-map-import';
import { ghostGetAllMeta, ghostGetLatestMap, ghostGetMap, ghostSaveMap, ghostSaveMapWithSources } from '@/lib/ghost-storage';
import { deleteSourceDraft, readSourceDraft, writeSourceDraft } from '@/lib/source-draft-storage';
import { GuestMapImportNotice } from '@/components/guest-map-import-notice';

jest.mock('@/lib/client', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/source-draft-storage', () => ({
  writeSourceDraft: jest.fn(),
  readSourceDraft: jest.fn(),
  deleteSourceDraft: jest.fn().mockResolvedValue(undefined),
}));
import { useAuth } from '@/lib/auth-context';

const account = { id: 'user-a', email: 'owner@example.com', app_metadata: { provider: 'email' } };
const draft = (topic: string) => ghostSaveMap({ mode: 'single', topic, subTopics: [], isPublic: true });

type Row = { id: string; user_id: string; topic: string };
type Result = { data: Row | null; error: { code: string } | null };
function fakeDatabase(handler: (row: Row) => Result | Promise<Result>) {
  const rpc = jest.fn(async (_name: string, args: { p_map_id: string; p_owner_id: string; p_metadata: { topic: string } }) => {
    const { data, error } = await handler({ id: args.p_map_id, user_id: args.p_owner_id, topic: args.p_metadata.topic });
    return { data: data?.user_id === args.p_owner_id ? data?.id : null, error };
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'TextEncoder', { value: TextEncoder, configurable: true });
  Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
});

beforeEach(() => {
  localStorage.clear();
  jest.mocked(useAuth).mockReset();
  jest.mocked(writeSourceDraft).mockReset().mockResolvedValue(undefined);
  jest.mocked(readSourceDraft).mockReset();
  jest.mocked(deleteSourceDraft).mockClear();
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

it('removes only maps acknowledged by the private account import', async () => {
  const ok = draft('Saved');
  const fail = draft('Not saved');
  const wrong = draft('Wrong owner');
  const { client, rpc } = fakeDatabase(row =>
    row.topic === 'Not saved' ? { data: null, error: { code: '503' } } :
    { data: row.topic === 'Wrong owner' ? { ...row, user_id: 'user-b' } : row, error: null });
  expect(await importGuestMaps(client, account.id, [ok, fail, wrong])).toEqual({ saved: 1, failed: 2 });
  expect(rpc).toHaveBeenCalledWith('import_guest_canvas_map', expect.objectContaining({ p_owner_id: account.id }));
  expect(ghostGetAllMeta().map(meta => meta.id)).toEqual([fail, wrong]);
});

it('reuses the same account and draft identity on retry after a lost response', async () => {
  const id = draft('Original guest map');
  let ownerRow: Row | null = null;
  let attempt = 0;
  const { client, rpc } = fakeDatabase(row => {
    ownerRow ??= { ...row, topic: 'Account edit' };
    return ++attempt === 1 ? { data: null, error: { code: '503' } } : { data: ownerRow, error: null };
  });
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 0, failed: 1 });
  expect(ghostGetMap(id)).not.toBeNull();
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 1, failed: 0 });
  expect(rpc.mock.calls[0][1]).toEqual(rpc.mock.calls[1][1]);
  expect(ghostGetMap(id)).toBeNull();
});

it('keeps the draft and its attachments after a failed import, then clears both after retry', async () => {
  const sources = {
    originalPdfFileContent: 'data:application/pdf;base64,JVBERg==',
    sourceFileContent: 'Extracted text',
    sourceFile2Content: 'data:image/png;base64,AAAA',
  };
  const id = await ghostSaveMapWithSources({
    mode: 'single', topic: 'Guest sources', subTopics: [], sourceFileType: 'pdf', sourceFile2Type: 'image',
    videoSourceCoverage: ['Transcript', 'On-screen text'], ...sources,
  }, 'pdf');
  expect(writeSourceDraft).toHaveBeenCalledWith('guest-attachments', id, expect.objectContaining(sources));
  expect(ghostGetMap(id)?.originalPdfFileContent).toBeUndefined();
  jest.mocked(readSourceDraft).mockResolvedValue(sources);
  let attempt = 0;
  const { client, rpc } = fakeDatabase(row =>
    ++attempt === 1 ? { data: null, error: { code: '23514' } } : { data: row, error: null });
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 0, failed: 1 });
  expect(ghostGetMap(id)).not.toBeNull();
  expect(deleteSourceDraft).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledWith('import_guest_canvas_map', expect.objectContaining({
    p_content: expect.objectContaining({ videoSourceCoverage: ['Transcript', 'On-screen text'] }),
    p_sources: [
      expect.objectContaining({ canvas_slot: 'primary', raw_content: sources.originalPdfFileContent,
        metadata: expect.objectContaining({ extractedText: 'Extracted text' }) }),
      expect.objectContaining({ canvas_slot: 'secondary', raw_content: sources.sourceFile2Content }),
    ],
  }));
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 1, failed: 0 });
  expect(rpc.mock.calls[1][1]).toEqual(rpc.mock.calls[0][1]);
  expect(ghostGetMap(id)).toBeNull();
  expect(deleteSourceDraft).toHaveBeenCalledWith('guest-attachments', id);
});

it('retains a draft with unreadable attachments and does not send a partial import', async () => {
  const id = await ghostSaveMapWithSources({
    mode: 'single', topic: 'Unavailable attachment', subTopics: [], sourceFileContent: 'source',
  }, 'text');
  jest.mocked(readSourceDraft).mockRejectedValueOnce(new Error('Storage unavailable'));
  const { client, rpc } = fakeDatabase(row => ({ data: row, error: null }));
  expect(await importGuestMaps(client, account.id, [id])).toEqual({ saved: 0, failed: 1 });
  expect(rpc).not.toHaveBeenCalled();
  expect(ghostGetMap(id)).not.toBeNull();
  expect(deleteSourceDraft).not.toHaveBeenCalled();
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
  const { client, rpc } = fakeDatabase(row => ({ data: row, error: null }));
  jest.mocked(useAuth).mockReturnValue({ session: null, supabase: client } as ReturnType<typeof useAuth>);
  const { rerender } = render(<GuestMapImportNotice />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(rpc).not.toHaveBeenCalled();
  jest.mocked(useAuth).mockReturnValue({ session: { user: account }, supabase: client } as ReturnType<typeof useAuth>);
  await act(async () => { rerender(<GuestMapImportNotice />); });
  expect(await screen.findByText('Saved 1 guest map privately to your Library.')).toBeInTheDocument();
  expect(ghostGetMap(id)).toBeNull();
});

it('records the signup handoff through AuthProvider and saves only after email confirmation produces a session', async () => {
  const id = draft('Guest created using Create Map');
  let onAuthEvent: ((event: string, session: unknown) => void) | undefined;
  const { client, rpc } = fakeDatabase(row => ({ data: row, error: null }));
  const realAuth = jest.requireActual<typeof import('@/lib/auth-context')>('@/lib/auth-context');
  const { createClient } = jest.requireMock('@/lib/client') as { createClient: jest.Mock };
  createClient.mockReturnValue({
    ...client,
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { is_admin: false } }) }) }) }),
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
  expect(rpc).not.toHaveBeenCalled();
  expect(ghostGetMap(id)).not.toBeNull();
  await act(async () => { onAuthEvent?.('SIGNED_IN', { user: account }); });
  expect(await screen.findByText('Saved 1 guest map privately to your Library.')).toBeInTheDocument();
  expect(ghostGetMap(id)).toBeNull();
});

it.each(['missing', 'unreadable'])('recovers an older guest map when the newest payload is %s', async (kind) => {
  const oldest = draft('Oldest map');
  const available = draft('Latest available map');
  const stale = draft('Unavailable map');
  if (kind === 'missing') localStorage.removeItem(`ms_ghost_map_${stale}`);
  else localStorage.setItem(`ms_ghost_map_${stale}`, '{');

  expect(await ghostGetLatestMap()).toMatchObject({
    meta: { id: available },
    data: { topic: 'Latest available map' },
  });
  expect(ghostGetAllMeta().map(meta => meta.id)).toEqual([oldest, available, stale]);
});

it('returns no recent guest map when none of the indexed payloads are available', async () => {
  const stale = draft('Unavailable map');
  localStorage.removeItem(`ms_ghost_map_${stale}`);
  expect(await ghostGetLatestMap()).toBeNull();
});
