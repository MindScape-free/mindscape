import { Bot, BrainCircuit, BookOpen, Sparkles } from 'lucide-react';
import type { PublicAgent } from '@/lib/agent-backend';

const styles = [
  {icon: Bot, color: 'bg-violet-500/15 text-violet-400 ring-violet-500/20'},
  {icon: BrainCircuit, color: 'bg-sky-500/15 text-sky-400 ring-sky-500/20'},
  {icon: BookOpen, color: 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/20'},
  {icon: Sparkles, color: 'bg-amber-500/15 text-amber-400 ring-amber-500/20'},
];
export function AgentCard({agent, isDefault, selected, onSelect, disabled, status = 'Available'}: {agent: PublicAgent; isDefault?: boolean; selected?: boolean; onSelect?: () => void; disabled?: boolean; status?: string}) {
  const index = Array.from(agent.id).reduce((sum, c) => sum + c.charCodeAt(0), 0) % styles.length;
  const {icon: Icon, color} = styles[index];
  const content = <>
    <div className="flex items-center justify-between gap-2">
      <span className={'grid size-11 shrink-0 place-items-center rounded-xl ring-1 ' + color}><Icon aria-hidden="true" className="size-5"/></span>
      <span className="rounded-full border border-border bg-background px-2 py-1 text-[11px] font-medium text-muted-foreground">{selected ? 'Selected' : isDefault ? 'Default' : status}</span>
    </div>
    <h3 className="mt-3 break-words text-base font-semibold">{agent.name}</h3>
    <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">{agent.description || 'Configured by your MindScape administrator.'}</p>
  </>;
  const classes = 'min-w-0 rounded-2xl border bg-card p-4 text-left shadow-sm transition-colors ' + (selected ? 'border-primary ring-1 ring-primary/30' : 'border-border');
  return onSelect ? <button type="button" aria-pressed={!!selected} disabled={disabled} onClick={onSelect} className={classes + ' hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'}>{content}</button> : <article className={classes}>{content}</article>;
}
