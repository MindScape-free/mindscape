import 'server-only';

export const FREE_STARTER_MAPS_LIMIT = 5;

export const FREE_MAP_TASK_TYPES = [
  'generate-mind-map',
  'generate-mind-map-from-text',
  'generate-mind-map-from-pdf',
  'generate-mind-map-from-image',
  'generate-mind-map-from-website',
  'generate-mind-map-from-youtube',
  // Legacy taskType values recorded prior to standardization
  'generate-mindmap-website',
] as const;

export interface FreeMapQuotaStatus {
  limit: number;
  used: number;
  remaining: number;
  allowed: boolean;
}

export function evaluateFreeMapQuota(
  used: number,
  limit: number = FREE_STARTER_MAPS_LIMIT,
): FreeMapQuotaStatus {
  const safeUsed = Number.isFinite(used) && used > 0 ? Math.floor(used) : 0;
  const remaining = Math.max(0, limit - safeUsed);
  return {
    limit,
    used: safeUsed,
    remaining,
    allowed: safeUsed < limit,
  };
}

export const FREE_MAP_QUOTA_EXCEEDED_MESSAGE =
  `You've used your ${FREE_STARTER_MAPS_LIMIT} free starter maps. Add your own API key in Profile → AI Lab to keep generating unlimited mind maps.`;

/**
 * Computes how many free starter maps a signed-in user has already consumed
 * using existing Supabase tables (`mindmaps` and `ai_calls`), so no manual
 * database migration is required.
 */
export async function getFreeMapQuotaForUser(userId: string): Promise<FreeMapQuotaStatus> {
  const { getSupabaseAdmin } = await import('@/lib/supabase-server');
  const supabase = getSupabaseAdmin();

  const [savedRes, callsRes] = await Promise.all([
    supabase
      .from('mindmaps')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId),
    supabase
      .from('ai_calls')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('was_error', false)
      .in('task_type', [...FREE_MAP_TASK_TYPES]),
  ]);

  // A missing or failed count is not evidence of zero usage. Fail closed
  // instead of offering additional server-funded generations during an outage.
  if (savedRes.error || callsRes.error ||
      !Number.isSafeInteger(savedRes.count) || !Number.isSafeInteger(callsRes.count) ||
      savedRes.count == null || callsRes.count == null ||
      savedRes.count < 0 || callsRes.count < 0) {
    throw new Error('Starter map quota could not be verified. Please try again shortly.');
  }
  return evaluateFreeMapQuota(Math.max(savedRes.count, callsRes.count));
}

export async function assertFreeMapQuotaOrThrow(userId: string): Promise<FreeMapQuotaStatus> {
  const status = await getFreeMapQuotaForUser(userId);
  if (!status.allowed) {
    throw new Error(FREE_MAP_QUOTA_EXCEEDED_MESSAGE);
  }
  return status;
}
