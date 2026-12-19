import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const glyphs = {
    // Read the map hierarchy left-to-right: branch, group, individual node.
    subtopics: <><path d="M7 12h4m0 0V6h5m-5 6h5m-5 0v6h5" /><rect x="2.5" y="9.5" width="4.5" height="5" rx="1.1" /><rect x="16" y="4" width="5" height="4" rx="1" /><rect x="16" y="10" width="5" height="4" rx="1" /><rect x="16" y="16" width="5" height="4" rx="1" /></>,
    categories: <><path d="M3 8a2 2 0 0 1 2-2h4l2-2h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><path d="M7 11h10M7 15h10" opacity=".62" /><path d="M7 11h2m-2 4h2" strokeWidth="2.1" /></>,
    concepts: <><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="12" cy="10" r="2" fill="currentColor" stroke="none" /><path d="M9 15h6" opacity=".65" /></>,
    topics: <><rect x="3" y="5" width="7" height="14" rx="2" /><rect x="14" y="5" width="7" height="14" rx="2" /><path d="M5.5 9h2m9 0h2m-13 4h2m9 0h2" opacity=".64" /></>,
    criteria: <><path d="M3 6h5m8 0h5M3 12h5m8 0h5M3 18h5m8 0h5" /><path d="M12 5v14" opacity=".45" /></>,
    similarities: <><circle cx="9" cy="12" r="6" /><circle cx="15" cy="12" r="6" /><path d="M12 9.5v5" strokeWidth="2.2" opacity=".6" /></>,
} satisfies Record<string, ReactNode>;

type MetricIcon = keyof typeof glyphs;
const tones: Record<MetricIcon, string> = {
    subtopics: 'bg-violet-500/10 text-violet-300',
    categories: 'bg-sky-500/10 text-sky-300',
    concepts: 'bg-teal-500/10 text-teal-300',
    topics: 'bg-violet-500/10 text-violet-300',
    criteria: 'bg-sky-500/10 text-sky-300',
    similarities: 'bg-teal-500/10 text-teal-300',
};

type HeroMetric = { id: MetricIcon; label: string; count: number | null };

export function HeroMetrics({ title, metrics, className, children }: {
    title: string;
    metrics: readonly HeroMetric[];
    className?: string;
    children?: ReactNode;
}) {
    return (
        <section aria-label={title} className={cn('min-w-0 rounded-2xl border border-white/[0.09] bg-zinc-950/45 p-3 sm:p-4', className)}>
            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">{title}</p>
            <dl className="grid grid-cols-3 gap-1.5">
                {metrics.map(({ id, label, count }) => (
                    <div key={id} className="relative flex min-w-0 flex-col items-start gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.035] p-1.5 sm:p-2">
                        <dt className="order-last text-[10px] font-medium leading-tight tracking-tight text-zinc-400 [overflow-wrap:anywhere] sm:text-[11px]">{label}</dt>
                        <dd className="flex w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-base font-semibold leading-none text-zinc-50 tabular-nums sm:text-xl">
                            <span aria-hidden="true" className={cn('grid size-7 shrink-0 place-items-center rounded-lg', tones[id])}>
                                <svg data-metric-icon={id} viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" focusable="false">{glyphs[id]}</svg>
                            </span>
                            <span className="min-w-0 [overflow-wrap:anywhere]">{count === null ? <><span aria-hidden>—</span><span className="sr-only">Not loaded yet</span></> : count.toLocaleString()}</span>
                        </dd>
                    </div>
                ))}
            </dl>
            {children}
        </section>
    );
}
