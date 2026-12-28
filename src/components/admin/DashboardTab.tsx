'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { 
  Users, 
  Map as MapIcon, 
  TrendingUp, 
  Clock, 
  UserPlus, 
  Zap, 
  ArrowUpRight, 
  ArrowDownRight, 
  ChevronRight, 
  Heart, 
  Trophy, 
  Flame, 
  MessageSquare, 
  Globe, 
  FileText, 
  Image as ImageIcon, 
  Video, 
  Layers, 
  Lock, 
  Unlock, 
  UserRound, 
  Palette,
  BarChart3,
  ChevronLeft,
  Loader2,
  Copy,
  Brain,
  RefreshCw,
  Signal,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { format, formatDistanceToNow, isSameMonth, differenceInMinutes } from 'date-fns';
import { AdminStats, toDate } from '@/types/chat';
import { DashboardMetrics, AdminTab } from '@/types/admin';
import { ActivityIcon } from './AdminCommon';
import { 
  StatCardSkeleton, 
  HealthScoreSkeleton, 
  AnalyticsCardSkeleton, 
  HeatmapSkeleton, 
  TopContributorsSkeleton 
} from './AdminSkeletons';

interface DashboardTabProps {
  stats: AdminStats | null;
  metrics: DashboardMetrics | null;
  healthScore: number;
  totalMindmapsEver: number;
  isMonthLoading: boolean;
  selectedMonth: Date;
  setSelectedMonth: (date: Date) => void;
  topContributorsStatFilter: string;
  setTopContributorsStatFilter: (filter: string) => void;
  setSelectedUser: (user: any) => void;
  setIsUserDetailOpen: (open: boolean) => void;
  setActiveTab: (tab: AdminTab) => void;
}

