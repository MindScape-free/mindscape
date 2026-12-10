'use client';

import { useId, useState } from 'react';
import { ArrowUpRight, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CanvasActionIcon, CanvasActionLabel } from '@/components/mind-map/canvas-action-icons';
import { cleanCitations, cn } from '@/lib/utils';
import { DEFAULT_QA_ANSWER_DEPTH, QA_ANSWER_OPTIONS, type QAAnswerDepth, type PracticeLevel } from '@/lib/practice-scope';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface PracticeQuestionsDialogProps {
    isOpen: boolean;
    onClose: () => void;
    topic: string;
    level?: PracticeLevel;
    questions: string[];
    isLoading: boolean;
    onQuestionClick: (question: string, depth: QAAnswerDepth) => void;
    onRegenerate?: () => void;
}

export function PracticeQuestionsDialog({ isOpen, onClose, topic, level, questions, isLoading, onQuestionClick, onRegenerate }: PracticeQuestionsDialogProps) {
    const radioName = useId();
    const [depth, setDepth] = useState<QAAnswerDepth>(DEFAULT_QA_ANSWER_DEPTH);

    return (
        <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
            <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] gap-4 overflow-y-auto rounded-2xl p-4 sm:max-w-xl sm:p-6">
                <DialogHeader className="pr-7 text-left">
                    <div className="flex items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-violet-300">
                            <CanvasActionIcon.Practice className="size-5" aria-hidden />
                        </span>
                        <div className="min-w-0">
                            <DialogTitle className="text-lg font-semibold">{CanvasActionLabel.Practice}: {topic}</DialogTitle>
                            {level && <p className="mt-1 text-xs text-muted-foreground">{level}</p>}
                        </div>
                    </div>
                    <DialogDescription className="mt-2 text-sm">Choose an answer length, then select a question to open it in Chat.</DialogDescription>
                </DialogHeader>

                <fieldset className="min-w-0">
                    <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Answer length</legend>
                    <div className="grid grid-cols-3 gap-1.5">
                        {QA_ANSWER_OPTIONS.map(option => (
                            <label key={option.id} className="min-w-0 cursor-pointer">
                                <input type="radio" name={radioName} className="peer sr-only" checked={depth === option.id} value={option.id} onChange={() => setDepth(option.id)} />
                                <span className={cn('block h-full rounded-xl border px-2 py-2 text-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring sm:px-3', depth === option.id
                                    ? 'border-primary/45 bg-primary/15 text-violet-200'
                                    : 'border-white/10 bg-white/[0.025] text-muted-foreground hover:bg-white/[0.06]')}>
                                    <span className="block text-xs font-semibold sm:text-sm">{option.label}</span>
                                    <span className="mt-0.5 block text-[10px] leading-tight sm:text-[11px]">{option.hint}</span>
                                </span>
                            </label>
                        ))}
                    </div>
                </fieldset>

                {isLoading ? (
                    <p role="status" className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-3 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" aria-hidden />Generating questions for this node…
                    </p>
                ) : questions.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-white/[0.025] p-3 text-sm text-muted-foreground">No questions available yet.</p>
                ) : (
                    <ul aria-label="Questions for this node" className="m-0 space-y-1.5">
                        {questions.map((question, index) => (
                            <li key={index}>
                                <button type="button" onClick={() => onQuestionClick(cleanCitations(question), depth)}
                                    className="flex w-full items-start gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2.5 text-left text-sm leading-relaxed hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                    <span className="shrink-0 font-mono text-xs leading-6 text-violet-300" aria-hidden>{index + 1}</span>
                                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{cleanCitations(question)}</span>
                                    <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                {onRegenerate && !isLoading && (
                    <Button type="button" onClick={onRegenerate} variant="ghost" size="sm" className="justify-self-end gap-2 text-muted-foreground">
                        <RefreshCw className="size-3.5" aria-hidden />
                        {questions.length ? 'Refresh questions' : 'Generate questions'}
                    </Button>
                )}
            </DialogContent>
        </Dialog>
    );
}
