import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { jsonSafe } from '@/lib/api-wrapper';
import { rateLimit, createRateLimitResponse, getClientIdentifier } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export const GET = jsonSafe(async (req: NextRequest) => {
  const clientId = getClientIdentifier(req);
  const rateLimitResult = await rateLimit(clientId, 'default');
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) return rateLimitResponse;

  const supabase = getSupabaseAdmin();

  const [mapsResult, usersResult, nodesResult, studyResult] = await Promise.allSettled([
    supabase.from('mindmaps').select('id', { count: 'exact', head: true }),
    supabase.from('users').select('id', { count: 'exact', head: true }),
    supabase.from('mindmaps').select('node_count'),
    supabase.from('user_profiles').select('study_time_minutes'),
  ]);

  const mapsCount = mapsResult.status === 'fulfilled' ? (mapsResult.value.count ?? 0) : 0;
  const usersCount = usersResult.status === 'fulfilled' ? (usersResult.value.count ?? 0) : 0;
  const nodesCount = nodesResult.status === 'fulfilled'
    ? (nodesResult.value.data ?? []).reduce((sum: number, row: any) => sum + (row.node_count || 0), 0)
    : 0;
  const totalMinutes = studyResult.status === 'fulfilled'
    ? (studyResult.value.data ?? []).reduce((sum: number, row: any) => sum + (row.study_time_minutes || 0), 0)
    : 0;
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
