import { NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { getOrSetCache, invalidateCache } from '@/server/cache/admin.cache';
import { getAdminStats, getMindmapsList } from '@/server/admin/admin.service';
import { jsonSafe } from '@/lib/api-wrapper';

export const GET = jsonSafe(async (request: Request) => {
    const authCheck = await verifyAdminRequest(request);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const url = new URL(request.url);
    const forceRefresh = url.searchParams.get('refresh') === 'true';
    const action = url.searchParams.get('action') || 'stats';

    if (forceRefresh) {
      invalidateCache('admin:stats');
      invalidateCache('admin:mindmaps');
    }

    if (action === 'stats') {
      const { data, fromCache, age } = await getOrSetCache(
        'admin:stats',
        getAdminStats,
        60 * 1000
      );

      return NextResponse.json({
        success: true,
        data,
        meta: {
          cached: fromCache,
          cacheAge: age,
          source: 'aggregation',
        },
      });
    }

    if (action === 'mindmaps') {
      const parsedLimit = parseInt(url.searchParams.get('limit') || '20', 10);
      const parsedOffset = parseInt(url.searchParams.get('offset') || '0', 10);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(1, parsedLimit), 100) : 20;
      const offset = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

      const { data, total, hasMore } = await getMindmapsList({
        limit,
        offset,
      });

      return NextResponse.json({
        success: true,
        data,
        pagination: {
          offset,
          total,
          hasMore,
        },
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });

});
