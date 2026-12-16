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

function eventCount(count: number) {
  return count + (count === 1 ? ' event' : ' events');
}

function LogsTabInner({ activityLogs, isLogsLoading, loadActivityLogs, logFilter, setLogFilter }: LogsTabProps) {
  const category = FILTER_CATEGORIES.find(item => item.value === logFilter);
  const filtered = logFilter === 'all' ? activityLogs : activityLogs.filter(log => category?.types.includes(log.type));
  const initialLoading = isLogsLoading && activityLogs.length === 0;

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-3 py-2.5 sm:flex sm:flex-wrap sm:px-4">
        <label className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 sm:flex-none">
          <span className="text-xs font-medium text-muted-foreground">Event category</span>
          <select value={logFilter} onChange={event => {
            const selected = FILTER_CATEGORIES.find(item => item.value === event.target.value);
            if (selected) setLogFilter(selected.value);
          }} className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-44 sm:flex-none">
            {FILTER_CATEGORIES.map(item => <option key={item.value} value={item.value}>{item.label === 'All' ? 'All events' : item.label}</option>)}
          </select>
        </label>
        <span role="status" className="text-xs tabular-nums text-muted-foreground">
          {initialLoading ? 'Loading activity…' : eventCount(filtered.length)}
        </span>
        <Button type="button" size="sm" variant="outline" className="ml-auto gap-2" onClick={loadActivityLogs} disabled={isLogsLoading}>
          <RefreshCw className={isLogsLoading ? 'size-4 motion-safe:animate-spin' : 'size-4'} aria-hidden="true" />
          {isLogsLoading ? 'Refreshing…' : 'Refresh activity'}
        </Button>
      </div>

      <div aria-busy={isLogsLoading} className="space-y-5">
        {initialLoading ? <ActivityLogSkeleton count={8} /> :
          filtered.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-xl border border-border bg-card p-8 text-center sm:py-12">
              <Activity className="size-6 text-accent" aria-hidden="true" />
              <p className="font-semibold text-foreground">{logFilter === 'all' ? 'No activity yet' : 'No matching activity'}</p>
              <p className="text-sm text-muted-foreground">{logFilter === 'all' ? 'Recent events will appear here.' : 'Choose another category to see more events.'}</p>
            </div>
          ) : groupLogsByDate(filtered).map(group => (
            <section key={group.title} aria-label={group.title}>
              <header className="mb-2 flex items-center justify-between gap-2 px-1">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Calendar className="size-4 text-accent" aria-hidden="true" />{group.title}
                </h3>
                <span className="text-xs tabular-nums text-muted-foreground">{eventCount(group.data.length)}</span>
              </header>
              <ul className="space-y-2" role="list">
                {group.data.map((log, index) => (
                  <li key={log.id ?? log.timestamp + ':' + index}>
                    <ActivityLogCard log={log} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </div>
  );
}

export const LogsTab = memo(LogsTabInner);
