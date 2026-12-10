'use client';

import { CanvasActionIcon, CanvasActionLabel, buildDeepDivePrompt, buildExplainPrompt } from '@/components/mind-map/canvas-action-icons';

import { useId, useState } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn, cleanCitations } from '@/lib/utils';
import styles from './ask-in-chat-menu.module.css';

const OPTIONS = [
    {
        label: CanvasActionLabel.Summarize,
        hint: '3–5 key points.',
        icon: CanvasActionIcon.Summarize,
        prompt: (subject: string) => 'Summarize ' + subject + ' in 3–5 short bullets. Recap the existing material without introducing new topics.',
    },
    {
        label: CanvasActionLabel.Explain,
        hint: 'Plain-language walkthrough.',
        icon: CanvasActionIcon.Explain,
        prompt: buildExplainPrompt,
    },
    {
        label: CanvasActionLabel.DeepDive,
        hint: 'Examples and connections.',
        icon: CanvasActionIcon.DeepDive,
        prompt: buildDeepDivePrompt,
    },
] as const;

export function AskInChatMenu({ topic, ancestors, onAsk, className }: {
    topic: string;
    ancestors?: readonly string[];
    onAsk: (prompt: string) => void;
    className?: string;
}) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const name = cleanCitations(topic) || 'this topic';
    const context = (ancestors ?? []).map(label => cleanCitations(label)).filter(Boolean);
    const [map, ...parents] = context;
    const subject = '"' + name + '"' + (map ? ' in the context of the map "' + map + '"' : '')
        + (parents.length ? ' under ' + parents.map(label => '"' + label + '"').join(' → ') : '');

    return (
        <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            aria-label={CanvasActionLabel.AskInChat + ' about ' + name}
                            onClick={event => event.stopPropagation()}
                            className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-zinc-400 transition-colors hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary data-[state=open]:text-white', className)}
                        >
                            <CanvasActionIcon.AskInChat className="size-4" aria-hidden="true" />
                        </button>
                    </DropdownMenuTrigger>
                </TooltipTrigger>
                {!open && <TooltipContent>{CanvasActionLabel.AskInChat}</TooltipContent>}
            </Tooltip>
            <DropdownMenuContent align="end" collisionPadding={8} className="w-48 max-w-[calc(100vw-1rem)]"
                onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
                <DropdownMenuLabel>{CanvasActionLabel.AskInChat}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {OPTIONS.map(({ label, hint, icon: Icon, prompt }, index) => (
                    <DropdownMenuItem key={label} textValue={label} aria-label={label}
                        aria-describedby={id + '-' + index} onSelect={() => onAsk(prompt(subject))} className={cn("items-start", styles.choice)}>
                        <Icon className="mt-0.5" aria-hidden="true" />
                        <span className="min-w-0">
                            <span className="block font-medium">{label}</span>
                            <span className={styles.hint}>
                                <span id={id + '-' + index} className="min-h-0 overflow-hidden text-xs text-muted-foreground">{hint}</span>
                            </span>
                        </span>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
