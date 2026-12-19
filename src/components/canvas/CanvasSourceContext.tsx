import { FileText, GitBranch, Globe } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CanvasSourcePreview } from '@/lib/canvas-source-preview';

export function CanvasSourceContext({ source, useSearch }: { source: CanvasSourcePreview; useSearch: boolean }) {
  return (
    <section aria-label="Source for this map" className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 sm:p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">Source for this map</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-zinc-100">
        <span className="inline-flex items-center gap-2"><FileText className="size-4 text-violet-300" aria-hidden />{source.label}</span>
        {useSearch && <span className="inline-flex items-center gap-2 text-zinc-300"><Globe className="size-4 text-violet-300" aria-hidden />Web search enabled</span>}
      </div>
      {source.detail && <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-zinc-400">{source.detail}</p>}
    </section>
  );
}

export function CanvasBranchPlaceholder({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden={visible ? undefined : true}
      className={cn(
        "pointer-events-none rounded-3xl border border-dashed border-violet-300/20 bg-[#11111b] px-5 py-5 motion-safe:transition-[opacity,transform] motion-safe:duration-200 motion-safe:ease-out sm:px-7",
        visible ? "relative opacity-100" : "absolute inset-x-0 top-0 z-10 -translate-y-1 opacity-0 motion-reduce:translate-y-0",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-violet-300/20 bg-violet-500/10 text-violet-300">
          <GitBranch className="size-5" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-zinc-100">Map outline</p>
          <p className="mt-0.5 text-xs leading-normal text-zinc-400">Branches and concepts will appear here as they’re generated.</p>
        </div>
      </div>
      <div aria-hidden className="ml-5 mt-4 grid gap-2 border-l border-violet-300/15 pl-5 sm:grid-cols-2">
        <span className="h-10 rounded-lg border border-white/5 bg-white/[0.03]" />
        <span className="hidden h-10 rounded-lg border border-white/5 bg-white/[0.03] sm:block" />
      </div>
    </div>
  );
}
