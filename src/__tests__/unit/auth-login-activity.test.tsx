import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/lib/auth-context';
import { beginGoogleSignInActivity, completeGoogleSignInActivity } from '@/lib/auth-login-activity';
import { XPProvider } from '@/contexts/xp-context';
import { awardPointsAction } from '@/app/actions/award-points';

const mockUser = { id: 'test-learner', email: 'learner@example.test' };
const mockLogUserEvent = jest.fn().mockResolvedValue(undefined);
const mockSyncActiveProfile = jest.fn().mockResolvedValue(undefined);
const mockSignInWithPassword = jest.fn();
let mockAuthEvent: (event: string, session: unknown) => void;

jest.mock('@/lib/tracker', () => ({
  // Reproduce the old tracking function's side effect without hitting a database.
  trackLogin: (_client: unknown, id: string) => mockLogUserEvent(id, 'login', {}, 'auth'),
  logUserEvent: (...args: unknown[]) => mockLogUserEvent(...args),
  syncActiveProfile: (...args: unknown[]) => mockSyncActiveProfile(...args),
}));
jest.mock('@/lib/client', () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { is_admin: false } }) }) }) }),
    auth: {
      getSession: async () => ({ data: { session: { user: mockUser } }, error: null }),
      onAuthStateChange: (callback: typeof mockAuthEvent) => {
        mockAuthEvent = callback;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signInWithPassword: (...args: unknown[]) => mockSignInWithPassword(...args),
    },
  }),
}));
jest.mock('@/lib/supabase-db', () => ({ getSupabaseClient: () => ({}) }));
jest.mock('@/app/actions/award-points', () => ({
  awardPointsAction: jest.fn().mockResolvedValue({ data: null, error: null }),
}));

function SignInButton() {
  const { user, signIn } = useAuth();
  return <button onClick={() => void signIn(mockUser.email, 'fixture-password')}>{user ? 'Signed in' : 'Sign in'}</button>;
}
function renderApp() {
  return render(<AuthProvider><XPProvider><SignInButton /></XPProvider></AuthProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  const store = new Map<string, string>();
  jest.mocked(sessionStorage.getItem).mockImplementation(key => store.get(key) ?? null);
  jest.mocked(sessionStorage.setItem).mockImplementation((key, value) => { store.set(key, value); });
  jest.mocked(sessionStorage.removeItem).mockImplementation(key => { store.delete(key); });
});

test('restoring or re-confirming the same session does not create a login event', async () => {
  const first = renderApp();
  await screen.findByRole('button', { name: 'Signed in' });
  first.unmount();
  renderApp();
  await screen.findByRole('button', { name: 'Signed in' });
  act(() => {
    mockAuthEvent('SIGNED_IN', { user: mockUser });
    mockAuthEvent('TOKEN_REFRESHED', { user: mockUser });
  });
  expect(mockLogUserEvent).not.toHaveBeenCalled();
  expect(mockSyncActiveProfile).toHaveBeenCalledTimes(2);
  expect(awardPointsAction).toHaveBeenCalledWith(mockUser.id, 'DAILY_LOGIN', undefined);
});

test('records a successful password sign-in exactly once and ignores a failed attempt', async () => {
  mockSignInWithPassword
    .mockResolvedValueOnce({ data: { session: null }, error: new Error('Incorrect password') })
    .mockResolvedValueOnce({ data: { session: { user: mockUser } }, error: null });
  renderApp();
  const button = await screen.findByRole('button', { name: 'Signed in' });
  mockLogUserEvent.mockClear();
  await act(async () => { fireEvent.click(button); });
  expect(mockLogUserEvent).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(button); });
  await waitFor(() => expect(mockLogUserEvent).toHaveBeenCalledTimes(1));
  expect(mockLogUserEvent).toHaveBeenCalledWith(mockUser.id, 'login', { method: 'password' }, 'auth');
});



test('a fresh Google callback records once and a callback refresh records nothing', async () => {
  const now = Date.now();
  const last = new Date(now - 60_000).toISOString();
  const signedIn = new Date(now).toISOString();
  completeGoogleSignInActivity({ id: mockUser.id, last_sign_in_at: signedIn });
  expect(mockLogUserEvent).not.toHaveBeenCalled();
  beginGoogleSignInActivity(last);
  completeGoogleSignInActivity({ id: mockUser.id, last_sign_in_at: signedIn });
  completeGoogleSignInActivity({ id: mockUser.id, last_sign_in_at: signedIn });
  await waitFor(() => expect(mockLogUserEvent).toHaveBeenCalledTimes(1));
  expect(mockLogUserEvent).toHaveBeenCalledWith(mockUser.id, 'login', { method: 'google' }, 'auth');
});

test('a Google callback with only the old session does not count as a sign-in', async () => {
  const last = new Date().toISOString();
  beginGoogleSignInActivity(last);
  completeGoogleSignInActivity({ id: mockUser.id, last_sign_in_at: last });
  await Promise.resolve();
  expect(mockLogUserEvent).not.toHaveBeenCalled();
});

