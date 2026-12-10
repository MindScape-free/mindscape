'use client';

import { useEffect, useState } from 'react';
import { Icons } from '../icons';
import { mapGenerationStages, type MapGenerationStage } from '@/lib/map-generation-progress';

export function NeuralLoader({ stage = 'opening' }: { stage?: MapGenerationStage }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, []);
  const [title, detail] = mapGenerationStages[stage];
  const elapsed = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-[#09090f] p-5 sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,.14),transparent_65%)]" />
      <section aria-label="MindScape Neural Engine" className="relative w-full max-w-md rounded-3xl border border-violet-400/15 bg-[#11111b]/90 px-6 py-8 text-center shadow-2xl shadow-black/50 sm:px-10 sm:py-10">
        <div aria-hidden="true" className="relative mx-auto grid size-24 place-items-center">
          <div className="absolute inset-0 rounded-full border border-violet-400/15 border-t-violet-400 motion-safe:animate-[spin_2.4s_linear_infinite]" />
          <div className="absolute inset-2 rounded-full border border-violet-300/10" />
          <div className="grid size-14 place-items-center rounded-2xl border border-violet-400/20 bg-violet-500/10 shadow-[0_0_30px_rgba(139,92,246,.18)]">
            <Icons.logo className="size-8" />
          </div>
        </div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[.15em] text-violet-300">MindScape Neural Engine</p>
        <div role="status" aria-live="polite" aria-atomic="true" className="mt-3 min-h-24">
          <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">{detail}</p>
        </div>
        <div aria-hidden="true" className="mx-auto mt-2 flex max-w-48 items-center gap-3 text-xs tabular-nums text-zinc-400">
          <div className="h-px flex-1 bg-violet-400/20" />
          <span>{elapsed} elapsed</span>
          <div className="h-px flex-1 bg-violet-400/20" />
        </div>
      </section>
    </div>
  );
}
