'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Loader2 } from 'lucide-react';
import {
  type MapGenerationLogEvent,
  type MapGenerationPartial,
  type MapGenerationStage,
} from '@/lib/map-generation-progress';

const BASE_STEPS: MapGenerationStage[] = ['preparing', 'cache', 'drafting', 'formatting'];
const OPTIONAL_SOURCE_STEPS: MapGenerationStage[] = ['search', 'link', 'transcript', 'document'];

const STEP_LABELS: Record<MapGenerationStage, string> = {
  opening: 'Open workspace',
  preparing: 'Prepare request',
  cache: 'Check cache',
  search: 'Search web sources',
  link: 'Read source link',
  transcript: 'Read video transcript',
  document: 'Extract document ideas',
  drafting: 'Generate mind map',
  formatting: 'Organize branches',
  saving: 'Save to Library',
};

function formatOffset(ts: number, startMs: number) {
  const sec = Math.max(0, (ts - startMs) / 1000);
  return `+${sec.toFixed(1)}s`;
}

export function NeuralLoader({
  stage = 'opening',
  completedStages = [],
  events = [],
  partial = null,
  onStop,
}: {
  stage?: MapGenerationStage;
  completedStages?: MapGenerationStage[];
  events?: MapGenerationLogEvent[];
  partial?: MapGenerationPartial | null;
  onStop?: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [dockExpanded, setDockExpanded] = useState(false);

  const detailsId = useId();
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsed = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

  const steps = useMemo(() => {
    const activeOptional = OPTIONAL_SOURCE_STEPS.filter(
      s => s === stage || completedStages.includes(s)
    );
    return [
      'preparing' as const,
      'cache' as const,
      ...activeOptional,
      'drafting' as const,
      'formatting' as const,
      ...(stage === 'saving' || completedStages.includes('saving') ? (['saving'] as const) : []),
    ].filter((s, idx, arr) => arr.indexOf(s) === idx && (BASE_STEPS.includes(s) || activeOptional.includes(s) || s === 'saving'));
  }, [stage, completedStages]);

  const isSwitchingProvider = useMemo(() => {
    if (events.length === 0) return false;
    const lastFailureIdx = events.findLastIndex(e => e.kind === 'provider_failed');
    if (lastFailureIdx === -1) return false;
    const lastSuccessIdx = events.findLastIndex(e => e.kind === 'provider_success');
    return lastFailureIdx > lastSuccessIdx;
  }, [events]);

  const logOrigin = events[0]?.timestamp ?? 0;

  const branchCount = partial?.branches.length ?? 0;
  const conceptCount = partial?.totalConcepts ?? 0;
  return (
    <div
      role="region"
      data-live-canvas-dock
      aria-label="Live generation progress"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 w-[min(94vw,42rem)] -translate-x-1/2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      {dockExpanded && (
        <div id={detailsId} className="mb-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-violet-400/20 bg-[#11111b]/95 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-md">
          <ol aria-label="Generation workflow steps" className="grid gap-1.5 text-xs sm:grid-cols-2">
            {steps.map(step => {
              const done = completedStages.includes(step) && step !== stage;
              const active = step === stage;
              return (
                <li key={step} className="flex items-center gap-2">
                  {done ? (
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : active ? (
                    <Loader2 className="size-3.5 shrink-0 text-violet-400 motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <Circle className="size-3.5 shrink-0 text-zinc-600" aria-hidden="true" />
                  )}
                  <span className={done ? 'text-zinc-400' : active ? 'font-medium text-white' : 'text-zinc-500'}>
                    {STEP_LABELS[step]}
                  </span>
                </li>
              );
            })}
          </ol>
          {events.length > 0 && (
            <div className="mt-3 max-h-36 space-y-1 overflow-y-auto border-t border-white/10 pt-2.5 font-mono text-[11px] leading-snug">
              {events.map(evt => (
                <div key={evt.id} className="flex items-baseline justify-between gap-2">
                  <span
                    className={
                      evt.kind === 'provider_failed'
                        ? 'text-amber-300'
                        : evt.kind === 'provider_success'
                          ? 'text-emerald-300'
                          : 'text-zinc-300'
                    }
                  >
                    {evt.message}
                    {evt.durationMs != null ? ` · ${(evt.durationMs / 1000).toFixed(1)}s` : ''}
                  </span>
                  <span className="shrink-0 text-zinc-500">{formatOffset(evt.timestamp, logOrigin)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-violet-400/25 bg-[#11111b]/95 px-4 py-2.5 shadow-2xl shadow-black/60 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <Loader2 className="size-4 shrink-0 text-violet-400 motion-safe:animate-spin" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span role="status" aria-live="polite" className="truncate text-xs font-semibold text-white sm:text-sm">
                {STEP_LABELS[stage]}
                {isSwitchingProvider && <span className="sr-only">. Switching to backup provider.</span>}
              </span>
              {isSwitchingProvider && (
                <span aria-hidden="true" className="rounded-full border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                  Switching to backup provider…
                </span>
              )}
            </div>
            <div className="text-[11px] tabular-nums text-zinc-400">
              {partial && branchCount > 0 && (
                <>{branchCount} {branchCount === 1 ? 'branch' : 'branches'} · {conceptCount} {conceptCount === 1 ? 'concept' : 'concepts'} · </>
              )}
              {elapsed}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-expanded={dockExpanded}
            aria-controls={dockExpanded ? detailsId : undefined}
            onClick={() => setDockExpanded(v => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            Steps &amp; Log
            {dockExpanded ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronUp className="size-3.5" aria-hidden="true" />}
          </button>
          {onStop && seconds >= 60 && (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center justify-center rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              Stop generation
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
