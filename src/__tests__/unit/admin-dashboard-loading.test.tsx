import React, { type PropsWithChildren } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { useAdminDashboard } from '@/hooks/use-admin-dashboard';
import { useAuth } from '@/lib/auth-context';

jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));

const account = { id: 'fixture-user' };
const mockFetch = jest.fn();
const originalFetch = global.fetch;
const profiles = [{ id: 'fixture-member', createdAt: '2026-12-01T00:00:00Z' }];

function auth(ready: boolean) {
  jest.mocked(useAuth).mockReturnValue({
    user: account,
    isAdmin: ready,
    session: ready ? { access_token: 'test-token', user: account } : null,
  } as never);
}

function isolatedCache() {
  const cache = new Map();
  return function CacheProvider({ children }: PropsWithChildren) {
    return <SWRConfig value={{ provider: () => cache }}>{children}</SWRConfig>;
  };
}

beforeEach(() => {
  mockFetch.mockReset().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ profiles, events: [], bundles: {} }),
  });
  global.fetch = mockFetch as typeof fetch;
});

afterEach(() => { global.fetch = originalFetch; });

test('waits for authorization, then loads the directory without manual refresh', async () => {
  auth(false);
  const { result, rerender } = renderHook(() => useAdminDashboard(), { wrapper: isolatedCache() });
  expect(mockFetch).not.toHaveBeenCalled();

  auth(true);
  rerender();
  await waitFor(() => expect(result.current.bundle.users).toEqual(profiles));
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

test('shows the warm directory cache to a new dashboard mount', async () => {
  auth(true);
  const wrapper = isolatedCache();
  const first = renderHook(() => useAdminDashboard(), { wrapper });
  await waitFor(() => expect(first.result.current.bundle.users).toEqual(profiles));
  first.unmount();

  const second = renderHook(() => useAdminDashboard(), { wrapper });
  expect(second.result.current.bundle.users).toEqual(profiles);
  expect(mockFetch).toHaveBeenCalledTimes(1);
});

test('does not present a failed initial request as an empty successful directory', async () => {
  auth(true);
  mockFetch.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });
  const { result } = renderHook(() => useAdminDashboard(), { wrapper: isolatedCache() });
  await waitFor(() => expect(result.current.error).toMatchObject({ status: 403 }));
  expect(result.current.data).toBeUndefined();
});
