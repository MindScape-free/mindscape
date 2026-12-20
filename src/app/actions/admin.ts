'use server';

import type { AdminUserLoginDates } from '@/lib/admin-user-login-dates';
import { z } from 'zod';
import { getSupabaseAdmin, logActivityAdmin } from '@/lib/supabase-server';
import { getOptionalAuthUser, requireAdmin } from '@/lib/require-auth';
import { toSafeActionError } from './core';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AdminFeedbackUpdateSchema = z.object({
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED', 'open', 'in_review', 'resolved', 'rejected']).optional(),
  adminNotes: z.string().max(5000).optional(),
});

export async function logAdminActivityAction(entry: any) {
  // Fire and forget (background execution)
  (async () => {
    try {
      const authUser = await getOptionalAuthUser();
      if (!authUser) return;

      const adminId = await requireAdmin();

      if (!entry || typeof entry !== 'object') return;
      const sanitizedEntry: Record<string, any> = {
        type: typeof entry.type === 'string' ? entry.type.slice(0, 64) : 'SYSTEM_WARNING',
        targetId: typeof entry.targetId === 'string' ? entry.targetId.slice(0, 128) : undefined,
        targetType: typeof entry.targetType === 'string' ? entry.targetType.slice(0, 32) : undefined,
        details: typeof entry.details === 'string' ? entry.details.slice(0, 1000) : '',
        performedBy: adminId,
        metadata: entry.metadata && typeof entry.metadata === 'object' ? entry.metadata : {},
      };

      await logActivityAdmin(sanitizedEntry);
      // admin_stats incremental updates are deprecated —
      // metrics are now computed from user_profiles/events via
      // recompute_platform_stats() and recompute_all_user_profiles().
    } catch (error: any) {
      if (
        error?.message === 'Authentication required. Please sign in.' ||
        error?.message === 'Admin privileges required.'
      ) {
        return;
      }
      console.error('❌ Failed to log admin activity:', error.message);
    }
  })().catch((err) => console.error('[AdminActivity] Unexpected error:', err));
}

export async function adminDeleteUserAction(targetUserId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const adminId = await requireAdmin();

    if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
      return { success: false, error: 'Valid user ID is required.' };
    }
    if (targetUserId === adminId) {
      return { success: false, error: 'Cannot delete your own admin account.' };
    }

    const supabase = getSupabaseAdmin();

    // Use the shared transactional deletion RPC so self-service and admin deletion leave identical DB state.
    const { data: deleted, error: rpcError } = await supabase.rpc('delete_account_and_record_exit', {
      p_account_id: targetUserId,
      p_reason: 'other',
    });
    if (rpcError) throw rpcError;
    if (!deleted) {
      return { success: false, error: 'User account not found.' };
    }

    // Ensure auth account is removed (no-op when the RPC already deleted auth.users).
    const { error: authError } = await supabase.auth.admin.deleteUser(targetUserId);
    if (authError && !authError.message?.toLowerCase().includes('not found')) {
      throw authError;
    }

    // Log the admin activity
    try {
      await logActivityAdmin({
        type: 'USER_DELETED',
        targetId: targetUserId,
        targetType: 'user',
        details: `User deleted by admin: ${targetUserId}`,
        performedBy: adminId,
      });
    } catch (logError) {
      console.warn('Failed to log admin activity (non-critical):', logError);
    }

    return { success: true };
  } catch (error: any) {
    console.error('❌ adminDeleteUserAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to delete user.') };
  }
}

export async function syncUserStatisticsAction(userId: string) {
  try {
    const { requireAuth } = await import('@/lib/require-auth');
    const verifiedUserId = await requireAuth();

    // Only allow users to sync their own statistics
    if (!userId || !UUID_REGEX.test(userId) || verifiedUserId !== userId) {
      return { success: false, error: 'Unauthorized: user ID mismatch.' };
    }

    const { getSupabaseAdmin } = await import('@/lib/supabase-server');
    const supabase = getSupabaseAdmin();

    // 1. Full recompute via the database function
    const { data: profile, error: recomputeError } = await supabase
      .rpc('recompute_user_profile', { p_user_id: verifiedUserId });

    if (recomputeError) throw recomputeError;

    // 2. Return the recomputed profile data
    return { success: true, stats: profile };
  } catch (error: any) {
    console.error('❌ syncUserStatisticsAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to synchronize statistics.') };
  }
}

export async function recomputePlatformStatsAction() {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.rpc('recompute_platform_stats');
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('❌ recomputePlatformStatsAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to recompute platform stats.') };
  }
}

export async function recomputeAllUserProfilesAction() {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.rpc('recompute_all_user_profiles');
    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('❌ recomputeAllUserProfilesAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to recompute user profiles.') };
  }
}

export async function adminGetUsersAction(page = 1, pageSize = 50) {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
    const safePageSize = Number.isFinite(pageSize) ? Math.min(Math.max(1, Math.floor(pageSize)), 100) : 50;
    const from = (safePage - 1) * safePageSize;
    const to = from + safePageSize - 1;
    
    const { data: users, error, count } = await supabase
      .from('users')
      .select('id, email, display_name, is_admin, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    
    if (error) throw error;
    return { success: true, data: users || [], total: count || 0 };
  } catch (error: any) {
    console.error('❌ adminGetUsersAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to fetch users.') };
  }
}

