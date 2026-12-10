import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';

export type NodeRegeneration = { nodeId: string; name: string };

export function NodeRegenerationCards({ name, count = 2, compact = false }: {
  name: string; count?: number; compact?: boolean;
}) {
  return (
    <div className={cn("min-w-0 rounded-2xl border border-primary/20 bg-primary/[0.04] p-3", !compact && "mt-2 sm:p-4")} aria-label={name}>
      <p role="status" className="flex items-center gap-2 text-xs font-medium text-violet-200">
        <RefreshCw aria-hidden="true" className="size-3.5 shrink-0 motion-safe:animate-spin" />
        <span className="min-w-0 break-words">Regenerating {name}…</span>
      </p>
      <div aria-hidden="true" className={cn("mt-3 grid gap-2", !compact && "sm:grid-cols-2")}>
        {Array.from({ length: Math.min(4, Math.max(1, count)) }, (_, index) => (
          <div key={index} className="min-h-[4rem] rounded-xl border border-white/[0.06] bg-background/40 p-3">
            <div className="space-y-2 motion-safe:animate-pulse">
              <div className="h-2.5 w-3/5 rounded-full bg-primary/20" />
              <div className="h-2 w-full rounded-full bg-white/10" />
              <div className="h-2 w-4/5 rounded-full bg-white/[0.07]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NodeRegenerationLines() {
  return (
    <span aria-hidden="true" className="grid w-full max-w-28 gap-2 motion-safe:animate-pulse">
      <span className="block h-2 w-5/6 rounded-full bg-primary/25" />
      <span className="block h-2 w-3/5 rounded-full bg-white/10" />
    </span>
  );
}
