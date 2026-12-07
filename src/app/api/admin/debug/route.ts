import { NextResponse } from 'next/server';
import { getSupabaseAdmin, verifyAdminRequest } from '@/lib/supabase-server';
import { jsonSafe } from '@/lib/api-wrapper';

export const GET = jsonSafe(async (request: Request) => {
    const authCheck = await verifyAdminRequest(request);
    if (!authCheck.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const supabase = getSupabaseAdmin();
    
    if (!supabase) {
      return NextResponse.json({ 
        success: false, 
        error: 'Service unavailable',
      }, { status: 500 });
    }

    // Test fetching users (safe columns only — never expose raw PII rows in diagnostics)
    const { data: users, error: usersErr, count: usersCount } = await supabase
      .from('users')
      .select('id, display_name, is_admin, created_at', { count: 'exact' })
      .limit(10);
    
    // Test fetching stats (platform_stats replaced admin_stats)
    const { data: stats, error: statsErr } = await supabase
      .from('platform_stats')
      .select('id, updated_at')
      .eq('id', 'global')
      .single();
    
    // Test fetching logs
    const { data: logs, error: logsErr, count: logsCount } = await supabase
      .from('admin_activity_log')
      .select('id, type, timestamp', { count: 'exact' })
      .order('timestamp', { ascending: false })
      .limit(5);

    return NextResponse.json({
      success: true,
      diagnostics: {
        supabaseConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
        hasServiceKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      },
      data: {
        usersCount: usersCount || 0,
        statsExists: Boolean(stats),
        logsCount: logsCount || 0,
        hasErrors: {
          users: Boolean(usersErr),
          stats: Boolean(statsErr),
          logs: Boolean(logsErr),
        },
      },
      sampleUsers: (users || []).slice(0, 3),
      sampleLogs: (logs || []).slice(0, 3),
    });
});
