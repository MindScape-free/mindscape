import { act, renderHook } from '@testing-library/react';
import { useChatPersistence } from '@/hooks/use-chat-persistence';
import { deleteChatSession, getChatSessions, saveChatSession } from '@/lib/supabase-db';

const mockToast = jest.fn();
const mockRemoveChannel = jest.fn();
let mockRefresh: () => Promise<void>;

jest.mock('@/lib/auth-context', () => ({
  useUser: () => ({ user: { id: 'owner', email: 'owner@example.test' }, isUserLoading: false }),
}));
jest.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock('@/lib/supabase-db', () => ({
  getSupabaseClient: () => ({
    channel: () => ({
      on: (_kind: string, _filter: unknown, callback: () => Promise<void>) => {
        mockRefresh = callback;
        return { subscribe: () => ({}) };
      },
    }),
    removeChannel: mockRemoveChannel,
  }),
  getChatSessions: jest.fn(),
  saveChatSession: jest.fn(),
  deleteChatSession: jest.fn(),
}));
jest.mock('@/app/actions', () => ({ logAdminActivityAction: jest.fn().mockResolvedValue(undefined) }));

const get = jest.mocked(getChatSessions);
const save = jest.mocked(saveChatSession);
const remove = jest.mocked(deleteChatSession);
const rows: Awaited<ReturnType<typeof getChatSessions>> = ['a', 'b'].map(id => ({
  id, user_id: 'owner', map_id: null, map_title: 'General', title: id,
  messages: [], weak_tags: [], quiz_history: [], created_at: null, updated_at: null,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

async function setup() {
  const hook = renderHook(() => useChatPersistence());
  await act(async () => {});
  return hook;
}

const debounce = () => act(async () => { jest.advanceTimersByTime(1000); });

beforeEach(() => {
  jest.useFakeTimers();
  get.mockReset().mockResolvedValue(rows);
  save.mockReset().mockResolvedValue(undefined);
  remove.mockReset().mockResolvedValue(undefined);
  mockToast.mockClear();
});

afterEach(() => jest.useRealTimers());

it('saves both sessions independently during rapid switching and serializes edits to the same session', async () => {
  const { result } = await setup();
  const firstA = deferred<void>();
  const firstB = deferred<void>();
  save.mockReturnValueOnce(firstA.promise).mockReturnValueOnce(firstB.promise);

  act(() => {
    result.current.setActiveSessionId('a');
    result.current.updateSession('a', { title: 'A first' });
    result.current.setActiveSessionId('b');
    result.current.updateSession('b', { title: 'B first' });
  });
  await debounce();
  expect(save.mock.calls.map(([, , session]) => session.title)).toEqual(['A first', 'B first']);

  act(() => {
    result.current.setActiveSessionId('a');
    result.current.updateSession('a', { title: 'A latest' });
    result.current.updateSession('a', { weakTags: ['review'] });
    result.current.setActiveSessionId('b');
  });
  await debounce();
  await act(async () => { firstB.resolve(undefined); });
  expect(result.current.isSyncing).toBe(true);
  expect(save).toHaveBeenCalledTimes(2);

  await act(async () => { firstA.resolve(undefined); });
  expect(save.mock.calls[2]?.[2]).toMatchObject({ id: 'a', title: 'A latest', weakTags: ['review'] });
  expect(result.current.activeSessionId).toBe('b');
  expect(result.current.isSyncing).toBe(false);
});

it('keeps edits and reports a network failure until the retry saves the same snapshot', async () => {
  const { result } = await setup();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    save.mockRejectedValueOnce(new Error('Network disconnected'));
    act(() => result.current.updateSession('a', { title: 'Unsaved title' }));
    await debounce();
    expect(result.current.hasSaveError).toBe(true);
    expect(result.current.isSyncing).toBe(false);

    await act(mockRefresh);
    expect(result.current.sessions.find(session => session.id === 'a')?.title).toBe('Unsaved title');
    await act(async () => result.current.retryFailedSaves());
    expect(save.mock.calls[1]?.[2]).toMatchObject({ id: 'a', title: 'Unsaved title' });
    expect(result.current.hasSaveError).toBe(false);
  } finally {
    log.mockRestore();
  }
});

it('keeps a newer local snapshot when a realtime read completes after the save', async () => {
  const { result } = await setup();
  const oldRows = deferred<typeof rows>();
  get.mockReturnValueOnce(oldRows.promise);
  const refresh = mockRefresh();
  act(() => result.current.updateSession('a', { title: 'Saved title' }));
  await debounce();
  await act(async () => {
    oldRows.resolve(rows);
    await refresh;
  });
  expect(result.current.sessions.find(session => session.id === 'a')?.title).toBe('Saved title');
});

it('cancels the deleted session’s debounce and suppresses stale history without canceling another save', async () => {
  const { result } = await setup();
  act(() => {
    result.current.setActiveSessionId('a');
    result.current.updateSession('a', { title: 'Do not save' });
    result.current.updateSession('b', { title: 'Keep this save' });
  });
  await act(() => result.current.deleteSession('a'));
  await act(mockRefresh);
  act(() => result.current.updateSession('a', { title: 'Late callback' }));
  await debounce();
  expect(remove).toHaveBeenCalledWith(expect.anything(), 'owner', 'a');
  expect(save.mock.calls.map(([, , session]) => session.id)).toEqual(['b']);
  expect(result.current.sessions.map(session => session.id)).toEqual(['b']);
  expect(result.current.activeSessionId).toBe('b');
});

it('waits for an already-sent create, then deletes the row and drops queued edits', async () => {
  const { result } = await setup();
  const running = deferred<void>();
  save.mockReturnValueOnce(running.promise);
  let id!: string;
  await act(async () => { id = (await result.current.createSession('New chat'))!; });
  expect(save).toHaveBeenCalledWith(expect.anything(), 'owner', expect.objectContaining({ id }), true);
  act(() => result.current.updateSession(id, { title: 'Queued revision' }));
  let deleting!: Promise<void>;
  act(() => { deleting = result.current.deleteSession(id); });
  await debounce();
  expect(remove).not.toHaveBeenCalled();

  await act(async () => {
    running.resolve(undefined);
    await deleting;
  });
  expect(remove).toHaveBeenCalledWith(expect.anything(), 'owner', id);
  expect(save).toHaveBeenCalledTimes(1);
  expect(result.current.sessions.some(session => session.id === id)).toBe(false);
});

it('keeps the selected session and its edits visible if deletion fails', async () => {
  const { result } = await setup();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    remove.mockRejectedValueOnce(new Error('Network disconnected'));
    act(() => {
      result.current.setActiveSessionId('a');
      result.current.updateSession('a', { title: 'Keep edits' });
    });
    await act(() => result.current.deleteSession('a'));
    expect(result.current.activeSessionId).toBe('a');
    expect(result.current.hasSaveError).toBe(true);
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not delete chat' }));
    await act(async () => result.current.retryFailedSaves());
    expect(save.mock.calls[0]?.[2]).toMatchObject({ id: 'a', title: 'Keep edits' });
  } finally {
    log.mockRestore();
  }
});

it('flushes pending saves when leaving the Canvas', async () => {
  const { result, unmount } = await setup();
  act(() => result.current.updateSession('a', { title: 'Save before leaving' }));
  await act(async () => unmount());
  expect(save).toHaveBeenCalledWith(expect.anything(), 'owner', expect.objectContaining({ id: 'a', title: 'Save before leaving' }), false);
});
