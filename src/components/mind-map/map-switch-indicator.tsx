import { Check, Loader2, AlertCircle } from 'lucide-react';
import type { useCanvasMapSwitch } from '@/hooks/use-canvas-map-switch';

export function MapSwitchIndicator({ notice }: { notice: ReturnType<typeof useCanvasMapSwitch>['notice'] }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true"
      className="pointer-events-none fixed inset-x-3 bottom-5 z-[90] flex justify-center pb-[env(safe-area-inset-bottom)] sm:bottom-7">
      {notice && (
        <div key={notice.ticket + ':' + notice.phase}
          className="flex max-w-full items-center gap-3 rounded-xl border border-primary/25 bg-card px-4 py-2.5 text-card-foreground shadow-xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200">
          {notice.phase === 'opening'
            ? <Loader2 className="size-4 shrink-0 text-primary motion-safe:animate-spin" aria-hidden />
            : notice.phase === 'failed'
              ? <AlertCircle className="size-4 shrink-0 text-amber-400" aria-hidden />
              : <Check className="size-4 shrink-0 text-emerald-400" aria-hidden />}
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">
              {notice.phase === 'opening' ? 'Opening ' + notice.kind.toLowerCase() + '…' : notice.phase === 'failed' ? 'Map switch timed out' : notice.kind}
              {notice.depth && notice.depth > 1 ? ' · Level ' + notice.depth : ''}
            </p>
            {notice.topic && <p className="max-w-[min(70vw,28rem)] truncate text-sm font-semibold">{notice.topic}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
