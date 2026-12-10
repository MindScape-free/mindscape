'use server';

import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { requireAdmin, requireAuth } from '@/lib/require-auth';
import { isFirstMapAnswer, isFirstMapContext, type FirstMapFeedbackTotal } from '@/lib/first-map-feedback';

const idSchema = z.string().uuid();

export async function claimCanvasFeedback(mapId: string): Promise<{ token: string; firstMap: boolean } | null> {
  if (!idSchema.safeParse(mapId).success) return null;
  try {
    const userId = await requireAuth();
    const db = getSupabaseAdmin();
    const owned = await db.from('mindmaps').select('id,created_at').eq('user_id', userId).eq('id', mapId).maybeSingle();
    if (owned.error || !owned.data) return null;

    const age = Date.now() - Date.parse(owned.data.created_at ?? '');
    let firstMap = false;
    if (age >= 0 && age < 86_400_000) {
      const earliest = await db.from('mindmaps').select('id').eq('user_id', userId)
        .is('parent_map_id', null).or('is_sub_map.is.null,is_sub_map.eq.false')
        .order('created_at', { ascending: true, nullsFirst: false }).order('id').limit(1).maybeSingle();
      if (earliest.error) return null;
      firstMap = earliest.data?.id === mapId;
    }

    const { data, error } = await db.rpc('claim_canvas_feedback', { p_user: userId, p_first_map: firstMap });
    return !error && typeof data === 'string' ? { token: data, firstMap } : null;
  } catch {
    return null;
  }
}

export async function submitCanvasFeedback(token: string, context: unknown, answer: unknown) {
  if (!idSchema.safeParse(token).success || !isFirstMapContext(context) || !isFirstMapAnswer(answer)) return { ok: false };
  try {
    const userId = await requireAuth();
    const { data, error } = await getSupabaseAdmin().rpc('record_canvas_feedback', {
      p_user: userId, p_prompt: token, p_context: context, p_answer: answer,
    });
    return { ok: !error && data === true };
  } catch {
    return { ok: false };
  }
}

export async function optOutCanvasFeedback() {
  try {
    const userId = await requireAuth();
    const { error } = await getSupabaseAdmin().from('canvas_feedback_preferences').upsert(
      { user_id: userId, opted_out: true }, { onConflict: 'user_id' },
    );
    return { ok: !error };
  } catch {
    return { ok: false };
  }
}

export async function getFirstMapFeedbackTotals(): Promise<FirstMapFeedbackTotal[] | null> {
  try {
    await requireAdmin();
    const { data, error } = await getSupabaseAdmin().from('canvas_feedback_totals').select('first_map,context,answer,total');
    if (error || !data) return null;
    return data.filter(row => typeof row.first_map === 'boolean' && isFirstMapContext(row.context) && isFirstMapAnswer(row.answer));
  } catch {
    return null;
  }
}
