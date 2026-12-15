'use client';

import { useEffect, useState, useMemo, lazy, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import {
  ShieldAlert,
  Loader2,
  BrainCircuit,
  RefreshCw,
  ChevronDown,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { motion, AnimatePresence } from 'framer-motion';
import { FAQSection } from '@/components/faq-section';
import { ADMIN_FAQS } from '@/data/faq';
import { useToast } from '@/hooks/use-toast';

import { formatDistanceToNow, format } from 'date-fns';
import { AdminStats } from '@/types/chat';
import type { ActivityCategory, AdminActivityLogEntry } from '@/lib/admin-utils';
import { logAdminActivity, subscribeToAdminActivityLogs } from '@/lib/tracker';
import { AdminTab, DashboardMetrics, DEFAULT_MAP_ANALYTICS } from '@/types/admin';
import { useAdminDashboard } from '@/hooks/use-admin-dashboard';
import { globalListenerManager } from '@/lib/listener-manager';
import { sortByTimestamp } from '@/lib/timestamp-utils';

// Lazy Loaded Tab Components
const DashboardTab = lazy(() => import('@/components/admin/DashboardTab').then(m => ({ default: m.DashboardTab })));
const UsersTab = lazy(() => import('@/components/admin/UsersTab').then(m => ({ default: m.UsersTab })));
const LogsTab = lazy(() => import('@/components/admin/LogsTab').then(m => ({ default: m.LogsTab })));
const AgentManagement = lazy(() => import('@/components/admin/AgentManagement'));
const UserDetailDialog = lazy(() => import('@/components/admin/UserDetailDialog'));

import { FeedbackCards } from '@/components/feedback/FeedbackCards';
import { FirstMapFeedbackTotals } from '@/components/feedback/FirstMapFeedbackTotals';
import { AdminDock, AdminSectionHeading } from '@/components/admin/AdminWorkspace';

export default function AdminDashboard() {
  const { user, isAdmin, isUserLoading, supabase, session } = useAuth();
  const { toast } = useToast();

  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [manualSyncedAt, setManualSyncedAt] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRecomputing, setIsRecomputing] = useState(false);
  
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [userSortBy, setUserSortBy] = useState<'latest' | 'oldest' | 'a-z' | 'z-a' | 'all' | 'new'>('latest');
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [isUserDetailOpen, setIsUserDetailOpen] = useState(false);
  const [logFilter, setLogFilter] = useState<ActivityCategory | 'all'>('all');

  const [topContributorsStatFilter, setTopContributorsStatFilter] = useState<string>('totalMapsCreated');
  const [liveLogs, setLiveLogs] = useState<any[]>([]);
  const [liveUsers] = useState<any[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date());

  // logAdminActivity and subscribeToAdminActivityLogs are imported directly from @/lib/tracker
  
  const { 
    data: dashboardData, 
    isLoading: isDashboardLoading,
    error: dashboardError,
    bundle,
    refreshBundle
  } = useAdminDashboard();

  const feedbackData = useMemo(() => bundle?.feedback || [], [bundle?.feedback]);

  const listenerIdsRef = useRef<string[]>([]);

  useEffect(() => {
    if (!supabase || !isAdmin) return;

    const ids: string[] = [];

    // 1. Live Logs Subscriber
    const logsUnsub = subscribeToAdminActivityLogs((logs) => {
      setLiveLogs(logs);
    }, 'all', 100);
    ids.push(globalListenerManager.register('admin/logs', logsUnsub));

    // 2. Stats Live Listener — platform_stats is the source of truth,
    //    updated by cron every 5 min. The dashboard auto-refreshes on
    //    page load and via the Force Refresh button.
    //    (admin_stats was dropped in migration 00012)

    // 3. Optional Users real-time update
    const usersChannel = supabase
      .channel('admin-users-live')
      .on('postgres_changes', { 
        event: 'INSERT', 
        schema: 'public', 
        table: 'users'
      }, () => {
        refreshBundle();
      })
      .subscribe();
    
    ids.push(globalListenerManager.register('admin/users', () => {
      supabase.removeChannel(usersChannel);
    }));

    listenerIdsRef.current = ids;

    return () => {
      ids.forEach(id => globalListenerManager.unregister(id));
      listenerIdsRef.current = [];
    };
  }, [supabase, isAdmin, refreshBundle]);

  const activityLogs = useMemo(() => {
    const logMap = new Map();
    (bundle?.logs || []).forEach((log: any) => logMap.set(log.id, log));
    liveLogs.forEach((log: any) => logMap.set(log.id, log));
    return sortByTimestamp(Array.from(logMap.values()), (l: any) => l.timestamp, 'desc');
  }, [bundle?.logs, liveLogs]);

  // Deep fetch logic removed as per user request

  const users = useMemo(() => {
    const userMap = new Map<string, any>();
    (bundle?.users || []).forEach((u: any) => userMap.set(u.id, u));
    liveUsers.forEach(u => userMap.set(u.id, { ...userMap.get(u.id), ...u }));
    return sortByTimestamp(Array.from(userMap.values()), u => u.createdAt, 'desc');
  }, [bundle?.users, liveUsers]);

  const { stats, metrics, totalMindmapsEver, calculatedHealthScore, platformUpdatedAt } = useMemo(() => {
    if (!dashboardData) {
      return {
        stats: null as AdminStats | null,
        metrics: null as DashboardMetrics | null,
        totalMindmapsEver: 0,
        calculatedHealthScore: 0,
        platformUpdatedAt: null as string | null,
      };
    }
    const { platform, metrics: rawMetrics } = dashboardData;
    const platformP = platform || {};
    const mapAnalytics = rawMetrics?.mapAnalytics || { ...DEFAULT_MAP_ANALYTICS };
    const dailySnapshot = platformP.daily_snapshot || [];

    const derivedStats: AdminStats = {
      date: format(new Date(), 'yyyy-MM-dd'),
      totalUsers: users.length,
      totalMaps: platformP.total_maps || 0,
      totalMindmaps: platformP.total_maps || 0,
      totalMindmapsEver: platformP.total_maps_ever || 0,
      totalChats: platformP.total_chats || 0,
      totalNodes: platformP.total_nodes || 0,
      totalNodesActive: platformP.total_nodes_active || platformP.total_nodes || 0,
      totalImages: platformP.total_images || 0,
      dailyActiveUsers: platformP.active_users_24h || 0,
    };

    const heatmapDays = dailySnapshot.map((d: any) => {
      const normalizedDate = d.date ? d.date.substring(0, 10) : '';
      const newUsersCount = (bundle?.users || []).filter((u: any) => {
        if (!u.createdAt) return false;
        return u.createdAt.substring(0, 10) === normalizedDate;
      }).length;

      return {
        date: normalizedDate,
        newUsers: newUsersCount,
        newMaps: d.new_maps || d.newMaps || 0,
        newSubMaps: 0,
        activeUsers: d.active_users || 0,
        publicMaps: 0,
        privateMaps: 0,
        totalActions: d.new_events || 0,
      };
    });

    const derivedMetrics: DashboardMetrics = {
      newUsersToday: platformP.new_users_24h || 0,
      newUsersYesterday: 0,
      newMapsToday: platformP.new_maps_24h || 0,
      newMapsYesterday: 0,
      activeUsers24h: platformP.active_users_24h || 0,
      activeUsers48h: 0,
      engagementRate: platformP.engagement_rate || 0,
      totalMindmapsEver: platformP.total_maps_ever || 0,
      usersThisWeek: platformP.new_users_7d || 0,
      usersLastWeek: 0,
      mapsThisWeek: platformP.new_maps_7d || 0,
      mapsLastWeek: 0,
      avgMapsPerUser: platformP.avg_maps_per_user || 0,
      avgChatsPerUser: platformP.total_users > 0 ? (platformP.total_chats / platformP.total_users) : 0,
      latestUsers: rawMetrics?.latestUsers || [],
      latestMaps: [],
      heatmapDays,
      usersLast7Days: dailySnapshot.slice(-7).map((d: any) => ({ date: d.date ? d.date.substring(0, 10) : '', count: (d.active_users || 0) })),
      mapsLast7Days: dailySnapshot.slice(-7).map((d: any) => ({ date: d.date ? d.date.substring(0, 10) : '', count: (d.new_maps || 0) })),
      topUsers: rawMetrics?.topUsers || [],
      topMaps: [],
      mapAnalytics,
    };

    return {
      stats: derivedStats,
      metrics: derivedMetrics,
      totalMindmapsEver: platformP.total_maps_ever || 0,
      calculatedHealthScore: platformP.health_score || 100,
      platformUpdatedAt: platformP.updated_at || null,
    };
  }, [dashboardData, bundle, users.length]);

  const lastSyncedAt = manualSyncedAt || platformUpdatedAt;



  const handleForceRefresh = async () => {
    if (!session) return;
    setIsSyncing(true);
    const startTime = Date.now();
    try {
      const token = session.access_token;
      const recomputeHeaders: HeadersInit = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };
      const syncHeaders: HeadersInit = token ? { 'Authorization': `Bearer ${token}` } : {};
      
      // Step 1: Recompute aggregated stats from raw events
      const recRes = await fetch('/api/admin/recompute', {
        method: 'POST',
        headers: recomputeHeaders,
        body: JSON.stringify({ scope: 'all' }),
      });
      if (!recRes.ok) {
        const errData = await recRes.json().catch(() => ({}));
        console.warn('Recompute warning (continuing sync):', errData.error || recRes.status);
      } else {
        const recResult = await recRes.json();
        const timingParts: string[] = [];
        if (recResult.timing?.profiles) timingParts.push(`profiles: ${recResult.timing.profiles}ms`);
        if (recResult.timing?.platform) timingParts.push(`platform: ${recResult.timing.platform}ms`);
        console.log(`[Admin] Recompute done (${timingParts.join(', ')})`);
      }

      // Step 2: Sync raw data from source tables
      const syncRes = await fetch('/api/admin-sync', { method: 'POST', headers: syncHeaders });
      const syncJson = await syncRes.json().catch(() => ({}));
      
      if (syncRes.status === 429) {
        await refreshBundle(true);
        return;
      }
      if (syncRes.status === 403) return;
      if (!syncRes.ok) throw new Error(syncJson.error || `Sync failed with status ${syncRes.status}`);
      setManualSyncedAt(syncJson.timestamp || new Date().toISOString());
      
      const elapsed = Date.now() - startTime;
      await logAdminActivity({
        type: 'FULL_REFRESH',
        targetType: 'system',
        details: `Full refresh (recompute + sync) completed in ${elapsed}ms`,
        performedBy: user?.id,
      });
      
      // Step 3: Refresh dashboard
      await refreshBundle(true);
    } catch (e: any) {
      console.error('Manual sync error:', e);
      toast({
        variant: 'destructive',
        title: 'Refresh Failed',
        description: e.message || 'An unexpected error occurred during database refresh.'
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRecompute = async () => {
    if (!session) return;
    setIsRecomputing(true);
    const startTime = Date.now();
    try {
      const token = session.access_token;
      const headers: HeadersInit = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };

      const recRes = await fetch('/api/admin/recompute', {
        method: 'POST',
        headers,
        body: JSON.stringify({ scope: 'all' }),
      });

      if (!recRes.ok) {
        const errData = await recRes.json().catch(() => ({}));
        throw new Error(errData.error || `Recompute failed with status ${recRes.status}`);
      }

      const result = await recRes.json();

      const elapsed = Date.now() - startTime;
      const timingParts: string[] = [];
      if (result.timing?.profiles) timingParts.push(`profiles: ${result.timing.profiles}ms`);
      if (result.timing?.platform) timingParts.push(`platform: ${result.timing.platform}ms`);
      const timingStr = timingParts.length > 0 ? ` (${timingParts.join(', ')})` : '';

      await logAdminActivity({
        type: 'FULL_REFRESH',
        targetType: 'system',
        details: `On-demand recompute triggered${timingStr}`,
        performedBy: user?.id,
      });

      // Refresh the dashboard data after recompute
      await refreshBundle(true);

      toast({
        title: 'Stats Recalculated',
        description: `Profiles & platform stats recomputed in ${elapsed}ms${timingStr}`,
      });
    } catch (e: any) {
      console.error('Recompute error:', e);
      toast({
        variant: 'destructive',
        title: 'Recompute Failed',
        description: e.message || 'An unexpected error occurred during recomputation.'
      });
    } finally {
      setIsRecomputing(false);
    }
  };


  const selectSection = (section: AdminTab) => {
    setActiveTab(section);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // 1. Auth & Admin Guard
  if (isUserLoading) {
    return (
      <div role="status" aria-live="polite" className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-accent" aria-hidden="true" />
        <span className="sr-only">Checking permissions...</span>
      </div>
    );
  }

  if (!isAdmin && !isUserLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center">
        <div className="h-16 w-16 rounded-2xl bg-destructive/15 border border-destructive/30 flex items-center justify-center mb-6">
          <ShieldAlert className="h-8 w-8 text-destructive" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-2">Access Restricted</h1>
        <p className="text-muted-foreground max-w-md mb-8 text-sm sm:text-base">
          You don&apos;t have permission to view the admin dashboard.
        </p>
        <Button onClick={() => router.push('/')} variant="outline">
          Back to Home
        </Button>
      </div>
    );
  }

  // 2. Loading State with Timeout Fallback
  if (isDashboardLoading && !dashboardData) {
    return (
      <div role="status" aria-live="polite" className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <div className="relative">
          <div className="h-20 w-20 rounded-full border-2 border-primary/25 border-t-primary animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center">
            <BrainCircuit className="h-7 w-7 text-accent" aria-hidden="true" />
          </div>
        </div>
        <p className="text-muted-foreground font-semibold uppercase tracking-[0.2em] text-xs">Loading admin dashboard...</p>
      </div>
    );
  }

  // 3. Main Render
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-primary/30">
      <div className="mx-auto w-full max-w-7xl px-4 pt-6 pb-24 sm:px-6 sm:pt-9 lg:px-8">
        <AdminSectionHeading active={activeTab} actions={
          <>
            <span role="status" className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {isDashboardLoading || isSyncing || isRecomputing ? (
                <>
                  <Loader2 className="size-3.5 shrink-0 text-accent motion-safe:animate-spin" aria-hidden="true" />
                  Updating stats
                </>
              ) : lastSyncedAt ? (
                <>
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  Updated {formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true })}
                </>
              ) : null}
            </span>

            <DropdownMenu>
              <div className="inline-flex shrink-0">
                <Button type="button" variant="outline" size="sm"
                  onClick={handleForceRefresh}
                  disabled={isSyncing || isRecomputing || isDashboardLoading}
                  aria-label="Refresh dashboard data"
                  className="h-10 rounded-r-none border-r-0">
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Refresh
                </Button>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="icon"
                    disabled={isSyncing || isRecomputing || isDashboardLoading}
                    aria-label="More dashboard data actions"
                    className="size-10 rounded-l-none">
                    <ChevronDown className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
              </div>
              <DropdownMenuContent align="end" sideOffset={6} className="min-w-48">
                <DropdownMenuItem onClick={handleRecompute} disabled={isRecomputing || isSyncing}
                  className="gap-3 py-2.5">
                  <RefreshCw className="size-4 text-accent" aria-hidden="true" />
                  <div>
                    <span className="block font-medium">Rebuild stats</span>
                    <span className="block text-xs text-muted-foreground">Recalculate from recorded events</span>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        } />
        {dashboardError && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
            <span>{dashboardData ? 'Could not refresh the dashboard. Showing the last loaded data.' : 'Could not load the dashboard data.'}</span>
            <Button type="button" variant="outline" onClick={() => void refreshBundle()}>Retry</Button>
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'dashboard' && (
                <DashboardTab 
                  stats={stats}
                  metrics={metrics}
                  healthScore={calculatedHealthScore}
                  totalMindmapsEver={totalMindmapsEver}
                  isMonthLoading={isDashboardLoading}
                  selectedMonth={selectedMonth}
                  setSelectedMonth={setSelectedMonth}
                  topContributorsStatFilter={topContributorsStatFilter}
                  setTopContributorsStatFilter={setTopContributorsStatFilter}
                  setSelectedUser={setSelectedUser}
                  setIsUserDetailOpen={setIsUserDetailOpen}
                  setActiveTab={selectSection}
                />
              )}
              {activeTab === 'users' && (!dashboardError || dashboardData) && (
                <>
                  <UsersTab
                    searchTerm={userSearchTerm}
                    setSearchTerm={setUserSearchTerm}
                    sortBy={userSortBy}
                    setSortBy={value => {
                      if (value === 'latest' || value === 'oldest' || value === 'a-z') setUserSortBy(value);
                    }}
                    filteredUsers={users}
                    testUsers={dashboardData?.testProfiles}
                    isLoading={isDashboardLoading}
                    setSelectedUser={setSelectedUser}
                    setIsUserDetailOpen={setIsUserDetailOpen}
                  />
                </>
              )}
              {activeTab === 'logs' && (
                <LogsTab 
                  activityLogs={activityLogs}
                  isLogsLoading={isDashboardLoading}
                  loadActivityLogs={refreshBundle}
                  logFilter={logFilter}
                  setLogFilter={setLogFilter}
                />
              )}
              {activeTab === 'agents' && (
                <Suspense fallback={<p role="status" className="py-8 text-sm text-muted-foreground">Loading agent management…</p>}>
                  <AgentManagement />
                </Suspense>
              )}
              {activeTab === 'feedback' && (
                <>
                  <FirstMapFeedbackTotals />
                  <FeedbackCards adminLayout data={feedbackData} adminUserId={user?.id || ''} onRefresh={refreshBundle} isLoading={isDashboardLoading && feedbackData.length === 0} />
                </>
              )}
          </motion.div>
        </AnimatePresence>
      </div>

      <AdminDock active={activeTab} onChange={selectSection} onExit={() => router.push('/')} />

      <AnimatePresence>
        {isUserDetailOpen && selectedUser && (
          <UserDetailDialog 
            user={selectedUser} 
            isOpen={isUserDetailOpen} 
            onClose={() => setIsUserDetailOpen(false)} 
            onUserDeleted={refreshBundle}
          />
        )}
      </AnimatePresence>

      <FAQSection
        title="Admin FAQ"
        subtitle="Manage your platform, users, and monitor system health."
        items={ADMIN_FAQS}
        showSearch={true}
      />
    </div>
  );
}
