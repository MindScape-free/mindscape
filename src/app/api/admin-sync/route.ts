import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin, verifyAdminRequest } from '@/lib/supabase-server';
import { jsonSafe } from '@/lib/api-wrapper';

let lastSyncTime = 0;
const MIN_SYNC_INTERVAL_MS = 60 * 1000; // 1 minute minimum between syncs

function isValidCronSecret(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.substring(7);
  const expected = Buffer.from(cronSecret, 'utf8');
  const received = Buffer.from(token, 'utf8');
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(expected, received);
}

async function runAdminSync(request: Request) {
  const isCron = isValidCronSecret(request);
  if (!isCron) {
    const authCheck = await verifyAdminRequest(request);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
  }

  const nowMs = Date.now();
  if (lastSyncTime > 0 && nowMs - lastSyncTime < MIN_SYNC_INTERVAL_MS) {
    const waitTime = Math.ceil((MIN_SYNC_INTERVAL_MS - (nowMs - lastSyncTime)) / 1000);
    return NextResponse.json({ error: `Rate limited. Wait ${waitTime}s.` }, { status: 429 });
  }

  const timestamp = new Date().toISOString();
  const supabase = getSupabaseAdmin();

  console.log('📊 [AdminSync] Recomputing platform_stats...');

  // ── admin_stats is deprecated; only platform_stats is the source of truth ──
  // Trigger recompute to refresh platform_stats from user_profiles/events.
  const { error: recomputeError } = await supabase.rpc('recompute_platform_stats');
  if (recomputeError) {
    throw recomputeError;
  }

  lastSyncTime = nowMs;
  console.log('✅ [AdminSync] Sync completed');
  return NextResponse.json({ success: true, timestamp });
}

export const GET = jsonSafe(runAdminSync);
export const POST = jsonSafe(runAdminSync);
