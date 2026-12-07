import { NextResponse } from 'next/server';
import { getSupabaseAdmin, verifyAdminRequest } from '@/lib/supabase-server';
import { jsonSafe } from '@/lib/api-wrapper';

// ── Route ─────────────────────────────────────────────────────

/**
 * POST /api/admin/recompute
 *
 * Triggers on-demand recomputation of aggregated data.
 *
 * Body (JSON):
 *   scope: 'profiles' | 'platform' | 'all' (default: 'all')
 *     - 'profiles'   → calls recompute_all_user_profiles()
 *     - 'platform'   → calls recompute_platform_stats()
 *     - 'all'        → calls both (profiles first, then platform)
 *
 * Returns:
 *   {
 *     success: true,
 *     results: {
 *       profiles?: string,   // status message from the function
 *       platform?: string,    // status message from the function
 *     },
 *     timing: {              // elapsed wall-clock time per step
 *       profiles?: number,
 *       platform?: number,
 *       total: number,
 *     }
 *   }
 */
export const POST = jsonSafe(async (request: Request) => {
  const startTotal = performance.now();

    // ── Auth ────────────────────────────────────────────────
    const authCheck = await verifyAdminRequest(request);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // ── Parse body ──────────────────────────────────────────
    let scope: 'profiles' | 'platform' | 'all' = 'all';
    try {
      const body = await request.json();
      if (body?.scope === 'profiles' || body?.scope === 'platform') {
        scope = body.scope;
      }
    } catch {
      // No body or invalid JSON — default to 'all'
    }

    const supabase = getSupabaseAdmin();
    const results: { profiles?: string; platform?: string } = {};
    const timing: { profiles?: number; platform?: number; total: number } = { total: 0 };

    console.log(`🔄 [RecomputeAPI] Triggering recompute scope=${scope}`);

    // ── 1. Recompute all user profiles ─────────────────────
    if (scope === 'profiles' || scope === 'all') {
      const startProfiles = performance.now();

      const { data: profilesResult, error: profilesError } = await supabase.rpc('recompute_all_user_profiles');

      if (profilesError) {
        console.error('[RecomputeAPI] recompute_all_user_profiles failed:', profilesError.message);
        results.profiles = 'Failed to recompute profiles';
      } else {
        results.profiles = profilesResult || 'Profiles recomputed (no status returned)';
      }

      timing.profiles = Math.round(performance.now() - startProfiles);
      console.log(`   ✅ Profiles: ${results.profiles} (${timing.profiles}ms)`);
    }

    // ── 2. Recompute platform stats ─────────────────────────
    if (scope === 'platform' || scope === 'all') {
      const startPlatform = performance.now();

      const { data: platformResult, error: platformError } = await supabase.rpc('recompute_platform_stats');

      if (platformError) {
        console.error('[RecomputeAPI] recompute_platform_stats failed:', platformError.message);
        results.platform = 'Failed to recompute platform stats';
      } else {
        results.platform = platformResult ? JSON.stringify(platformResult) : 'Platform stats recomputed (no data returned)';
      }

      timing.platform = Math.round(performance.now() - startPlatform);
      console.log(`   ✅ Platform: ${results.platform?.substring(0, 100)} (${timing.platform}ms)`);
    }

    timing.total = Math.round(performance.now() - startTotal);

    return NextResponse.json({
      success: true,
      results,
      timing,
      meta: {
        triggeredBy: authCheck.uid,
        timestamp: new Date().toISOString(),
      },
    });

});
