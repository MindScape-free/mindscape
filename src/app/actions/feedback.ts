'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { FeedbackSchema, FeedbackInput } from '@/ai/schemas/feedback-schema';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getOptionalAuthUser, requireAdmin } from '@/lib/require-auth';
import { checkRateLimit } from '@/lib/rate-limit';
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
  const { data: rpcNumber, error: rpcError } = await supabase.rpc('next_feedback_counter', {
    p_counter_id: counterId,
  });

  if (!rpcError && typeof rpcNumber === 'number') {
    return `${prefix}-${dateStr}-${formatSeriesNumber(rpcNumber)}`;
  }

  // Fallback if migration has not been applied yet
  const { data } = await supabase.from('feedback_counters').select('last_number').eq('id', counterId).single();
  const seriesNumber = (data?.last_number || 0) + 1;
  await supabase.from('feedback_counters').upsert({ id: counterId, last_number: seriesNumber, last_updated: now.toISOString() }, { onConflict: 'id' });
  return `${prefix}-${dateStr}-${formatSeriesNumber(seriesNumber)}`;
}

async function getFeedbackClientIdentifier(userId: string | null): Promise<string> {
  if (userId) return `user:${userId}`;
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim();
    const realIp = hdrs.get('x-real-ip')?.trim();
    return `ip:${forwarded || realIp || 'unknown'}`;
  } catch {
    return 'ip:unknown';
  }
}

const ALLOWED_FEEDBACK_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
]);
const MAX_FEEDBACK_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const SIGNED_ATTACHMENT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export async function uploadFeedbackAttachmentAction(
  formData: FormData
): Promise<{ success: boolean; url?: string; path?: string; error?: string }> {
  try {
    const file = formData.get('file');
    const folderIdRaw = formData.get('folderId');
    if (!(file instanceof File)) {
      return { success: false, error: 'A valid file is required.' };
    }
    if (file.size <= 0 || file.size > MAX_FEEDBACK_FILE_BYTES) {
      return { success: false, error: 'Attachment must be 5 MB or smaller.' };
    }
    if (!file.type || !ALLOWED_FEEDBACK_MIME_TYPES.has(file.type)) {
      return { success: false, error: 'Unsupported attachment file type.' };
    }

    const sessionUser = await getOptionalAuthUser().catch(() => null);
    const identifier = await getFeedbackClientIdentifier(sessionUser?.userId ?? null);
    const limitResult = await checkRateLimit(identifier, 'feedback');
    if (!limitResult.success) {
      return { success: false, error: 'Too many uploads. Please try again later.' };
    }

    const folderId = typeof folderIdRaw === 'string' && /^[0-9a-f-]{36}$/i.test(folderIdRaw)
      ? folderIdRaw
      : crypto.randomUUID();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
    const filePath = `${folderId}/${crypto.randomUUID()}_${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const supabase = getSupabaseAdmin();
    const { error: uploadError } = await supabase.storage
      .from('feedback-attachments')
      .upload(filePath, buffer, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });

    if (uploadError) {
      console.error('Feedback attachment upload error:', uploadError);
      return { success: false, error: 'Could not upload attachment.' };
    }

    const { data: signedData } = await supabase.storage
      .from('feedback-attachments')
      .createSignedUrl(filePath, SIGNED_ATTACHMENT_TTL_SECONDS);

    return {
      success: true,
      path: filePath,
      url: signedData?.signedUrl || filePath,
    };
  } catch (error) {
    console.error('Error uploading feedback attachment:', error);
    return { success: false, error: 'Could not upload attachment.' };
  }
}

export async function submitFeedbackAction(input: FeedbackInput) {
  try {
    const validated = FeedbackSchema.parse(input);
    const sessionUser = await getOptionalAuthUser().catch(() => null);
    const identifier = await getFeedbackClientIdentifier(sessionUser?.userId ?? null);
    const limitResult = await checkRateLimit(identifier, 'feedback');
    if (!limitResult.success) {
      return { success: false, error: 'Too many feedback submissions. Please try again later.' };
    }

    const supabase = getSupabaseAdmin();
    const feedbackId = crypto.randomUUID();
    const now = new Date().toISOString();
    const trackingId = await generateTrackingId(validated.type as FeedbackType);

    // Derive identity from the verified session when signed in (never trust client-spoofed email/name)
    const userId = sessionUser?.userId ?? null;
    const userEmail = sessionUser ? sessionUser.email : (validated.userEmail?.trim() || null);
    const userName = sessionUser ? sessionUser.name : (validated.userName?.trim() || null);

    const { error: insertErr } = await supabase.from('feedback').insert({
      id: feedbackId,
      type: validated.type,
      title: validated.title,
      description: validated.description,
      affected_area: validated.affectedArea,
      priority: validated.priority,
      user_email: userEmail,
      user_id: userId,
      user_name: userName,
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

function extractFeedbackAttachmentPath(entry: string): string | null {
  const value = entry.trim();
  if (!value) return null;
  // Already a raw storage path: "<uuid>/<file>"
  if (!/^https?:\/\//i.test(value)) {
    return /^[0-9a-f-]{36}\/[^?#]+$/i.test(value) ? value : null;
  }
  try {
    const url = new URL(value);
    const marker = '/storage/v1/object/sign/feedback-attachments/';
    const idx = url.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = decodeURIComponent(url.pathname.slice(idx + marker.length));
    return rawPath && !rawPath.includes('..') ? rawPath : null;
  } catch {
    return null;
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

    const rows = data || [];
    const pathSet = new Set<string>();
    for (const row of rows) {
      if (!Array.isArray(row.attachments)) continue;
      for (const att of row.attachments) {
        if (typeof att !== 'string') continue;
        const path = extractFeedbackAttachmentPath(att);
        if (path) pathSet.add(path);
      }
    }

    const signedByPath = new Map<string, string>();
    if (pathSet.size > 0) {
      try {
        const { data: signedList } = await supabase.storage
          .from('feedback-attachments')
          .createSignedUrls([...pathSet], SIGNED_ATTACHMENT_TTL_SECONDS);
        for (const item of signedList || []) {
          if (item.path && item.signedUrl && !item.error) {
            signedByPath.set(item.path, item.signedUrl);
          }
        }
      } catch (signErr) {
        console.warn('[getFeedbackAction] Could not re-sign feedback attachments:', signErr);
      }
    }

    const hydrated = rows.map(row => {
      if (!Array.isArray(row.attachments) || signedByPath.size === 0) return row;
      return {
        ...row,
        attachments: row.attachments.map((att: unknown) => {
          if (typeof att !== 'string') return att;
          const path = extractFeedbackAttachmentPath(att);
          return (path && signedByPath.get(path)) || att;
        }),
      };
    });

    return { success: true, data: hydrated };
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
