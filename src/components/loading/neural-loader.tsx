'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Clock, Loader2 } from 'lucide-react';
import {
  mapGenerationStages,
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
  docked = false,
  topic,
  isOpeningSavedMap = false,
  onStop,
}: {
  stage?: MapGenerationStage;
  completedStages?: MapGenerationStage[];
  events?: MapGenerationLogEvent[];
  partial?: MapGenerationPartial | null;
  docked?: boolean;
  topic?: string;
  isOpeningSavedMap?: boolean;
  onStop?: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [detailsChoice, setDetailsChoice] = useState<{ docked: boolean; expanded: boolean }>();
  const expanded = detailsChoice?.docked === docked ? detailsChoice.expanded : !docked;
  const reduceMotion = useReducedMotion();

  const detailsId = useId();
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsed = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

  const steps = useMemo(() => {
    if (isOpeningSavedMap) return ['opening' as const];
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
  }, [stage, completedStages, isOpeningSavedMap]);

  const isSwitchingProvider = useMemo(() => {
    if (events.length === 0) return false;
    const lastFailureIdx = events.findLastIndex(e => e.kind === 'provider_failed');
    if (lastFailureIdx === -1) return false;
    const lastSuccessIdx = events.findLastIndex(e => e.kind === 'provider_success');
    return lastFailureIdx > lastSuccessIdx;
  }, [events]);

  const logOrigin = events[0]?.timestamp ?? 0;

  const isLongRunning = Boolean(onStop && seconds >= 60);
  const branchCount = partial?.branches.length ?? 0;
  const conceptCount = partial?.totalConcepts ?? 0;
  return (
    <motion.div
      layout={reduceMotion ? false : 'position'}
      layoutDependency={docked}
      transition={{ layout: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } }}
      role="region"
      aria-label="Live generation progress"
      data-live-canvas-progress={docked ? 'docked' : 'inline'}
      data-live-canvas-dock={docked ? '' : undefined}
      className={docked
        ? 'fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 mx-auto flex w-[min(94vw,42rem)] flex-col-reverse gap-2'
        : 'relative mx-auto w-full max-w-[54rem] rounded-2xl border border-violet-400/25 bg-[#11111b]/95'}
    >
      <div className={docked
        ? 'flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-violet-400/25 bg-[#11111b]/95 px-4 py-2.5 shadow-2xl shadow-black/60 backdrop-blur-md'
        : 'flex flex-wrap items-center justify-between gap-2.5 px-4 py-4 sm:px-7'}
      >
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
            {partial && branchCount > 0 && (
              <div className="mt-0.5 text-[11px] tabular-nums text-zinc-400">
                {branchCount} {branchCount === 1 ? 'branch' : 'branches'} · {conceptCount} {conceptCount === 1 ? 'concept' : 'concepts'}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            aria-label={`Elapsed time ${elapsed}`}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium tabular-nums transition-colors ${
              isLongRunning
                ? 'border-amber-400/25 bg-amber-500/10 text-amber-200'
                : 'border-white/10 bg-white/[0.04] text-zinc-200'
            }`}
          >
            <Clock
              className={`size-3.5 shrink-0 ${isLongRunning ? 'text-amber-300' : 'text-violet-300/80'}`}
              aria-hidden="true"
            />
            {elapsed}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setDetailsChoice({ docked, expanded: !expanded })}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            Steps &amp; Log
            {expanded ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronUp className="size-3.5" aria-hidden="true" />}
          </button>
          {isLongRunning && (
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
      <div id={detailsId} hidden={!expanded} className={docked
        ? 'max-h-[55dvh] overflow-y-auto rounded-2xl border border-violet-400/20 bg-[#11111b]/95 px-4 py-3.5 shadow-2xl shadow-black/60 backdrop-blur-md'
        : 'mx-4 border-t border-white/10 pb-5 pt-4 sm:mx-7'}
      >
        <div className="grid gap-4 sm:grid-cols-[2fr_3fr]">
          <div>
            <p className="mb-2 text-sm font-semibold text-white">Steps</p>
            <ol aria-label="Generation workflow steps" className="space-y-2 text-xs sm:text-sm">
              {steps.map(step => {
                const done = completedStages.includes(step) && step !== stage;
                const active = step === stage;
                const Icon = done ? CheckCircle2 : active ? Loader2 : Circle;
                return (
                  <li key={step} aria-current={active ? 'step' : undefined} className="flex items-center gap-2.5">
                    <Icon aria-hidden="true" className={`size-4 shrink-0 ${done ? 'text-emerald-400' : active ? 'text-violet-400 motion-safe:animate-spin' : 'text-zinc-600'}`} />
                    <span className={active ? 'font-medium text-white' : 'text-zinc-400'}>
                      {STEP_LABELS[step]}
                      {done && <span className="sr-only"> (complete)</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="min-w-0 border-t border-white/10 pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
            <p className="mb-2 text-sm font-semibold text-white">Log</p>
            {events.length === 0 ? (
              <p className="break-words text-xs leading-relaxed text-zinc-400 sm:text-sm">
                {stage === 'preparing' && topic ? `Preparing the request for ${topic}.` : mapGenerationStages[stage][1]}
              </p>
            ) : (
              <ol aria-label="Generation event log" className="max-h-36 space-y-1.5 overflow-y-auto text-xs leading-relaxed">
                {events.map(evt => (
                  <li key={evt.id} className="flex items-baseline justify-between gap-2">
                    <span className={evt.kind === 'provider_failed' ? 'break-words text-amber-300' : evt.kind === 'provider_success' ? 'break-words text-emerald-300' : 'break-words text-zinc-300'}>
                      {evt.message}
                      {evt.durationMs != null ? ` · ${(evt.durationMs / 1000).toFixed(1)}s` : ''}
                    </span>
                    <span className="shrink-0 tabular-nums text-zinc-400">{formatOffset(evt.timestamp, logOrigin)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
