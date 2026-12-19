/** @jest-environment node */
import { collectDatabasePages } from '@/lib/database-pages';
import { getLibraryLoadFailure } from '@/lib/library-load-failure';

it('shows a recoverable Library timeout without a console error, and permits retry', async () => {
  const request = new AbortController();
  const deadline = new AbortController();
  const signal = AbortSignal.any([request.signal, deadline.signal]);
  const timeout = new DOMException('signal timed out', 'TimeoutError');
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const load = collectDatabasePages(async () => {
      deadline.abort(timeout);
      return { data: null, error: timeout };
    }, 100, signal).catch(error => getLibraryLoadFailure(error, request.signal, deadline.signal));
    await expect(load).resolves.toBe('Your Library took too long to load. Please try again.');
    expect(consoleError).not.toHaveBeenCalled();

    const fresh = new AbortController();
    await expect(collectDatabasePages(async () => ({ data: [{ id: 'map' }], error: null, count: 1 }), 100, fresh.signal))
      .resolves.toEqual([{ id: 'map' }]);
  } finally {
    consoleError.mockRestore();
  }
});

it('ignores superseded Library requests even if their deadline also expires', () => {
  const request = new AbortController();
  const deadline = new AbortController();
  request.abort();
  deadline.abort(new DOMException('signal timed out', 'TimeoutError'));
  expect(getLibraryLoadFailure(deadline.signal.reason, request.signal, deadline.signal)).toBeNull();
});
