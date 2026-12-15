'use client';

import { useEffect, useState, useMemo, lazy, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';import {
  Users,
  ShieldAlert,
  Loader2,
  Brain,
  BrainCircuit,
  RefreshCw,
  MessageSquare,
  Activity,
  LogOut,
  ChevronDown,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { FAQSection } from '@/components/faq-section';
import { ADMIN_FAQS } from '@/data/faq';
import { useToast } from '@/hooks/use-toast';

import { formatDistanceToNow, format } from 'date-fns';
import { AdminStats } from '@/types/chat';
import { AdminActivityLogEntry } from '@/lib/admin-utils';
import { logAdminActivity, subscribeToAdminActivityLogs } from '@/lib/tracker';
import { AdminTab, DashboardMetrics, DEFAULT_MAP_ANALYTICS } from '@/types/admin';
import { useAdminDashboard } from '@/hooks/use-admin-dashboard';
import { globalListenerManager } from '@/lib/listener-manager';
import { sortByTimestamp } from '@/lib/timestamp-utils';

// Lazy Loaded Tab Components
const DashboardTab = lazy(() => import('@/components/admin/DashboardTab').then(m => ({ default: m.DashboardTab })));
const UsersTab = lazy(() => import('@/components/admin/UsersTab').then(m => ({ default: m.UsersTab })));
const LogsTab = lazy(() => import('@/components/admin/LogsTab').then(m => ({ default: m.LogsTab })));
const UserDetailDialog = lazy(() => import('@/components/admin/UserDetailDialog'));

import { FeedbackCards } from '@/components/feedback/FeedbackCards';
import { FirstMapFeedbackTotals } from '@/components/feedback/FirstMapFeedbackTotals';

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
  const [logFilter, setLogFilter] = useState<AdminActivityLogEntry['type'] | 'all'>('all');

  const [topContributorsStatFilter, setTopContributorsStatFilter] = useState<string>('totalMapsCreated');
  const [liveLogs, setLiveLogs] = useState<any[]>([]);
  const [liveUsers] = useState<any[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(new Date());

  // logAdminActivity and subscribeToAdminActivityLogs are imported directly from @/lib/tracker
  
  const { 
    data: dashboardData, 
    isLoading: isDashboardLoading,
    bundle,
    refreshBundle
  } = useAdminDashboard();

  const feedbackData = useMemo(() => bundle?.feedback || [], [bundle?.feedback]);

  const listenerIdsRef = useRef<string[]>([]);

  useEffect(() => {
    if (!supabase) return;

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
  }, [supabase, refreshBundle]);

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
      totalUsers: platformP.total_users || 0,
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
  }, [dashboardData, bundle]);

  const lastSyncedAt = manualSyncedAt || platformUpdatedAt;

  useEffect(() => {
    if (!isUserLoading && !isAdmin) router.push('/');
  }, [isUserLoading, isAdmin, router]);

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


  const navItems = [
    { id: 'dashboard' as AdminTab, label: 'Overview', icon: Brain, desc: 'System overview and metrics' },
    { id: 'users' as AdminTab, label: 'Users', icon: Users, desc: 'Manage user accounts' },
    { id: 'logs' as AdminTab, label: 'Activity', icon: Activity, desc: 'Live event stream' },
    { id: 'feedback' as AdminTab, label: 'Feedback', icon: MessageSquare, desc: 'User reports' },
  ];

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
    <div className="min-h-screen bg-background flex flex-col relative overflow-hidden selection:bg-primary/30">
      <div className="flex-1 relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:px-10 pb-32">
        <header className="mb-10 sm:mb-12 flex flex-col md:flex-row md:items-end justify-between gap-6 sm:gap-8">
          <div>
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-4 mb-2"
            >
              <div className="clay-icon-bubble h-12 w-12 rounded-2xl flex items-center justify-center">
                <ShieldAlert className="h-6 w-6 text-accent" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">Admin</p>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground leading-none mt-1">Dashboard</h1>
                <a href="/admin/agents" className="text-sm underline">Agent Management</a>
              </div>
            </motion.div>
          </div>

          <div className="flex items-center gap-4">
            <div className="clay-card flex items-center gap-4 px-4 sm:px-5 py-2.5 rounded-2xl">
              <div className="flex flex-col items-end">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-0.5">Sync Status</span>
                <div className="flex items-center gap-2">
                  {isDashboardLoading || isSyncing ? (
                    <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-accent">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">Syncing...</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span className="text-[11px] font-semibold">
                        {lastSyncedAt
                          ? `Updated ${formatDistanceToNow(new Date(lastSyncedAt), { addSuffix: true })}`
                          : 'Synced'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Split action: Refresh (primary) + Recompute only (dropdown) */}
              <DropdownMenu>
                <div className="flex items-center gap-px">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={handleForceRefresh}
                          disabled={isSyncing || isDashboardLoading}
                          aria-label="Refresh and sync dashboard data"
                          className={cn(
                            "clay-btn p-2.5 rounded-l-xl text-muted-foreground hover:text-foreground transition-all group",
                            (isSyncing || isDashboardLoading) && "opacity-50 cursor-not-allowed"
                          )}
                        >
                          <RefreshCw className={cn("h-4 w-4 group-hover:rotate-180 transition-transform duration-700", (isSyncing || isDashboardLoading) && "animate-spin")} />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="bg-popover border-border text-xs">
                        Full refresh: recompute + sync source tables
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={isSyncing || isDashboardLoading}
                      aria-label="More sync actions"
                      className={cn(
                        "clay-btn p-2.5 rounded-r-xl text-muted-foreground hover:text-foreground transition-all",
                        (isSyncing || isDashboardLoading) && "opacity-50 cursor-not-allowed"
                      )}
                    >
                      <ChevronDown className="h-3 w-3" />
                    </button>
                  </DropdownMenuTrigger>
                </div>

                <DropdownMenuContent
                  align="end"
                  sideOffset={6}
                  className="bg-popover border-border text-foreground min-w-[180px]"
                >
                  <DropdownMenuItem
                    onClick={handleRecompute}
                    disabled={isRecomputing || isSyncing}
                    className="cursor-pointer gap-3 py-2.5"
                  >
                    <RefreshCw className={cn("h-4 w-4 text-accent", isRecomputing && "animate-spin")} />
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold">Recompute Only</span>
                      <span className="text-xs text-muted-foreground">Rebuild stats from raw events</span>
                    </div>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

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
                  setActiveTab={setActiveTab}
                />
              )}
              {activeTab === 'users' && (
                <UsersTab 
                  searchTerm={userSearchTerm}
                  setSearchTerm={setUserSearchTerm}
                  sortBy={userSortBy}
                  setSortBy={setUserSortBy as any}
                  filteredUsers={users.filter(u => 
                    u.displayName?.toLowerCase().includes(userSearchTerm.toLowerCase()) || 
                    u.email?.toLowerCase().includes(userSearchTerm.toLowerCase())
                  )}
                  isLoading={isDashboardLoading}
                  isDeepLoading={false}
                  loadMoreFromSupabase={async () => {}}
                  setSelectedUser={setSelectedUser}
                  setIsUserDetailOpen={setIsUserDetailOpen}
                />
              )}
              {activeTab === 'logs' && (
                <LogsTab 
                  activityLogs={activityLogs}
                  isLogsLoading={isDashboardLoading}
                  loadActivityLogs={refreshBundle}
                  logFilter={logFilter as any}
                  setLogFilter={setLogFilter as any}
                />
              )}
              {activeTab === 'feedback' && (
                <>
                  <FirstMapFeedbackTotals />
                  <FeedbackCards data={feedbackData} adminUserId={user?.id || ''} onRefresh={refreshBundle} isLoading={isDashboardLoading && feedbackData.length === 0} />
                </>
              )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Floating Bottom Dock */}
      <nav aria-label="Admin sections" className="fixed bottom-4 sm:bottom-8 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1.5rem)]">
        <motion.div 
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="clay-navbar flex items-center gap-1 sm:gap-2 p-1.5 sm:p-2 rounded-full overflow-x-auto no-scrollbar"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                className={`group relative flex items-center gap-2 sm:gap-3 px-3.5 sm:px-5 py-2.5 sm:py-3.5 rounded-full transition-colors duration-200 shrink-0 ${isActive ? 'bg-white/10 text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-white/5'}`}
              >
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                <span className={`text-xs font-bold tracking-wider uppercase overflow-hidden ${isActive ? 'inline-block' : 'hidden md:inline-block'}`}>
                  {item.label}
                </span>
                {isActive && (
                  <motion.div 
                    layoutId="dock-active"
                    className="absolute inset-0 rounded-full border border-white/20 select-none pointer-events-none"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
                  />
                )}
              </button>
            );
          })}
          <div className="w-px h-7 bg-border mx-1 shrink-0" />
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button 
                  type="button"
                  onClick={() => router.push('/')}
                  aria-label="Exit Admin"
                  className="p-2.5 sm:p-3.5 rounded-full text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <LogOut className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="bg-popover border-border text-xs">Exit Admin</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </motion.div>
      </nav>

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
