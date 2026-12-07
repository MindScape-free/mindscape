'use server';

import { z } from 'zod';
import { FeedbackSchema, FeedbackInput } from '@/ai/schemas/feedback-schema';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { requireAuth, requireAdmin } from '@/lib/require-auth';
import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { getTrackingIdPrefix, formatDateForTrackingId, formatSeriesNumber, FeedbackType } from '@/types/feedback';

const FeedbackUpdateSchema = z.object({
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED', 'open', 'in_review', 'resolved', 'rejected']).optional(),
  adminNotes: z.string().max(5000).optional(),
});

async function generateTrackingId(type: FeedbackType): Promise<string> {
  const now = new Date();
  const prefix = getTrackingIdPrefix(type);
  const dateStr = formatDateForTrackingId(now);
  const counterId = `${prefix}-${dateStr}`;

  const supabase = getSupabaseAdmin();
  const { data } = await supabase.from('feedback_counters').select('last_number').eq('id', counterId).single();
  const seriesNumber = (data?.last_number || 0) + 1;

  await supabase.from('feedback_counters').upsert({ id: counterId, last_number: seriesNumber, last_updated: now.toISOString() }, { onConflict: 'id' });

  return `${prefix}-${dateStr}-${formatSeriesNumber(seriesNumber)}`;
}

export async function submitFeedbackAction(input: FeedbackInput) {
  try {
    const validated = FeedbackSchema.parse(input);
    const verifiedUserId = await requireAuth().catch(() => null);
    const supabase = getSupabaseAdmin();
    const feedbackId = crypto.randomUUID();
    const now = new Date().toISOString();
    const trackingId = await generateTrackingId(validated.type as FeedbackType);

    const { error: insertErr } = await supabase.from('feedback').insert({
      id: feedbackId,
      type: validated.type,
      title: validated.title,
      description: validated.description,
      affected_area: validated.affectedArea,
      priority: validated.priority,
      user_email: validated.userEmail,
      user_id: verifiedUserId,
      user_name: validated.userName,
      attachments: validated.attachments?.slice(0, 5),
      tracking_id: trackingId,
      status: 'OPEN',
      upvotes: 0,
      created_at: now,
      updated_at: now,
    });
    if (insertErr) throw insertErr;

    return { success: true, id: feedbackId, trackingId };
  } catch (error: any) {
    console.error('Error submitting feedback:', error);
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'Invalid feedback input' };
    }
    return { success: false, error: 'Failed to submit feedback' };
  }
}

export async function getFeedbackAction(filters?: { type?: string; status?: string; priority?: string }) {
  try {
    // P0 SECURITY: Require authenticated administrator before exposing feedback records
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

export async function updateFeedbackAction(feedbackId: string, updates: { status?: string; adminNotes?: string }, _adminUserId?: string) {
  try {
    // P0 SECURITY: Require authenticated administrator before modifying feedback records
    await requireAdmin();

    if (!feedbackId || typeof feedbackId !== 'string' || feedbackId.trim().length === 0 || feedbackId.length > 128) {
      return { success: false, error: 'Invalid feedback ID' };
    }

    const parsedUpdates = FeedbackUpdateSchema.safeParse(updates);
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

    revalidatePath('/admin');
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
