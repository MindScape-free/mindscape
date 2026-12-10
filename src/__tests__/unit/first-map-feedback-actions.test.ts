import { claimCanvasFeedback, getFirstMapFeedbackTotals, optOutCanvasFeedback, submitCanvasFeedback } from '@/app/actions/first-map-feedback';
import { requireAdmin, requireAuth } from '@/lib/require-auth';

const mapId = '123e4567-e89b-42d3-a456-426614174000';
const token = '123e4567-e89b-42d3-a456-426614174001';
const mockSingle = jest.fn();
const mockUpsert = jest.fn();
const mockTotals = jest.fn();
const mockRpc = jest.fn();
const mockEq = jest.fn();
jest.mock('@/lib/require-auth', () => ({ requireAuth: jest.fn(), requireAdmin: jest.fn() }));
jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => ({
    rpc: mockRpc,
    from(table: string) {
      if (table === 'canvas_feedback_totals') return { select: mockTotals };
      if (table === 'canvas_feedback_preferences') return { upsert: mockUpsert };
      const query = { select: () => query, eq: (...args: string[]) => { mockEq(...args); return query; },
        is: () => query, or: () => query, order: () => query, limit: () => query, maybeSingle: mockSingle };
      return query;
    },
  }),
}));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireAuth).mockResolvedValue('signed-in-user');
  jest.mocked(requireAdmin).mockResolvedValue('admin');
  mockSingle.mockResolvedValue({ data: { id: mapId, created_at: '2000-01-01T00:00:00Z' } });
  mockRpc.mockResolvedValue({ data: token });
});

test('existing users do not need to create another map', async () => {
  expect(await claimCanvasFeedback(mapId)).toEqual({ token, firstMap: false });
  expect(mockEq).toHaveBeenCalledWith('user_id', 'signed-in-user');
  expect(mockEq).toHaveBeenCalledWith('id', mapId);
  expect(mockRpc).toHaveBeenCalledWith('claim_canvas_feedback', { p_user: 'signed-in-user', p_first_map: false });
});

test('keeps the newcomer context for a fresh first map', async () => {
  mockSingle.mockResolvedValue({ data: { id: mapId, created_at: new Date(Date.now() - 1000).toISOString() } });
  expect(await claimCanvasFeedback(mapId)).toEqual({ token, firstMap: true });
});

test('does not claim for an unowned map or when the database denies the claim', async () => {
  mockSingle.mockResolvedValueOnce({ data: null });
  expect(await claimCanvasFeedback(mapId)).toBeNull();
  expect(mockRpc).not.toHaveBeenCalled();
  mockRpc.mockResolvedValueOnce({ data: null });
  expect(await claimCanvasFeedback(mapId)).toBeNull();
});

test('stores a registered answer without recording a map or private text', async () => {
  expect(await submitCanvasFeedback(token, '__proto__', 'easy')).toEqual({ ok: false });
  expect(await submitCanvasFeedback(token, 'explore', 'my private note')).toEqual({ ok: false });
  mockRpc.mockResolvedValueOnce({ data: true });
  expect(await submitCanvasFeedback(token, 'branch', 'easy')).toEqual({ ok: true });
  expect(mockRpc).toHaveBeenCalledTimes(1);
  expect(mockRpc).toHaveBeenCalledWith('record_canvas_feedback', {
    p_user: 'signed-in-user', p_prompt: token, p_context: 'branch', p_answer: 'easy',
  });
});

test('opt out persists only on the verified account and rejects a missing session', async () => {
  jest.mocked(requireAuth).mockRejectedValueOnce(new Error('Sign in'));
  expect(await optOutCanvasFeedback()).toEqual({ ok: false });
  expect(mockUpsert).not.toHaveBeenCalled();
  mockUpsert.mockResolvedValueOnce({ error: null });
  expect(await optOutCanvasFeedback()).toEqual({ ok: true });
  expect(mockUpsert).toHaveBeenCalledWith({ user_id: 'signed-in-user', opted_out: true }, { onConflict: 'user_id' });
});

test('only administrators can fetch cohort totals', async () => {
  jest.mocked(requireAdmin).mockRejectedValueOnce(new Error('Admin required'));
  expect(await getFirstMapFeedbackTotals()).toBeNull();
  expect(mockTotals).not.toHaveBeenCalled();
  const rows = [{ first_map: false, context: 'explore', answer: 'easy', total: 4 }];
  mockTotals.mockResolvedValue({ data: rows });
  expect(await getFirstMapFeedbackTotals()).toEqual(rows);
});
