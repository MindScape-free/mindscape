'use client';

import { memo, useState } from 'react';
import { Check, ChevronDown, Copy, UserRound } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ACTIVITY_CONFIG, type AdminActivityLogEntry } from '@/lib/admin-utils';

const eventTime = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
const exactEventTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'full', timeStyle: 'long',
});

function CopyIdentifier({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'failed'>('ready');
  const shortId = value.length > 12 ? value.slice(0, 4) + '…' + value.slice(-4) : value;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2">
      <button
        type="button"
        onClick={copy}
        aria-label={'Copy ' + label}
        title={label + ': ' + value}
        className="inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-border bg-background/50 px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="shrink-0">{label}</span>
        <span className="truncate font-mono">{shortId}</span>
        {status === 'copied' ? <Check className="size-3 shrink-0 text-accent" aria-hidden="true" /> : <Copy className="size-3 shrink-0" aria-hidden="true" />}
      </button>
      <span role="status" className={status === 'failed' ? 'text-xs text-muted-foreground' : 'sr-only'}>
        {status === 'copied' ? label + ' copied' : status === 'failed' ? 'Copy failed' : ''}
      </span>
    </span>
  );
}

export const ActivityLogCard = memo(function ActivityLogCard({ log }: {
  log: AdminActivityLogEntry & { source?: string };
}) {
  const config = ACTIVITY_CONFIG[log.type] || ACTIVITY_CONFIG.SYSTEM_WARNING;
  const Icon = config.icon;
  const timestamp = new Date(log.timestamp);
  const validTime = Number.isFinite(timestamp.getTime());
  const metadata = Object.entries(log.metadata ?? {}).slice(0, 6);

  return (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border border-border bg-card px-3 py-3 sm:gap-4 sm:px-4">
      <div aria-hidden="true" className={'grid size-9 place-items-center rounded-lg border ' + config.bgColor + ' ' + config.borderColor}>
        <Icon className={'size-4 ' + config.textColor} />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h4 className="text-sm font-semibold text-foreground">{config.label}</h4>
          {validTime ? (
            <time dateTime={log.timestamp} title={exactEventTime.format(timestamp)} className="text-xs tabular-nums text-muted-foreground">
              {eventTime.format(timestamp)}
            </time>
          ) : <span className="text-xs text-muted-foreground">Time unavailable</span>}
        </div>

        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">{log.details}</p>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {log.performedByEmail || !log.performedBy ? (
            <span className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
              <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
              {log.performedByEmail?.split('@')[0] || 'System'}
            </span>
          ) : <CopyIdentifier key={log.performedBy} label="User ID" value={log.performedBy} />}
          {log.source && <span className="min-w-0 [overflow-wrap:anywhere]">{log.source}</span>}
          {log.targetId && log.targetId !== log.performedBy && (
            <CopyIdentifier key={log.targetId} label="Target ID" value={log.targetId} />
          )}
        </div>

        {metadata.length > 0 && (
          <details className="group mt-2 border-t border-border pt-1">
            <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md pr-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-3.5 -rotate-90 transition-transform group-open:rotate-0 motion-reduce:transition-none" aria-hidden="true" />
              Event metadata
            </summary>
            <dl className="mb-1 grid gap-x-4 gap-y-2 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-2 xl:grid-cols-3">
              {metadata.map(([key, value]) => (
                <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
                  <dt className="font-medium text-muted-foreground">{key}</dt>
                  <dd className="mt-0.5 font-mono text-foreground">{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </article>
  );
});

export function ActivityLogSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card p-3 sm:gap-4 sm:px-4">
          <Skeleton className="size-9 rounded-lg" />
          <div className="min-w-0 space-y-2 py-1">
            <Skeleton className="h-3.5 w-1/3 rounded" />
            <Skeleton className="h-3 w-3/4 rounded" />
            <Skeleton className="h-3 w-1/4 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}