const DashboardTabInner: React.FC<DashboardTabProps> = ({
  stats,
  metrics,
  healthScore,
  totalMindmapsEver,
  isMonthLoading,
  selectedMonth,
  setSelectedMonth,
  topContributorsStatFilter,
  setTopContributorsStatFilter,
  setSelectedUser,
  setIsUserDetailOpen,
  setActiveTab,
}) => {
  // Safe default for mapAnalytics - use spread to merge missing properties
  const mapAnalyticsDefault = {
    totalAnalyzed: 0,
    modeCounts: { single: 0, compare: 0, multi: 0 },
    depthCounts: { low: 0, medium: 0, deep: 0, unspecified: 0 },
    sourceCounts: {} as Record<string, number>,
    personaCounts: {} as Record<string, number>,
    subMapStats: { total: 0, parents: 0, avgPerParent: 0 },
    publicPrivate: { public: 0, private: 0 },
    avgNodesPerMap: 0,
    topPersona: 'N/A',
    featuredCount: 0,
    userStats: [],
  };
  // Spread operator ensures missing nested properties get defaults
  const safeMapAnalytics = {
    ...mapAnalyticsDefault,
    ...(metrics?.mapAnalytics || {}),
    modeCounts: { ...mapAnalyticsDefault.modeCounts, ...(metrics?.mapAnalytics?.modeCounts || {}) },
    depthCounts: { ...mapAnalyticsDefault.depthCounts, ...(metrics?.mapAnalytics?.depthCounts || {}) },
    subMapStats: { ...mapAnalyticsDefault.subMapStats, ...(metrics?.mapAnalytics?.subMapStats || {}) },
    publicPrivate: { ...mapAnalyticsDefault.publicPrivate, ...(metrics?.mapAnalytics?.publicPrivate || {}) },
    sourceCounts: { ...mapAnalyticsDefault.sourceCounts, ...(metrics?.mapAnalytics?.sourceCounts || {}) },
    personaCounts: { ...mapAnalyticsDefault.personaCounts, ...(metrics?.mapAnalytics?.personaCounts || {}) },
  };
  
  return (
    <div className="min-w-0 space-y-7">
      {/* Loading State */}
      {isMonthLoading ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <HealthScoreSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
          <HeatmapSkeleton />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AnalyticsCardSkeleton variant="mode" />
            <AnalyticsCardSkeleton variant="depth" />
          </div>
          <AnalyticsCardSkeleton variant="source" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AnalyticsCardSkeleton variant="submaps" />
            <AnalyticsCardSkeleton variant="public" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AnalyticsCardSkeleton variant="persona" />
            <TopContributorsSkeleton />
          </div>
        </>
      ) : (
        <>
          {/* Health Score + Primary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <motion.div 
              whileHover={{ y: -3, scale: 1.01 }}
              className="relative overflow-hidden rounded-2xl bg-card border border-border p-4 flex flex-col items-center justify-center shadow-sm group transition-all duration-500"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative mb-2">
                <svg className="w-12 h-12 -rotate-90">
                  <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeWidth="4" className="text-white/5" />
                  <motion.circle 
                    initial={{ strokeDasharray: "0 131.9" }}
                    animate={{ strokeDasharray: `${(healthScore / 100) * 131.9} 131.9` }}
                    transition={{ duration: 1.5, ease: "easeOut" }}
                    cx="24" cy="24" r="21" fill="none" 
                    stroke="currentColor" strokeWidth="4" 
                    strokeLinecap="round"
                    className={healthScore >= 70 ? 'text-emerald-400' : healthScore >= 40 ? 'text-amber-400' : 'text-rose-400'}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className={`text-sm font-black tracking-tighter ${healthScore >= 70 ? 'text-emerald-400' : healthScore >= 40 ? 'text-amber-400' : 'text-rose-400'}`}>
                    {healthScore}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 mb-1.5 relative z-10">
                <Heart className={`h-2.5 w-2.5 ${healthScore >= 70 ? 'text-emerald-400' : healthScore >= 40 ? 'text-amber-400' : 'text-rose-400'}`} />
                <span className="text-[9px] font-black uppercase tracking-[0.1em] text-zinc-400">Health</span>
              </div>
              <Badge className={`text-[7px] font-black uppercase px-1.5 py-0 rounded-full ${
                healthScore >= 70 
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                  : healthScore >= 40 
                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' 
                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
              }`}>
                {healthScore >= 70 ? 'Healthy' : healthScore >= 40 ? 'Stable' : 'Critical'}
              </Badge>
            </motion.div>

            {[
              { label: 'Registered accounts', value: stats?.totalUsers ?? null, icon: Users, color: 'violet' },
              { label: 'Active Maps', value: stats?.totalMaps || 0, icon: MapIcon, color: 'blue' },
              { label: 'Current Nodes', value: stats?.totalNodesActive || 0, icon: Layers, color: 'indigo' },
              { label: 'Total Nodes (inc. deleted)', value: stats?.totalNodes || 0, icon: Signal, color: 'violet' },
              { label: 'AI Chats', value: stats?.totalChats || 0, icon: MessageSquare, color: 'emerald' },
            ].map((stat: any) => (
              <motion.div 
                key={stat.label}
                whileHover={{ y: -2, scale: 1.01 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-3 flex flex-col shadow-sm group transition-all duration-500"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                
                <div className="flex items-center justify-between mb-2 relative z-10">
                  <div className="flex items-center gap-1.5">
                    <div className="p-1.5 bg-white/5 rounded-lg border border-white/10 group-hover:bg-white/10 transition-colors">
                      <stat.icon className={`h-3.5 w-3.5 text-${stat.color}-400`} />
                    </div>
                    <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
                  </div>
                </div>
                
                <div className="relative z-10">
                  <p className="text-2xl font-semibold tabular-nums text-foreground">{stat.value == null ? 'Unavailable' : stat.value.toLocaleString()}</p>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Created', value: totalMindmapsEver || 0, icon: RefreshCw },
              { label: 'Avg Complexity', value: Number(safeMapAnalytics.avgNodesPerMap).toFixed(1), icon: Layers },
              { label: 'Total Images', value: stats?.totalImages || 0, icon: ImageIcon },
              { label: 'Active Today', value: metrics?.activeUsers24h || 0, icon: Zap },
              { label: 'Engagement', value: `${Math.round(metrics?.engagementRate ?? 0)}%`, icon: ActivityIcon },
              { label: 'New Users', value: metrics?.newUsersToday || 0, icon: UserPlus, sub: metrics?.newUsersYesterday || 0, trend: (metrics?.newUsersToday || 0) >= (metrics?.newUsersYesterday || 0) },
            ].map((stat) => (
              <motion.div 
                key={stat.label}
                whileHover={{ y: -2 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-3 shadow-sm group transition-all duration-500"
              >
                <div className="flex items-center gap-2 mb-2 relative z-10">
                  <div className="p-1 bg-white/5 rounded-md group-hover:bg-white/10 transition-colors">
                    <stat.icon className="h-3 w-3 text-white/50" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">{stat.label}</span>
                </div>
                
                <div className="flex items-end justify-between relative z-10">
                  <p className="text-xl font-semibold tabular-nums text-foreground">{stat.value}</p>
                  {'sub' in stat && (
                    <div className="flex items-center gap-1 mb-0.5">
                      {stat.trend ? <ArrowUpRight className="h-2.5 w-2.5 text-emerald-400" /> : <ArrowDownRight className="h-2.5 w-2.5 text-rose-400" />}
                      <span className="text-[9px] font-bold text-zinc-600">{stat.sub}</span>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </div>

          <motion.div 
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl bg-card border border-border p-5 shadow-sm relative overflow-hidden group"
          >
            <div className="absolute top-0 right-0 w-64 h-64 bg-violet-500/5 rounded-full blur-[80px] pointer-events-none" />
            
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/5 rounded-xl border border-white/10 shadow-lg">
                  <ActivityIcon className="h-4 w-4 text-violet-400" />
                </div>
                <div>
                  <p className="text-base font-black text-white tracking-tight">Daily activity</p>
                  <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.2em] mt-0.5">User interactions per day</p>
                </div>
              </div>

              <div className="flex items-center gap-6">
                <div className="flex items-center gap-3 bg-zinc-950/40 px-3 py-1.5 rounded-full border border-white/5">
                  <span className="text-[8px] text-zinc-600 font-black uppercase tracking-tighter">Quiet</span>
                  <div className="flex gap-1.5">
                    {[
                      'bg-white/5', 
                      'bg-white/10', 
                      'bg-white/20', 
                      'bg-violet-500/50', 
                      'bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.4)]'
                    ].map((c, i) => (
                      <div key={i} className={`h-2.5 w-2.5 rounded-[2px] ${c}`} />
                    ))}
                  </div>
                  <span className="text-[8px] text-zinc-600 font-black uppercase tracking-tighter">Surge</span>
                </div>

                <div className="flex items-center gap-3 bg-zinc-900/50 p-1 rounded-xl border border-white/5">
                  <button
                    onClick={() => setSelectedMonth(new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() - 1, 1))}
                    disabled={isMonthLoading}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-50 transition-all"
                  >
                    <ChevronLeft className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                  <span className="text-[10px] font-black text-white min-w-[100px] text-center uppercase tracking-widest">
                    {isMonthLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin mx-auto text-violet-400" /> : format(selectedMonth, 'MMMM yyyy')}
                  </span>
                  <button
                    onClick={() => setSelectedMonth(new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 1))}
                    disabled={isMonthLoading || isSameMonth(selectedMonth, new Date())}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-50 transition-all"
                  >
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>
                </div>
              </div>

              {/* Data Limitation Warning */}
              {!isSameMonth(selectedMonth, new Date()) && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="mt-6 p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-center gap-3 relative z-10"
                >
                  <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                  <p className="text-[10px] font-bold text-amber-400/80 uppercase tracking-wide">
                    Historical activity for <span className="text-amber-400 font-black">{format(selectedMonth, 'MMMM yyyy')}</span> is currently locked.
                    The current sync window is limited to the last 30 orbital cycles.
                  </p>
                </motion.div>
              )}
            </div>

            <TooltipProvider delayDuration={0}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(28px,1fr))] gap-2 relative z-10">
                {(() => {
                  const year = selectedMonth.getFullYear();
                  const month = selectedMonth.getMonth();
                  const daysInMonth = new Date(year, month + 1, 0).getDate();
                  const today = new Date();
                  const todayStr = format(today, 'yyyy-MM-dd');
                  
                  const allDays = [];
                  for (let i = 1; i <= daysInMonth; i++) {
                    const d = new Date(year, month, i);
                    const dateStr = format(d, 'yyyy-MM-dd');
                    const data = metrics?.heatmapDays?.find((day: any) => day.date === dateStr);
                    const isToday = dateStr === todayStr;
                    const isFuture = d > today;
                    allDays.push({
                      date: dateStr,
                      data: data || { date: dateStr, newUsers: 0, newMaps: 0, newSubMaps: 0, activeUsers: 0, publicMaps: 0, privateMaps: 0 },
                      isToday,
                      isFuture
                    });
                  }
                  
                  const maxActivity = Math.max(1, ...allDays.map(d => (d.data.newUsers || 0) + (d.data.newMaps || 0) + (d.data.activeUsers || 0) + (d.data.totalActions || 0)));
                  
                  return allDays.map(({ date, data, isToday, isFuture }) => {
                    const totalActivity = (data.newUsers || 0) + (data.newMaps || 0) + (data.activeUsers || 0) + (data.totalActions || 0);
                    const ratio = totalActivity / maxActivity;
                    const intensity = isFuture ? 'bg-white/[0.02]' : 
                      totalActivity === 0 ? 'bg-white/5' : 
                      ratio <= 0.25 ? 'bg-white/10 border border-white/5' : 
                      ratio <= 0.5 ? 'bg-white/20 border border-white/5' : 
                      ratio <= 0.75 ? 'bg-violet-500/50 border border-violet-400/20' : 
                      'bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.4)] border border-violet-200/30';
                    
                    return (
                      <Tooltip key={date}>
                        <TooltipTrigger asChild>
                          <motion.div 
                            whileHover={{ scale: 1.2, zIndex: 20 }}
                            className={`aspect-square flex items-center justify-center rounded-lg ${intensity} transition-all cursor-default ${isToday ? 'ring-2 ring-white/50 shadow-[0_0_20px_rgba(255,255,255,0.2)]' : ''} ${isFuture ? 'opacity-20' : ''}`}
                          >
                            <span className="text-[8px] text-white/40 font-black">{format(new Date(date), 'd')}</span>
                          </motion.div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="bg-zinc-950 border border-white/10 text-[10px] p-4 min-w-[200px] backdrop-blur-3xl shadow-2xl">
                          <p className="text-white font-black mb-3 border-b border-white/5 pb-2 text-xs">{format(new Date(date), 'EEEE, MMM d')}</p>
                          <div className="space-y-2">
                            <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-blue-400"><Users className="h-3 w-3" /> New Users</div><span className="font-black">{data.newUsers}</span></div>
                            <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-violet-400"><MapIcon className="h-3 w-3" /> New Maps</div><span className="font-black">{data.newMaps}</span></div>
                            <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-rose-400"><Layers className="h-3 w-3" /> Sub-maps</div><span className="font-black">{data.newSubMaps}</span></div>
                            <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-emerald-400"><Zap className="h-3 w-3" /> Active Users</div><span className="font-black">{data.activeUsers}</span></div>
                            <div className="flex items-center justify-between pt-1 border-t border-white/5"><div className="flex items-center gap-2 text-amber-400 font-bold"><ActivityIcon className="h-3 w-3" /> Total Actions</div><span className="font-black">{data.totalActions || 0}</span></div>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    );
                  });
                })()}
              </div>
            </TooltipProvider>
          </motion.div>

          {/* Map Analytics Section */}
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <div className="p-4 bg-white/5 rounded-[1.5rem] border border-white/10 shadow-2xl backdrop-blur-xl">
                  <BarChart3 className="h-6 w-6 text-violet-400" />
                </div>
                <div>
                  <h2 className="text-2xl font-black text-white tracking-tight">Map analytics</h2>
                  <p className="text-[10px] text-zinc-500 font-black uppercase tracking-[0.2em] mt-1">How users create and organize their maps</p>
                </div>
              </div>
              {safeMapAnalytics && (
                <div className="flex items-center gap-6 px-6 py-3 bg-white/5 rounded-2xl border border-white/10 backdrop-blur-2xl">
                  <div className="text-center">
                    <p className="text-xl font-black text-white">{(safeMapAnalytics.totalAnalyzed || 0).toLocaleString()}</p>
                    <p className="text-[8px] text-violet-400/70 font-black uppercase tracking-wider">Analyzed</p>
                  </div>
                  <div className="w-px h-8 bg-white/10" />
                  <div className="text-center">
                    <p className="text-xl font-black text-blue-400">{safeMapAnalytics.topPersona || 'N/A'}</p>
                    <p className="text-[8px] text-blue-400/70 font-black uppercase tracking-wider">Top Persona</p>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Maps by Mode */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center gap-2.5 mb-6">
                  <div className="p-2 bg-white/5 rounded-xl border border-white/10">
                    <MapIcon className="h-4 w-4 text-violet-400" />
                  </div>
                  <div className="flex flex-col">
                    <p className="text-base font-black text-white tracking-tight">Map Styles</p>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Single vs Multiple topics</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {([
                    { key: 'single', label: 'Single', value: safeMapAnalytics.modeCounts.single, color: 'violet', icon: FileText },
                    { key: 'compare', label: 'Compare', value: safeMapAnalytics.modeCounts.compare, color: 'indigo', icon: Copy },
                    { key: 'multi', label: 'Multi', value: safeMapAnalytics.modeCounts.multi, color: 'blue', icon: Layers },
                  ] as const).map(({ key, label, value, color, icon: Icon }) => {
                    const percentage = Math.round((value / (safeMapAnalytics.totalAnalyzed || 1)) * 100);
                    return (
                      <div key={key} className="clay-inset rounded-xl p-3.5 group-hover:bg-transparent transition-all">
                        <div className="flex items-center gap-2 mb-3">
                          <Icon className={`h-4 w-4 text-${color}-400`} />
                          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</span>
                        </div>
                        <div className="flex items-end justify-between">
                          <p className="text-2xl font-semibold tabular-nums text-foreground">{(value || 0).toLocaleString()}</p>
                          <span className={`text-[10px] font-black text-${color}-400`}>{percentage}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>

              {/* Maps by Depth */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center gap-2.5 mb-6">
                  <div className="p-2 bg-white/5 rounded-xl border border-white/10">
                    <Zap className="h-4 w-4 text-rose-400" />
                  </div>
                  <div className="flex flex-col">
                    <p className="text-base font-black text-white tracking-tight">Map Complexity</p>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Quick vs Detailed notes</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  {([
                    { key: 'low', label: 'Quick', value: (safeMapAnalytics.depthCounts.low || 0) + (safeMapAnalytics.depthCounts.unspecified || 0), color: 'rose', icon: Zap },
                    { key: 'medium', label: 'Balanced', value: safeMapAnalytics.depthCounts.medium || 0, color: 'orange', icon: Layers },
                    { key: 'deep', label: 'Detailed', value: safeMapAnalytics.depthCounts.deep || 0, color: 'amber', icon: Layers },
                  ] as const).map(({ key, label, value, color, icon: Icon }) => {
                    const percentage = Math.round((value / (safeMapAnalytics.totalAnalyzed || 1)) * 100);
                    return (
                      <div key={key} className="clay-inset rounded-xl p-3.5 group-hover:bg-transparent transition-all">
                        <div className="flex items-center gap-2 mb-3">
                          <Icon className={`h-4 w-4 text-${color}-400`} />
                          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</span>
                        </div>
                        <div className="flex items-end justify-between">
                          <p className="text-2xl font-semibold tabular-nums text-foreground">{value.toLocaleString()}</p>
                          <span className={`text-[10px] font-black text-${color}-400`}>{percentage}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </div>

            {/* Source Types */}
            <motion.div 
              whileHover={{ y: -2 }}
              className="relative overflow-hidden rounded-2xl bg-card border border-border p-4 shadow-sm group"
            >
              <div className="absolute top-0 left-0 w-32 h-32 bg-blue-500/5 rounded-full blur-[60px] pointer-events-none" />
              <div className="relative">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-1.5 bg-white/5 rounded-lg border border-white/10">
                    <Globe className="h-3 w-3 text-blue-400" />
                  </div>
                  <div>
                    <p className="text-sm font-black text-white tracking-tight">Information Sources</p>
                    <p className="text-[8px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Where content comes from</p>
                  </div>
                </div>
                {safeMapAnalytics ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                    {([
                      { type: 'text', icon: FileText, color: 'violet' as const, label: 'Text' },
                      { type: 'pdf', icon: FileText, color: 'indigo' as const, label: 'PDF' },
                      { type: 'website', icon: Globe, color: 'blue' as const, label: 'Web' },
                      { type: 'image', icon: ImageIcon, color: 'emerald' as const, label: 'Image' },
                      { type: 'youtube', icon: Video, color: 'amber' as const, label: 'YT' },
                      { type: 'multi', icon: Layers, color: 'rose' as const, label: 'Multi' }
                    ] as const).map(({ type, icon: Icon, color, label }) => {
                      const count = safeMapAnalytics.sourceCounts?.[type] || 0;
                      const percentage = Math.round((count / (safeMapAnalytics.totalAnalyzed || 1)) * 100);
                      return (
                        <div 
                          key={type} 
                          className="rounded-2xl bg-card border border-border p-4 group-hover:bg-white/10 transition-all"
                        >
                          <div className="flex items-center gap-2 mb-3">
                            <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                            <span className={`text-[8px] font-black uppercase tracking-wider text-${color}-400/60`}>{label}</span>
                          </div>
                          <p className="text-xl font-semibold tabular-nums text-foreground">{(count || 0).toLocaleString()}</p>
                          <div className="mt-2 h-1 w-full bg-white/5 rounded-full overflow-hidden">
                            <motion.div 
                              initial={{ width: 0 }}
                              animate={{ width: `${percentage}%` }}
                              transition={{ duration: 1, delay: 0.5 }}
                              className={`h-full bg-${color}-400`} 
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-32">
                    <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
                  </div>
                )}
              </div>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Sub-Maps Stats */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center gap-2.5 mb-6">
                  <div className="p-2 bg-white/5 rounded-xl border border-white/10">
                    <Layers className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div>
                    <p className="text-base font-black text-white tracking-tight">Sub-Map Links</p>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Nested branching details</p>
                  </div>
                </div>
                {safeMapAnalytics ? (
                  <div className="grid grid-cols-3 gap-4">
                    {[
                      { label: 'Total Nested', value: safeMapAnalytics.subMapStats?.total ?? 0, color: 'violet', icon: Layers, desc: 'Count' },
                      { label: 'Parent Maps', value: safeMapAnalytics.subMapStats?.parents ?? 0, color: 'indigo', icon: MapIcon, desc: 'Roots' },
                      { label: 'Avg / Parent', value: safeMapAnalytics.subMapStats?.avgPerParent ?? 0, color: 'emerald', icon: TrendingUp, desc: 'Ratio' },
                    ].map(({ label, value, color, icon: Icon, desc }) => (
                      <div key={label} className="clay-inset rounded-xl p-3.5 transition-all">
                        <div className="flex items-center gap-2 mb-2">
                          <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                          <span className="text-xs font-medium text-muted-foreground">{label}</span>
                        </div>
                        <div className="flex items-end justify-between">
                          <p className="text-xl font-semibold tabular-nums text-foreground">{typeof value === 'number' ? value.toLocaleString() : value}</p>
                          <span className="text-[8px] text-zinc-600 uppercase font-black tracking-widest">{desc}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-20">
                    <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                  </div>
                )}
              </motion.div>

              {/* Public vs Private */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center gap-2.5 mb-6">
                  <div className="p-2 bg-white/5 rounded-xl border border-white/10">
                    <Globe className="h-4 w-4 text-amber-400" />
                  </div>
                  <div>
                    <p className="text-base font-black text-white tracking-tight">Public vs Private</p>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Sharing distribution</p>
                  </div>
                </div>
                {safeMapAnalytics ? (
                  <div className="grid grid-cols-3 gap-4">
                    {[
                      { label: 'Public', value: safeMapAnalytics.publicPrivate.public, color: 'emerald', icon: Unlock },
                      { label: 'Private', value: safeMapAnalytics.publicPrivate.private, color: 'amber', icon: Lock },
                      { label: 'Public Rate', value: safeMapAnalytics.publicPrivate.public + safeMapAnalytics.publicPrivate.private > 0 ? Math.round((safeMapAnalytics.publicPrivate.public / (safeMapAnalytics.publicPrivate.public + safeMapAnalytics.publicPrivate.private)) * 100) : 0, color: 'rose', icon: TrendingUp, isPercent: true },
                    ].map(({ label, value, color, icon: Icon, isPercent }) => (
                      <div key={label} className="clay-inset rounded-xl p-3.5 transition-all">
                        <div className="flex items-center gap-2 mb-2">
                          <Icon className={`h-3.5 w-3.5 text-${color}-400`} />
                          <span className="text-xs font-medium text-muted-foreground">{label}</span>
                        </div>
                        <p className="text-xl font-semibold tabular-nums text-foreground">{isPercent ? `${value}%` : (value || 0).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-20">
                    <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                  </div>
                )}
              </motion.div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Persona Distribution */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center gap-2.5 mb-6">
                  <div className="p-2 bg-white/5 rounded-xl border border-white/10">
                    <Brain className="h-4 w-4 text-violet-400" />
                  </div>
                  <div>
                    <p className="text-base font-black text-white tracking-tight">AI Styles</p>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Preferred AI personalities</p>
                  </div>
                </div>
                {safeMapAnalytics?.personaCounts ? (
                  <div className="grid grid-cols-2 gap-4">
                    {(() => {
                      const presetMeta: Record<string, { label: string; color: string; icon: typeof UserRound }> = {
                        Teacher: { label: 'Teacher', color: 'violet', icon: UserRound },
                        Concise: { label: 'Concise', color: 'indigo', icon: Zap },
                        Creative: { label: 'Creative', color: 'blue', icon: Palette },
                        Sage: { label: 'Cognitive Sage', color: 'emerald', icon: Brain },
                      };
                      const allKeys = Array.from(new Set([
                        ...Object.keys(presetMeta),
                        ...Object.keys(safeMapAnalytics.personaCounts || {}),
                      ]));
                      const entries = allKeys
                        .map((key) => ({
                          key,
                          label: presetMeta[key]?.label ?? key,
                          color: presetMeta[key]?.color ?? 'violet',
                          icon: presetMeta[key]?.icon ?? Brain,
                          count: safeMapAnalytics.personaCounts?.[key] || 0,
                        }))
                        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
                      const total = entries.reduce((sum, item) => sum + item.count, 0) || safeMapAnalytics.totalAnalyzed || 1;
                      return entries.map(({ key, label, color, icon: Icon, count }) => {
                        const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
                        return (
                          <div key={key} className="clay-inset rounded-xl p-3.5 transition-all">
                            <div className="flex items-center gap-2 mb-3">
                              <Icon className={`h-4 w-4 shrink-0 text-${color}-400`} />
                              <span className="truncate text-[10px] font-black uppercase tracking-wider text-zinc-500" title={label}>{label}</span>
                            </div>
                            <div className="flex items-end justify-between">
                              <p className="text-2xl font-semibold tabular-nums text-foreground">{(count || 0).toLocaleString()}</p>
                              <span className={`px-2 py-0.5 rounded-lg bg-white/5 text-[9px] font-black text-${color}-400`}>{percentage}%</span>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-24">
                    <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
                  </div>
                )}
              </motion.div>

              {/* Top Contributors */}
              <motion.div 
                whileHover={{ y: -3 }}
                className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 shadow-sm group"
              >
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-amber-500/10 rounded-xl border border-amber-500/20">
                      <Trophy className="h-4 w-4 text-amber-400" />
                    </div>
                    <div>
                      <p className="text-base font-black text-white tracking-tight">Hall of Fame</p>
                      <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.1em] mt-0.5">Top system contributors</p>
                    </div>
                  </div>
                  <div className="flex gap-1 p-1 bg-zinc-900/50 rounded-xl border border-white/5">
                    {([
                      { key: 'totalMapsCreated', label: 'Maps', icon: Flame },
                      { key: 'totalNodes', label: 'Nodes', icon: Layers },
                      { key: 'totalStudyTimeMinutes', label: 'Time', icon: Clock },
                      { key: 'currentStreak', label: 'Streak', icon: Zap },
                    ] as const).map((s) => (
                      <button
                        key={s.key}
                        onClick={() => setTopContributorsStatFilter(s.key)}
                        className={`px-3 py-1.5 text-[9px] font-black rounded-lg transition-all flex items-center gap-2 uppercase tracking-widest ${
                          topContributorsStatFilter === s.key
                            ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/20'
                            : 'text-zinc-500 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <s.icon className="h-3 w-3" />
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                
                <div className="space-y-3">
                  {(() => {
                    const filtered = [...(metrics?.topUsers || [])].sort((a: any, b: any) => {
                      let aVal = 0, bVal = 0;
                      if (topContributorsStatFilter === 'totalMapsCreated') { aVal = a.statistics?.totalMapsCreated || 0; bVal = b.statistics?.totalMapsCreated || 0; }
                      else if (topContributorsStatFilter === 'totalNodes') { aVal = a.statistics?.totalNodes || 0; bVal = b.statistics?.totalNodes || 0; }
                      else if (topContributorsStatFilter === 'totalStudyTimeMinutes') { aVal = a.statistics?.totalStudyTimeMinutes || 0; bVal = b.statistics?.totalStudyTimeMinutes || 0; }
                      else if (topContributorsStatFilter === 'currentStreak') { aVal = a.statistics?.currentStreak || 0; bVal = b.statistics?.currentStreak || 0; }
                      return bVal - aVal;
                    }).slice(0, 5);
                    
                    return filtered.map((u: any, idx: number) => {
                      let displayValue: string | number = 0;
                      if (topContributorsStatFilter === 'totalMapsCreated') displayValue = u.statistics?.totalMapsCreated || 0;
                      else if (topContributorsStatFilter === 'totalNodes') displayValue = (u.statistics?.totalNodes || 0).toLocaleString();
                      else if (topContributorsStatFilter === 'totalStudyTimeMinutes') {
                        const mins = u.statistics?.totalStudyTimeMinutes || 0;
                        displayValue = mins > 60 ? `${(mins / 60).toFixed(1)}h` : `${mins}m`;
                      }
                      else if (topContributorsStatFilter === 'currentStreak') displayValue = `${u.statistics?.currentStreak || 0}d`;
                      
                      return (
                        <button 
                          key={u.id} 
                          onClick={() => { setSelectedUser(u); setIsUserDetailOpen(true); }}
                          className="w-full flex items-center gap-4 p-3 rounded-2xl bg-white/5 hover:bg-violet-500/10 border border-transparent hover:border-violet-500/20 transition-all group/item"
                        >
                          <span className="text-xs font-black text-zinc-600 w-4">{idx + 1}</span>
                          <Avatar className="h-8 w-8 rounded-xl border border-white/10 group-hover/item:scale-110 transition-transform">
                            <AvatarImage src={u.photoURL} />
                            <AvatarFallback className="bg-zinc-800 text-[10px] font-black text-violet-400">
                              {u.displayName?.substring(0, 2).toUpperCase() || '??'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 text-left min-w-0">
                            <p className="text-xs font-black text-white truncate">{u.displayName || 'Anonymous'}</p>
                            <p className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest truncate">{u.email || '@system'}</p>
                          </div>
                          <div className="flex items-center gap-2 bg-zinc-950/40 px-3 py-1 rounded-full border border-white/5">
                            <span className="text-xs font-black text-white tracking-tighter">{displayValue}</span>
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>
              </motion.div>
            </div>
          </div>


          {/* Activity Section — New Users */}
          <div className="grid grid-cols-1 gap-6">
            <motion.div 
               whileHover={{ y: -3 }}
               className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm group"
            >
              <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-500/10 rounded-xl border border-indigo-500/20">
                    <UserPlus className="h-4 w-4 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white tracking-tight">New Users</h3>
                    <p className="text-[9px] text-zinc-500 font-black uppercase tracking-[0.2em] mt-0.5">Latest people to join</p>
                  </div>
                </div>
                <button onClick={() => setActiveTab('users')} className="px-4 py-2 rounded-2xl bg-card border border-border text-[10px] font-black text-white hover:bg-white/10 uppercase tracking-[0.2em] transition-all">
                  Directory
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
                {metrics?.latestUsers.slice(0, 6).map((u) => {
                  const maps = u.statistics?.totalMapsCreated || 0;
                  const nodes = u.statistics?.totalNodes || 0;
                  const images = u.statistics?.totalImagesGenerated || 0;
                  const streak = u.statistics?.currentStreak || 0;
                  const studyMins = u.statistics?.totalStudyTimeMinutes || 0;
                  const lastActive = u.statistics?.lastActiveDate;
                  const createdDate = toDate(u.createdAt);
                  const isNew = differenceInMinutes(new Date(), createdDate) < 1440;

                  return (
                    <button
                      key={u.id}
                      onClick={() => { setSelectedUser(u); setIsUserDetailOpen(true); }}
                      className="rounded-xl p-3.5 bg-white/[0.03] hover:bg-white/[0.07] border border-white/5 hover:border-indigo-500/30 transition-all text-left relative overflow-hidden group/u"
                    >
                      {/* Top Row: Avatar + Name + Join badge */}
                      <div className="flex items-center gap-3 mb-3">
                        <Avatar className="h-9 w-9 rounded-xl border border-white/10 shrink-0 group-hover/u:scale-105 transition-transform">
                          <AvatarImage src={u.photoURL} />
                          <AvatarFallback className="bg-zinc-800 text-[10px] font-black text-indigo-400">
                            {u.displayName?.substring(0, 2).toUpperCase() || '??'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-black text-white truncate">{u.displayName || 'User'}</p>
                            {isNew && <div className="h-1.5 w-1.5 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.5)] shrink-0" />}
                          </div>
                          <p className="text-[10px] text-zinc-500 font-medium truncate">{u.email || 'No email'}</p>
                        </div>
                        <span className="text-[8px] font-bold text-zinc-600 uppercase tracking-tight shrink-0 whitespace-nowrap">
                          {u.createdAt ? formatDistanceToNow(createdDate, { addSuffix: true }).replace('about ', '') : 'Recent'}
                        </span>
                      </div>

                      {/* Stats Grid */}
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { icon: MapIcon, value: maps, label: 'Maps', color: 'text-indigo-400' },
                          { icon: Layers, value: nodes.toLocaleString(), label: 'Nodes', color: 'text-violet-400' },
                          { icon: ImageIcon, value: images, label: 'Images', color: 'text-blue-400' },
                          { icon: Flame, value: streak > 0 ? `${streak}d` : '—', label: 'Streak', color: 'text-amber-400' },
                        ].map(({ icon: Icon, value, label, color }) => (
                          <div key={label} className="rounded-lg bg-white/[0.03] px-2 py-1.5 text-center">
                            <div className="flex items-center justify-center gap-1 mb-0.5">
                              <Icon className={`h-2.5 w-2.5 ${color}`} />
                              <span className="text-[10px] font-black text-white">{value}</span>
                            </div>
                            <span className="text-[7px] font-bold text-zinc-600 uppercase tracking-wider">{label}</span>
                          </div>
                        ))}
                      </div>

                      {/* Bottom Row: Study time + Last active */}
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-2.5 w-2.5 text-emerald-400/60" />
                          <span className="text-[9px] font-bold text-zinc-500">
                            {studyMins > 60 ? `${(studyMins / 60).toFixed(1)}h` : `${studyMins}m`} studied
                          </span>
                        </div>
                        {lastActive && (
                          <span className="text-[8px] font-bold text-zinc-600">
                            Active {formatDistanceToNow(toDate(lastActive), { addSuffix: true }).replace('about ', '')}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        </>
      )}
    </div>
  );
};

export const DashboardTab = React.memo(DashboardTabInner);
