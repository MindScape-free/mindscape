'use client';

import { memo } from 'react';
import { Activity, Calendar, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActivityLogCard, ActivityLogSkeleton } from './ActivityLogCard';
import { FILTER_CATEGORIES, groupLogsByDate, type AdminActivityLogEntry, type ActivityCategory } from '@/lib/admin-utils';

type LogFilter = ActivityCategory | 'all';

interface LogsTabProps {
  activityLogs: AdminActivityLogEntry[];
  isLogsLoading: boolean;
  loadActivityLogs: () => void;
  logFilter: LogFilter;
  setLogFilter: (filter: LogFilter) => void;
}

function LogsTabInner({ activityLogs, isLogsLoading, loadActivityLogs, logFilter, setLogFilter }: LogsTabProps) {
  const category = FILTER_CATEGORIES.find(item => item.value === logFilter);
  const filtered = logFilter === 'all' ? activityLogs : activityLogs.filter(log => category?.types.includes(log.type));

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border bg-card p-4">
        <label className="min-w-0 flex-1 sm:flex-none">
          <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Event category</span>
          <select value={logFilter} onChange={event => {
            const selected = FILTER_CATEGORIES.find(item => item.value === event.target.value);
            if (selected) setLogFilter(selected.value);
          }} className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-48">
            {FILTER_CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label === 'All' ? 'All events' : item.label}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" onClick={loadActivityLogs} disabled={isLogsLoading}>
          <RefreshCw className={isLogsLoading ? 'size-4 motion-safe:animate-spin' : 'size-4'} aria-hidden="true" />
          {isLogsLoading ? 'Refreshing…' : 'Refresh activity'}
        </Button>
      </div>
      <div aria-busy={isLogsLoading} className="overflow-hidden rounded-2xl border border-border bg-card">
        {isLogsLoading && activityLogs.length === 0 ? <ActivityLogSkeleton count={8} /> :
          filtered.length === 0 ? (
            <div className="grid justify-items-center gap-2 p-8 text-center sm:py-12">
              <Activity className="size-6 text-accent" aria-hidden="true" />
              <p className="font-semibold text-foreground">{logFilter === 'all' ? 'No activity yet' : 'No matching activity'}</p>
              <p className="text-sm text-muted-foreground">{logFilter === 'all' ? 'Recent events will appear here.' : 'Choose another category to see more events.'}</p>
            </div>
          ) : groupLogsByDate(filtered).map((group, groupIndex) => (
            <section key={group.title} aria-label={group.title}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border bg-muted/55 px-4 py-2.5 sm:px-5">
                <h3 className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                  <Calendar className="size-4 text-accent" aria-hidden="true" />{group.title}
                </h3>
                <span className="text-xs tabular-nums text-muted-foreground">{group.data.length} {group.data.length === 1 ? 'event' : 'events'}</span>
              </div>
              <div className="divide-y divide-border">
                {group.data.map((log, index) => (
                  <ActivityLogCard key={log.id} log={log} isFirst={index === 0 && groupIndex === 0} isLast={index === group.data.length - 1} />
                ))}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}

export const LogsTab = memo(LogsTabInner);
