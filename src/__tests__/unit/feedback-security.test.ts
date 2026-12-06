import { getFeedbackAction, updateFeedbackAction } from '@/app/actions/feedback';
import { requireAdmin } from '@/lib/require-auth';

jest.mock('@/lib/require-auth', () => ({
  requireAdmin: jest.fn(),
  requireAuth: jest.fn(),
}));

const mockSupabaseAdmin = {
  from: jest.fn(),
};

jest.mock('@/lib/supabase-server', () => ({
  getSupabaseAdmin: () => mockSupabaseAdmin,
}));

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

describe('P0 Security - Feedback Actions', () => {
  const mockRequireAdmin = requireAdmin as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getFeedbackAction', () => {
    it('rejects unauthenticated or non-admin callers', async () => {
      mockRequireAdmin.mockRejectedValueOnce(new Error('Admin privileges required.'));

      const result = await getFeedbackAction();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Admin privileges required.');
      expect(mockSupabaseAdmin.from).not.toHaveBeenCalled();
    });

    it('allows verified admin to retrieve feedback records', async () => {
      mockRequireAdmin.mockResolvedValueOnce('admin-uuid-123');

      const mockQuery: any = {
        select: jest.fn().mockReturnThis(),
        order: jest.fn().mockResolvedValue({
          data: [{ id: 'fb-1', message: 'Test feedback', user_email: 'user@example.com' }],
          error: null,
        }),
      };
      mockSupabaseAdmin.from.mockReturnValue(mockQuery);

      const result = await getFeedbackAction();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0]?.id).toBe('fb-1');
    });
  });

  describe('updateFeedbackAction', () => {
    it('rejects non-admin callers attempting to modify feedback', async () => {
      mockRequireAdmin.mockRejectedValueOnce(new Error('Admin privileges required.'));

      const result = await updateFeedbackAction('fb-1', { status: 'resolved' }, 'fake-user-id');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Admin privileges required.');
      expect(mockSupabaseAdmin.from).not.toHaveBeenCalled();
    });

    it('allows verified admin to update feedback status', async () => {
      mockRequireAdmin.mockResolvedValueOnce('admin-uuid-123');

      const mockUpdate = {
        update: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ error: null }),
      };
      mockSupabaseAdmin.from.mockReturnValue(mockUpdate);

      const result = await updateFeedbackAction('fb-1', { status: 'resolved', adminNotes: 'Looked into it' });

      expect(result.success).toBe(true);
      expect(mockSupabaseAdmin.from).toHaveBeenCalledWith('feedback');
    });
  });
});
