'use client';

import { useEffect, useState } from 'react';
import { getFirstMapFeedbackTotals } from '@/app/actions/first-map-feedback';
import { FIRST_MAP_QUESTIONS, RETURNING_MAP_QUESTIONS, type FirstMapContext, type FirstMapAnswer, type FirstMapFeedbackTotal } from '@/lib/first-map-feedback';

export function FirstMapFeedbackTotals() {
  const [totals, setTotals] = useState<FirstMapFeedbackTotal[] | null>();
  useEffect(() => {
    let active = true;
    void getFirstMapFeedbackTotals().then(value => { if (active) setTotals(value); })
      .catch(() => { if (active) setTotals(null); });
    return () => { active = false; };
  }, []);

  return (
    <section className="mb-5 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold">Quick feedback</h2>
      {totals === undefined ? <p className="mt-2 text-sm text-muted-foreground">Loading responses…</p>
        : totals === null ? <p className="mt-2 text-sm text-muted-foreground">Quick feedback totals are unavailable.</p>
          : totals.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No responses yet.</p>
            : [true, false].map(first => <div className="mt-4" key={String(first)}>
              <h3 className="mb-2 text-sm font-semibold">{first ? 'First map' : 'Returning learners'}</h3>
              <div className="grid gap-3 md:grid-cols-3">
              {(Object.entries(first ? FIRST_MAP_QUESTIONS : RETURNING_MAP_QUESTIONS) as [FirstMapContext, (typeof FIRST_MAP_QUESTIONS)[FirstMapContext]][]).map(([context, item]) => (
                <div key={context} className="rounded-xl border border-border bg-background/50 p-3">
                  <h4 className="text-sm font-medium">{item.question}</h4>
                  <dl className="mt-2 space-y-1 text-sm">
                    {(Object.entries(item.choices) as [FirstMapAnswer, string][]).map(([answer, label]) => (
                      <div key={answer} className="flex items-baseline justify-between gap-2 text-muted-foreground">
                        <dt>{label}</dt><dd className="tabular-nums text-foreground">{totals.find(row => row.first_map === first && row.context === context && row.answer === answer)?.total ?? 0}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              </div>
            </div>)}
    </section>
  );
}
