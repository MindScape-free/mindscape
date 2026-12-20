'use client';

import { BookOpen, Brain, GraduationCap } from 'lucide-react';
import { useId, useRef } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CanvasActionIcon, CanvasActionLabel } from './canvas-action-icons';
import { cn } from '@/lib/utils';
import type { ExplanationMode } from '@/types/mind-map';
import styles from './ask-in-chat-menu.module.css';

const levels = [
  { label: 'Beginner', hint: 'Plain language and the basics.', icon: GraduationCap, color: 'text-emerald-400' },
  { label: 'Intermediate', hint: 'How it works and why it matters.', icon: BookOpen, color: 'text-sky-400' },
  { label: 'Expert', hint: 'Technical detail and nuance.', icon: Brain, color: 'text-violet-400' },
] as const;

export function ViewDetailsMenu({ onSelect, showLabel = false, showMobileLabel = false, className, open, onOpenChange }: {
  onSelect: (mode: ExplanationMode, trigger: HTMLElement | null) => void;
  showLabel?: boolean;
  showMobileLabel?: boolean;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const selected = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              ref={triggerRef}
              type="button"
              aria-label={CanvasActionLabel.ViewDetails}
              onClick={event => event.stopPropagation()}
              className={cn('inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary data-[state=open]:text-white', showLabel ? 'px-3 text-xs font-semibold' : 'w-8', className)}
            >
              <CanvasActionIcon.ViewDetails className="size-4" aria-hidden="true" />
              {showLabel ? CanvasActionLabel.ViewDetails : showMobileLabel && <span aria-hidden="true" className="text-xs font-semibold sm:hidden">Details</span>}
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        {!showLabel && <TooltipContent>{CanvasActionLabel.ViewDetails}</TooltipContent>}
      </Tooltip>
      <DropdownMenuContent
        align="end" collisionPadding={8} className="w-52 max-w-[calc(100vw-1rem)]"
        onClick={event => event.stopPropagation()}
        onKeyDown={event => event.stopPropagation()}
        onCloseAutoFocus={event => {
          if (selected.current) event.preventDefault();
          selected.current = false;
        }}
      >
        <DropdownMenuLabel>Explanation level</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {levels.map(({ label, hint, icon: Icon, color }) => (
          <DropdownMenuItem
            key={label} textValue={label} aria-label={label} aria-describedby={`${id}-${label}`}
            onSelect={() => { selected.current = true; onSelect(label, triggerRef.current); }}
            className={cn('items-start', styles.choice)}
          >
            <Icon className={cn('mt-0.5', color)} aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-medium">{label}</span>
              <span className={styles.hint}>
                <span id={`${id}-${label}`} className="min-h-0 overflow-hidden text-xs text-muted-foreground">{hint}</span>
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
