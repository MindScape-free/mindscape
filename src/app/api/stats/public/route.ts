import { NextRequest, NextResponse } from 'next/server';
import { getConfiguredAdminUserIds, getSupabaseAdmin } from '@/lib/supabase-server';
import { isPhaseTestAccount } from '@/lib/phase-test-accounts';
import { readDatabasePages } from '@/lib/database-pages';
import { jsonSafe } from '@/lib/api-wrapper';
import { rateLimit, createRateLimitResponse, getClientIdentifier } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export const GET = jsonSafe(async (req: NextRequest) => {
  const clientId = getClientIdentifier(req);
  const rateLimitResult = await rateLimit(clientId, 'default');
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) return rateLimitResponse;

  const supabase = getSupabaseAdmin();

  const configuredAdmins = new Set(getConfiguredAdminUserIds());
  const [maps, users, excludedUsers, nodesCount, totalMinutes] = await Promise.all([
    supabase.from('mindmaps').select('id', { count: 'exact', head: true }),
    supabase.from('users').select('id', { count: 'exact', head: true }),
    sumColumn((offset, size) => supabase.from('users').select('id, email, display_name, is_admin')
      .ilike('email', 'phase%@example.com').order('id').range(offset, offset + size - 1),
    row => isPhaseTestAccount(row, configuredAdmins) ? 1 : 0),
    sumColumn((offset, size) => supabase.from('mindmaps').select('node_count').order('id').range(offset, offset + size - 1), row => row.node_count),
    sumColumn((offset, size) => supabase.from('user_profiles').select('study_time_minutes').order('user_id').range(offset, offset + size - 1), row => row.study_time_minutes),
  ]);

  async function sumColumn<T>(
    read: Parameters<typeof readDatabasePages<T>>[0],
    value: (row: T) => number | null,
  ) {
    let total = 0;
    for await (const rows of readDatabasePages(read)) {
      for (const row of rows) total += value(row) ?? 0;
    }
    return total;
  }

  if (maps.error || users.error || maps.count == null || users.count == null) {
    throw new Error('Public totals could not be loaded');
  }
  const mapsCount = maps.count;
  const usersCount = Math.max(0, users.count - excludedUsers);
  const studyHours = Math.round(totalMinutes / 60);

  return NextResponse.json({
    mapsCount,
    usersCount,
    nodesCount,
    studyHours,
  }, {
    headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
    },
  });
});
