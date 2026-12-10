'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MessageCircleQuestion, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { claimCanvasFeedback, optOutCanvasFeedback, submitCanvasFeedback } from '@/app/actions/first-map-feedback';
import { FIRST_MAP_QUESTIONS, RETURNING_MAP_QUESTIONS, type FirstMapAnswer, type FirstMapContext } from '@/lib/first-map-feedback';

export function FirstMapFeedback({ mapId, context, paused }: {
  mapId: string; context: FirstMapContext | null; paused?: boolean;
}) {
  const [claim, setClaim] = useState<Awaited<ReturnType<typeof claimCanvasFeedback>>>(null);
  const claimRequest = useRef<ReturnType<typeof claimCanvasFeedback> | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string>();
  const [frozenContext, setFrozenContext] = useState<FirstMapContext | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestInFlight = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const shouldClaim = context !== null && !paused;

  useEffect(() => {
    if (!shouldClaim) return;
    let active = true;
    claimRequest.current ??= claimCanvasFeedback(mapId);
    void claimRequest.current.then(value => { if (active) setClaim(value); }).catch(() => {});
    return () => { active = false; };
  }, [shouldClaim, mapId]);

  useEffect(() => {
    if (open && !paused) title.current?.focus();
  }, [open, paused]);

  if (!claim || !context || paused) return null;
  const { token, firstMap } = claim;
  const questionContext = frozenContext ?? context;
  const item = (firstMap ? FIRST_MAP_QUESTIONS : RETURNING_MAP_QUESTIONS)[questionContext];

  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function save(answer: FirstMapAnswer | 'opt-out') {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const result = await (answer === 'opt-out' ? optOutCanvasFeedback() : submitCanvasFeedback(token, questionContext, answer));
      if (!result.ok) {
        setFailed(true);
        return;
      }
      setDone(answer === 'opt-out' ? 'Quick feedback is turned off for your account.' : 'Thanks for your feedback.');
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
      requestInFlight.current = false;
    }
  }

  return (
    <aside aria-label="Optional Canvas feedback" className="pointer-events-none fixed bottom-5 left-4 z-[45] max-w-[calc(100vw-5.5rem)] sm:left-6">
      {done ? <p role="status" className="sr-only">{done}</p> : <>
        {open && (
          <section id={panelId} aria-labelledby={panelId + '-title'}
            onKeyDown={event => { if (event.key === 'Escape' && !saving) close(); }}
            className="pointer-events-auto relative mb-2 max-h-[60dvh] w-[20rem] max-w-full overflow-y-auto rounded-xl border border-border bg-popover p-4 shadow-xl">
            <h2 ref={title} tabIndex={-1} id={panelId + '-title'} className="pr-8 text-sm font-semibold text-popover-foreground focus:outline-none">{firstMap ? 'Your first map' : 'Quick feedback'}</h2>
            <button type="button" aria-label="Close feedback" onClick={close} disabled={saving} className="absolute right-2 top-2 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" aria-hidden="true" /></button>
            <p className="mb-3 mt-2 text-sm text-muted-foreground">{item.question}</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(item.choices).map(([value, label]) => (
                <Button size="sm" variant="outline" key={value} disabled={saving} onClick={() => void save(value as FirstMapAnswer)}>{label}</Button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-2">
              <Button size="sm" variant="ghost" className="px-2" disabled={saving} onClick={() => setDone('Feedback skipped for today.')}>Skip today</Button>
              <Button size="sm" variant="ghost" className="px-2 text-muted-foreground" disabled={saving} onClick={() => void save('opt-out')}>Don&apos;t show again</Button>
            </div>
            {failed && <p role="alert" className="mt-2 text-xs text-destructive">Couldn’t save your choice. Try again or close this card.</p>}
          </section>
        )}
        <Button ref={trigger} variant="outline" size="sm" className="pointer-events-auto gap-2 rounded-full bg-popover shadow-lg"
          aria-expanded={open} aria-controls={open ? panelId : undefined} disabled={saving}
          onClick={() => { if (open) close(); else { setFrozenContext(context); setOpen(true); } }}>
          <MessageCircleQuestion className="size-4" aria-hidden="true" /> Quick feedback
        </Button>
      </>}
    </aside>
  );
}