export async function adminGetUserLoginDatesAction(userId: string) {
  try {
    await requireAdmin();
    if (!userId || !UUID_REGEX.test(userId)) {
      return { success: false as const, error: 'Valid user ID is required.' };
    }
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc('get_admin_user_login_dates', { p_user_id: userId }).maybeSingle<AdminUserLoginDates>();
    if (!error) return { success: true as const, data };

    // A rollout without the new RPC can still read the latest Auth date.
    if (error.code !== 'PGRST202' && error.code !== '42883') throw error;
    const result = await supabase.auth.admin.getUserById(userId);
    if (result.error) throw result.error;
    const account = result.data.user;
    if (!account || account.is_anonymous) return { success: true as const, data: null };
    return {
      success: true as const,
      data: {
        account_created_at: account.created_at ?? null,
        first_sign_in_at: null,
        earliest_recorded_sign_in_at: account.last_sign_in_at ?? null,
        last_sign_in_at: account.last_sign_in_at ?? null,
      } satisfies AdminUserLoginDates,
    };
  } catch (error) {
    return { success: false as const, error: toSafeActionError(error, 'Could not read sign-in dates.') };
  }
}

export async function adminGetUserDetailAction(userId: string) {
  try {
    await requireAdmin();
    if (!userId || !UUID_REGEX.test(userId)) {
      return { success: false, error: 'Valid user ID is required.' };
    }
    
    const supabase = getSupabaseAdmin();
    
    const [{ data: user }, { data: mindmaps }, { data: chatSessions }, { data: events }] = await Promise.all([
      supabase.from('users').select('*').eq('id', userId).single(),
      supabase.from('mindmaps').select('id, topic, created_at, node_count, is_public').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
      supabase.from('chat_sessions').select('id, title, created_at, messages').eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
      supabase.from('user_events').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
    ]);
    
    if (!user) return { success: false, error: 'User not found' };
    
    return { success: true, data: { user, mindmaps: mindmaps || [], chatSessions: chatSessions || [], events: events || [] } };
  } catch (error: any) {
    console.error('❌ adminGetUserDetailAction failed:', error.message);
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch user details.' };
  }
}

export async function adminGetActivityLogAction(limit = 100, offset = 0) {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(1, Math.floor(limit)), 200) : 100;
    const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;
    
    const { data: logs, error, count } = await supabase
      .from('admin_activity_log')
      .select('*', { count: 'exact' })
      .order('timestamp', { ascending: false })
      .range(safeOffset, safeOffset + safeLimit - 1);
    
    if (error) throw error;
    return { success: true, data: logs || [], total: count || 0 };
  } catch (error: any) {
    console.error('❌ adminGetActivityLogAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to fetch activity log.') };
  }
}

export async function adminGetStatsAction() {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    
    const [{ count: usersCount }, { count: mapsCount }, { count: chatCount }, { count: publicMapsCount }] = await Promise.all([
      supabase.from('users').select('*', { count: 'exact', head: true }),
      supabase.from('mindmaps').select('*', { count: 'exact', head: true }),
      supabase.from('chat_sessions').select('*', { count: 'exact', head: true }),
      supabase.from('public_mindmaps').select('*', { count: 'exact', head: true }).eq('is_public', true),
    ]);

    return {
      success: true,
      data: {
        users: usersCount || 0,
        mindmaps: mapsCount || 0,
        chatSessions: chatCount || 0,
        publicMaps: publicMapsCount || 0,
      }
    };
  } catch (error: any) {
    console.error('❌ adminGetStatsAction failed:', error.message);
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch stats.' };
  }
}

export async function adminGetFeedbackAction(filters?: { type?: string; status?: string; priority?: string }) {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    let query = supabase.from('feedback').select('*').order('created_at', { ascending: false });

    if (filters?.type && filters.type !== 'all') query = query.eq('type', filters.type);
    if (filters?.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters?.priority && filters.priority !== 'all') query = query.eq('priority', filters.priority);

    const { data, error } = await query;
    if (error) throw error;

    return { success: true, data: data || [] };
  } catch (error: any) {
    console.error('Error getting feedback:', error);
    const msg = error?.message || '';
    return {
      success: false,
      error: msg.includes('Admin privileges') || msg.includes('Authentication')
        ? msg
        : 'Failed to get feedback',
    };
  }
}

export async function adminUpdateFeedbackAction(feedbackId: string, updates: { status?: string; adminNotes?: string }) {
  try {
    await requireAdmin();

    if (!feedbackId || typeof feedbackId !== 'string' || feedbackId.trim().length === 0 || feedbackId.length > 128) {
      return { success: false, error: 'Invalid feedback ID' };
    }

    const parsedUpdates = AdminFeedbackUpdateSchema.safeParse(updates);
    if (!parsedUpdates.success) {
      return { success: false, error: parsedUpdates.error.issues[0]?.message || 'Invalid update fields' };
    }

    const mappedUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (parsedUpdates.data.status !== undefined) {
      mappedUpdates.status = parsedUpdates.data.status;
    }
    if (parsedUpdates.data.adminNotes !== undefined) {
      mappedUpdates.admin_notes = parsedUpdates.data.adminNotes;
    }

    const supabase = getSupabaseAdmin();
    const { error: updateErr } = await supabase.from('feedback').update(mappedUpdates).eq('id', feedbackId);
    if (updateErr) throw updateErr;

    return { success: true };
  } catch (error: any) {
    console.error('Error updating feedback:', error);
    const msg = error?.message || '';
    return {
      success: false,
      error: msg.includes('Admin privileges') || msg.includes('Authentication')
        ? msg
        : 'Failed to update feedback',
    };
  }
}

export async function adminGetAITelemetryAction(limit = 100) {
  try {
    await requireAdmin();
    const supabase = getSupabaseAdmin();
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(1, Math.floor(limit)), 500) : 100;
    
    const { data, error } = await supabase
      .from('ai_calls')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    
    if (error) throw error;
    return { success: true, data: data || [] };
  } catch (error: any) {
    console.error('❌ adminGetAITelemetryAction failed:', error.message);
    return { success: false, error: toSafeActionError(error, 'Failed to fetch AI telemetry.') };
  }
}