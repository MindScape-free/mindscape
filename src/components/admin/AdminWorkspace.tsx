'use client';

import type { ReactNode } from 'react';

import { Activity, Bot, LayoutDashboard, LogOut, MessageSquare, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AdminTab } from '@/types/admin';

const sections = [
  { id: 'dashboard', label: 'Overview', Icon: LayoutDashboard, description: 'Platform health, usage, and learning trends at a glance.' },
  { id: 'users', label: 'Users', Icon: Users, description: 'Find accounts and review their roles and activity.' },
  { id: 'logs', label: 'Activity', Icon: Activity, description: 'Review recent platform events and filter by category.' },
  { id: 'agents', label: 'Agents', Icon: Bot, description: 'Manage agent configurations, routing, and usage plans.' },
  { id: 'feedback', label: 'Feedback', Icon: MessageSquare, description: 'Review learner responses and manage feedback reports.' },
] as const satisfies readonly { id: AdminTab; label: string; Icon: typeof Users; description: string }[];

export function AdminSectionHeading({ active, actions }: { active: AdminTab; actions?: ReactNode }) {
  const section = sections.find(item => item.id === active) ?? sections[0];
  const Icon = section.Icon;
  return (
    <header aria-label="MindScape Admin" className="mb-5 flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-accent">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium leading-none text-muted-foreground">MindScape Admin</p>
          <h1 id="admin-section-title" className="mt-1 text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl">{section.label}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 sm:shrink-0 sm:justify-end sm:border-0 sm:pt-0">
          {actions}
        </div>
      )}
    </header>
  );
}

export function AdminDock({ active, onChange, onExit }: {
  active: AdminTab;
  onChange: (section: AdminTab) => void;
  onExit: () => void;
}) {
  const control = 'flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-2 text-[10px] font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:gap-2 sm:px-4 sm:text-sm';
  return (
    <nav aria-label="Admin sections" className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-50 sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2">
      <div className="grid grid-cols-6 gap-0.5 rounded-2xl border border-border bg-card/95 p-1 shadow-xl shadow-black/25 backdrop-blur-xl sm:flex sm:gap-1">
        {sections.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={active === id ? 'page' : undefined}
            className={cn(control, active === id
              ? 'bg-primary/15 text-accent'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground')}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
        <button type="button" aria-label="Exit admin" onClick={onExit}
          className={cn(control, 'text-muted-foreground hover:bg-secondary hover:text-foreground')}>
          <LogOut className="size-4 shrink-0" aria-hidden="true" />
          <span>Exit</span>
        </button>
      </div>
    </nav>
  );
}
