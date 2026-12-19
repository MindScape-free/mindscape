import { FileText, GitBranch, Globe } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CanvasSourcePreview } from '@/lib/canvas-source-preview';

export function CanvasSourceContext({ source, useSearch }: { source: CanvasSourcePreview; useSearch: boolean }) {
  return (
    <section aria-label="Source for this map" className="mt-3 min-w-0 border-t border-white/[0.08] pt-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-300">
        <span className="inline-flex items-center gap-2"><FileText className="size-4 text-violet-300" aria-hidden />{source.label}</span>
        {useSearch && <span className="inline-flex items-center gap-2 text-zinc-300"><Globe className="size-4 text-violet-300" aria-hidden />Web search enabled</span>}
      </div>
      {source.detail && <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-zinc-400">{source.detail}</p>}
    </section>
  );
}

export function CanvasBranchPlaceholder({ visible, opening = false }: { visible: boolean; opening?: boolean }) {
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
          <p className="text-sm font-semibold text-zinc-100">{opening ? 'Opening saved branches' : 'Map outline'}</p>
          <p className="mt-0.5 text-xs leading-normal text-zinc-400">{opening ? 'Your saved outline will appear here.' : 'Branches and concepts will appear here as they’re generated.'}</p>
        </div>
      </div>
      <div aria-hidden className="ml-5 mt-4 grid gap-2 border-l border-violet-300/15 pl-5 sm:grid-cols-2">
        <span className="h-10 rounded-lg border border-white/5 bg-white/[0.03]" />
        <span className="hidden h-10 rounded-lg border border-white/5 bg-white/[0.03] sm:block" />
      </div>
    </div>
  );
}
