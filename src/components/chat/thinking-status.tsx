'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

export function ThinkingStatus({
  label = 'Thinking…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => {
      setSeconds(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center gap-2.5 py-1',
        className
      )}
    >
      <span className="relative flex size-2.5 shrink-0 items-center justify-center" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-violet-400/50 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-violet-400" />
      </span>
      <span
        role="status"
        aria-live="polite"
        className="text-xs font-medium tracking-wide text-zinc-200"
      >
        {label}
      </span>
      <span
        aria-label={`Elapsed time ${elapsed}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-300"
      >
        <Clock className="size-3 shrink-0 text-violet-300/80" aria-hidden="true" />
        {elapsed}
      </span>
    </div>
  );
}
