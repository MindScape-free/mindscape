'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/hooks/use-toast';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import { normalizeMisconceptions } from '@/lib/misconceptions';
import { CanvasActionIcon, CanvasActionLabel } from './canvas-action-icons';
import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { normalizeChatMath } from '@/components/chat/normalize-chat-math';
import {
    Sparkles,
    Loader2,
    Lightbulb,
    MessageCircle,
    GraduationCap,
    BookOpen,
    Brain,
    Activity,
    Compass,
    Star,
    AlertTriangle,
    CheckCircle2,
    Zap,
    ArrowRight,
    Clock,
    BarChart3,
    Globe,
    Circle,
    ChevronRight,
    Map,
    RefreshCw,
    X,
    Copy,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Dialog,
    DialogContent,
    DialogClose,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn, toPascalCase } from '@/lib/utils';
import { ExplanationMode, NodeEnrichment, ConfidenceLevel } from '@/types/mind-map';

interface ExplanationDialogProps {
    isOpen: boolean;
    onClose: () => void;
    returnFocus?: HTMLElement | null;
    title: string;
    content: string[];
    isLoading: boolean;
    explanationError?: boolean;
    onRetryExplanation?: () => void;
    onExplainInChat: (message: string) => void;
    explanationMode: ExplanationMode;
    onExplanationModeChange: (mode: ExplanationMode) => void;
    awaitingLevelChoice?: boolean;
    isGlobalBusy?: boolean;
    availableModes?: ExplanationMode[];
    enrichment: NodeEnrichment | null;
    isEnrichmentLoading: boolean;
    /** True when the deep-dive (quiz, myths, related…) request failed. */
    enrichmentError?: boolean;
    onRetryEnrichment?: () => void;
    confidenceRating: ConfidenceLevel | null;
    onConfidenceChange?: (level: ConfidenceLevel) => void;
    quizAnswer: string | null;
    onQuizAnswer: (answer: string) => void;
    onGenerateSubMap?: (topic: string) => void | Promise<void>;
    onRegenerateQuiz?: () => Promise<void>;
}

const DOMAIN_COLORS: Record<string, { text: string; bg: string; border: string }> = {
    rose:    { text: 'text-rose-400',    bg: 'hover:bg-rose-500/5',    border: 'hover:border-rose-500/20' },
    emerald: { text: 'text-emerald-400', bg: 'hover:bg-emerald-500/5', border: 'hover:border-emerald-500/20' },
    sky:     { text: 'text-sky-400',     bg: 'hover:bg-sky-500/5',     border: 'hover:border-sky-500/20' },
    orange:  { text: 'text-orange-400',  bg: 'hover:bg-orange-500/5',  border: 'hover:border-orange-500/20' },
    violet:  { text: 'text-violet-400',  bg: 'hover:bg-violet-500/5',  border: 'hover:border-violet-500/20' },
    pink:    { text: 'text-pink-400',    bg: 'hover:bg-pink-500/5',    border: 'hover:border-pink-500/20' },
    amber:   { text: 'text-amber-400',   bg: 'hover:bg-amber-500/5',   border: 'hover:border-amber-500/20' },
    cyan:    { text: 'text-cyan-400',    bg: 'hover:bg-cyan-500/5',    border: 'hover:border-cyan-500/20' },
};

const getColorClasses = (color: string) => DOMAIN_COLORS[color] ?? DOMAIN_COLORS['sky'];

const LucideIcons: Record<string, React.ComponentType<{ className?: string }>> = {
    Globe, Circle, Zap, Star, BookOpen, Brain, Activity, Compass,
    GraduationCap, Lightbulb, MessageCircle, ChevronRight, ArrowRight,
    AlertTriangle, CheckCircle2, Clock, BarChart3, Sparkles, Map,
};

function getIconComponent(iconName: string): React.ComponentType<{ className?: string }> {
    const pascalName = toPascalCase(iconName);
    return LucideIcons[pascalName] ?? LucideIcons['Globe'];
}

function SectionDivider({ icon: Icon, title, isOpen, onToggle }: { icon: React.ComponentType<{ className?: string }>; title: string; isOpen: boolean; onToggle: () => void; }) {
    return (
        <button
            type="button"
            aria-expanded={!!isOpen}
            onClick={onToggle}
            className={cn(
                "group flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isOpen
                    ? "border-primary/30 bg-[#151828] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "border-white/[0.08] bg-[#121523]/75 hover:border-white/[0.15] hover:bg-[#151828]/90"
            )}
        >
            <div className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-xl border transition-colors",
                isOpen
                    ? "border-primary/30 bg-primary/15 text-violet-300"
                    : "border-white/[0.08] bg-white/[0.04] text-primary group-hover:border-primary/25 group-hover:bg-primary/10"
            )}>
                <Icon className="h-3.5 w-3.5" />
            </div>
            <span className="flex-1 text-sm font-semibold tracking-tight text-foreground">
                {title}
            </span>
            <ChevronRight className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200 flex-shrink-0", isOpen && "rotate-90 text-violet-300")} />
        </button>
    );
}

function SkeletonCard({ lines = 2 }: { lines?: number }) {
    return (
        <div className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#121523]/75 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            {[...Array(lines)].map((_, i) => (
                <Skeleton key={i} className={cn("h-2.5 rounded-md bg-white/[0.07]", i === 0 ? "w-3/4" : "w-1/2")} />
            ))}
        </div>
    );
}

function D_ConceptSnapshot({ snapshot }: { snapshot: NodeEnrichment['snapshot'] }) {
    const difficultyColors: Record<string, string> = {
        Beginner: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/10',
        Intermediate: 'text-sky-300 border-sky-500/25 bg-sky-500/10',
        Advanced: 'text-violet-300 border-violet-500/25 bg-violet-500/10',
    };

    return (
        <div className="flex items-center gap-2 flex-wrap">
            <div className={cn(
                "border rounded-xl px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5",
                difficultyColors[snapshot.difficulty] || "bg-white/[0.04] border-white/[0.08] text-muted-foreground"
            )}>
                <BarChart3 className="h-3.5 w-3.5" />
                {snapshot.difficulty}
            </div>
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-1.5 text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                About {snapshot.readTimeMinutes} min
            </div>
            <div className="bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-1.5 text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                Related to {snapshot.similarTo}
            </div>
        </div>
    );
}

function C_LearningPath({
    learningPath,
    currentName,
    onExplainInChat
}: {
    learningPath: NodeEnrichment['learningPath'];
    currentName: string;
    onExplainInChat: (msg: string) => void;
}) {
    return (
        <div className="grid w-full gap-2 sm:flex sm:items-stretch">
            {/* Before */}
            <div className="flex-1 min-w-0">
                {learningPath.before ? (
                    <button
                        onClick={() => onExplainInChat(`Before learning "${currentName}", you should understand "${learningPath.before}". Can you explain "${learningPath.before}" and how it connects to "${currentName}"?`)}
                        className="w-full h-full flex flex-col items-start gap-1.5 bg-white/5 border border-white/10 rounded-xl p-3 hover:border-primary/30 hover:bg-white/[0.07] transition-all text-left"
                    >
                        <span className="font-orbitron text-[9px] uppercase tracking-widest text-zinc-600">Previous</span>
                        <span className="text-[12px] text-zinc-400 leading-snug">{learningPath.before}</span>
                    </button>
                ) : <div className="flex-1" />}
            </div>

            <div className="hidden shrink-0 items-center sm:flex">
                <ArrowRight className="h-3.5 w-3.5 text-zinc-700" />
            </div>

            {/* Current */}
            <div className="flex-1 min-w-0 flex flex-col items-start gap-1.5 bg-primary/10 border border-primary/40 rounded-xl p-3 shadow-[0_0_15px_rgba(139,92,246,0.1)]">
                <span className="font-orbitron text-[9px] uppercase tracking-widest text-primary/70">Current</span>
                <span className="text-[12px] text-white font-semibold leading-snug flex items-center gap-1.5">
                    <Star className="h-3 w-3 text-primary fill-primary flex-shrink-0" />
                    {currentName}
                </span>
            </div>

            <div className="hidden shrink-0 items-center sm:flex">
                <ArrowRight className="h-3.5 w-3.5 text-zinc-700" />
            </div>

            {/* After */}
            <div className="flex-1 min-w-0">
                {learningPath.after ? (
                    <button
                        onClick={() => onExplainInChat(`Now that I understand "${currentName}", what is "${learningPath.after}" and how does it build on what I just learned?`)}
                        className="w-full h-full flex flex-col items-start gap-1.5 bg-white/5 border border-white/10 rounded-xl p-3 hover:border-primary/30 hover:bg-white/[0.07] transition-all text-left"
                    >
                        <span className="font-orbitron text-[9px] uppercase tracking-widest text-zinc-600">Next</span>
                        <span className="text-[12px] text-zinc-400 leading-snug">{learningPath.after}</span>
                    </button>
                ) : <div className="flex-1" />}
            </div>
        </div>
    );
}

function StudyAction({ icon: Icon, label, description = label, disabled, loading = false, onClick }: {
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
    label: string;
    description?: string;
    disabled?: boolean;
    loading?: boolean;
    onClick: () => void;
}) {
    return (
        <TooltipProvider delayDuration={250}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label={label} disabled={disabled} aria-busy={loading || undefined}
                        onClick={onClick} className="size-9 shrink-0 rounded-xl bg-white/5 text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary">
                        <Icon className={cn("size-4", loading && "motion-safe:animate-spin")} aria-hidden />
                    </Button>
                </TooltipTrigger>
                <TooltipContent className="z-[220]">{description}</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    );
}

async function copyStudyText(value: string) {
    try {
        await navigator.clipboard.writeText(value);
        toast({ title: 'Copied to clipboard' });
    } catch {
        toast({ title: 'Couldn’t copy text', description: 'Select the text and copy it manually.', variant: 'destructive' });
    }
}

function A_RelatedConcepts({
    relatedNodes,
    onExplainInChat,
    onGenerateSubMap,
    busy = false,
}: {
    busy?: boolean;
    relatedNodes: NodeEnrichment['relatedNodes'];
    onExplainInChat: (msg: string) => void;
    onGenerateSubMap?: (topic: string) => void | Promise<void>;
}) {
    const [generatingMapFor, setGeneratingMapFor] = useState<string | null>(null);

    return (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {relatedNodes.slice(0, 4).map((node, idx) => {
                const IconComponent = getIconComponent(node.icon);
                return (
                    <motion.div
                        key={idx}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.05 }}
                        className="bg-white/[0.03] border border-white/8 rounded-xl p-3 hover:border-primary/30 hover:bg-white/[0.05] transition-all"
                    >
                        <div className="flex items-start gap-2.5">
                            <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                                <IconComponent className="h-4 w-4 text-primary" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="text-sm font-semibold text-zinc-100 truncate">{node.name}</div>
                                <div className="text-sm text-zinc-400 leading-relaxed break-words mt-0.5">{node.description}</div>
                            </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {onGenerateSubMap && <StudyAction
                                icon={generatingMapFor === node.name ? Loader2 : CanvasActionIcon.SubMap}
                                label={CanvasActionLabel.SubMap + ' for ' + node.name}
                                description={generatingMapFor === node.name ? 'Creating sub-map…' : CanvasActionLabel.SubMap}
                                loading={generatingMapFor === node.name}
                                disabled={busy || generatingMapFor !== null}
                                onClick={async () => {
                                    setGeneratingMapFor(node.name);
                                    try { await onGenerateSubMap(node.name); }
                                    finally { setGeneratingMapFor(null); }
                                }}
                            />}
                            <StudyAction icon={CanvasActionIcon.Explain} label={'Explain in chat: ' + node.name}
                                description={CanvasActionLabel.ExplainInChat}
                                onClick={() => onExplainInChat(`Explain "${node.name}" and how it connects to this concept.`)} />
                            <StudyAction icon={Copy} label={'Copy related concept: ' + node.name}
                                description="Copy concept and description"
                                onClick={() => void copyStudyText(`${node.name}\n${node.description}`)} />
                        </div>
                    </motion.div>
                );
            })}
        </div>
    );
}

function I_RealWorldRadar({ radar, concept, onExample }: { radar: NodeEnrichment['realWorldRadar']; concept: string; onExample: (prompt: string) => void }) {
    return (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {radar.map((item, idx) => {
                const colors = getColorClasses(item.color);
                const IconComponent = getIconComponent(item.icon);
                return (
                    <motion.div
                        key={idx}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: idx * 0.05 }}
                        className={cn(
                            "bg-white/[0.03] border border-white/8 rounded-xl p-3 transition-all cursor-default",
                            colors.bg, colors.border
                        )}
                    >
                        <div className="flex items-center gap-1.5 mb-2">
                            <IconComponent className={cn("h-4 w-4", colors.text)} />
                            <span className={cn("text-[11px] font-medium uppercase tracking-wide", colors.text)}>
                                {item.domain}
                            </span>
                        </div>
                        <p className="text-sm text-zinc-400 leading-relaxed break-words">{item.application}</p>
                        <div className="mt-3"><StudyAction icon={CanvasActionIcon.DeepDive}
                            label={'Ask for a worked example in ' + item.domain} description="Ask for a worked example"
                            onClick={() => onExample(`Give one worked example of how "${concept}" is applied in "${item.domain}". Start from this example: ${item.application}`)} /></div>
                    </motion.div>
                );
            })}
        </div>
    );
}

function G_ConceptTimeline({ timeline }: { timeline: NodeEnrichment['timeline'] }) {
    return (
        <div className="flex gap-4 overflow-x-auto pb-2 pt-1 px-0.5 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-white/10">
            {timeline.map((event, idx) => (
                <motion.div
                    key={idx}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className={cn(
                        "flex-shrink-0 w-48 snap-start rounded-xl p-4 border transition-all hover:scale-[1.02] active:scale-[0.98]",
                        event.isKey 
                            ? "bg-primary/10 border-primary/30 shadow-[0_0_15px_rgba(139,92,246,0.08)]" 
                            : "bg-white/[0.03] border-white/8 hover:border-white/20 hover:bg-white/[0.05]"
                    )}
                >
                    <div className="flex items-center gap-2.5 mb-2.5">
                        <div className={cn(
                            "w-2.5 h-2.5 rounded-full ring-2 ring-offset-1 ring-offset-zinc-950",
                            event.isKey 
                                ? "bg-primary ring-primary/30 shadow-[0_0_8px_rgba(139,92,246,0.5)]" 
                                : "bg-zinc-500 ring-zinc-700"
                        )} />
                        <span className={cn(
                            "text-[11px] font-semibold uppercase tracking-wide",
                            event.isKey ? "text-primary" : "text-zinc-400"
                        )}>
                            {event.year}
                        </span>
                    </div>
                    <p className={cn(
                        "text-sm leading-relaxed",
                        event.isKey ? "text-zinc-100 font-medium" : "text-zinc-400"
                    )}>
                        {event.event}
                    </p>
                </motion.div>
            ))}
        </div>
    );
}

function H_MisconceptionBuster({ misconceptions }: { misconceptions: NodeEnrichment['misconceptions'] }) {
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {misconceptions.map(item => (
                <article key={item.claim} className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-4">
                    <div>
                        <p className="flex items-center gap-1.5 text-xs font-medium text-amber-300"><AlertTriangle className="size-3.5" aria-hidden /> Common misconception</p>
                        <p className="mt-1 break-words text-sm text-foreground">{item.claim}</p>
                    </div>
                    <div className="border-t border-border pt-3">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300"><CheckCircle2 className="size-3.5" aria-hidden /> Correction</p>
                        <p className="mt-1 break-words text-sm leading-relaxed text-foreground">{item.correction}</p>
                    </div>
                </article>
            ))}
        </div>
    );
}

function E_MicroQuiz({
    quiz,
    initialAnswer,
    onAnswer,
    onRegenerateQuiz,
}: {
    quiz: NodeEnrichment['microQuiz'];
    initialAnswer: string | null;
    onAnswer: (answer: string) => void;
    onRegenerateQuiz?: () => void;
}) {
    const [selectedOption, setSelectedOption] = useState<string | null>(initialAnswer);
    const [isRevealed, setIsRevealed] = useState(!!initialAnswer);
    const [isRegenerating, setIsRegenerating] = useState(false);

    const [quizError, setQuizError] = useState(false);

    const handleCheck = () => {
        if (!selectedOption) return;
        setIsRevealed(true);
        onAnswer(selectedOption);
    };

    const handleNextQuiz = async () => {
        if (!onRegenerateQuiz || isRegenerating) return;
        setQuizError(false);
        setIsRegenerating(true);
        try {
            await onRegenerateQuiz();
            setSelectedOption(null);
            setIsRevealed(false);
            onAnswer('');
        } catch {
            setQuizError(true);
        } finally {
            setIsRegenerating(false);
        }
    };

    const isCorrect = selectedOption === quiz.correctId;

    if (isRegenerating) {
        return (
            <div className="relative bg-gradient-to-br from-zinc-900/80 to-zinc-950/80 border border-white/10 rounded-2xl overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-primary/5 to-transparent animate-[shimmer_2s_infinite]" />
                <div className="relative p-5">
                    <div className="flex items-center justify-center gap-4 py-10">
                        <div className="relative">
                            <Loader2 className="h-8 w-8 text-primary animate-spin" />
                            <div className="absolute inset-0 bg-primary/30 blur-xl rounded-full" />
                        </div>
                        <span className="text-[12px] font-medium text-white">Generating new question...</span>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="relative bg-gradient-to-br from-zinc-900/80 to-zinc-950/80 border border-white/10 rounded-2xl overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary via-violet-500 to-primary" />
            
            <div className="relative p-5">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                        <div className="p-2 bg-primary/20 rounded-xl border border-primary/30">
                            <Brain className="h-4 w-4 text-primary" />
                        </div>
                        <span className="text-[11px] font-medium uppercase tracking-widest text-zinc-400">
                            Quick Check
                        </span>
                    </div>
                    {isRevealed && (
                        <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            className={cn(
                                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium",
                                isCorrect
                                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                                    : "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                            )}
                        >
                            {isCorrect ? (
                                <>
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Correct
                                </>
                            ) : (
                                <>
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    Incorrect
                                </>
                            )}
                        </motion.div>
                    )}
                </div>

                <h4 className="text-sm font-normal text-zinc-100 leading-relaxed mb-5">
                    {quiz.question}
                </h4>

                <div className="space-y-2.5">
                    {quiz.options.map((opt) => {
                        const isSelected = selectedOption === opt.id;
                        const isThisCorrect = opt.id === quiz.correctId;
                        const showCorrect = isRevealed && isThisCorrect;
                        const showWrong = isRevealed && isSelected && !isThisCorrect;

                        return (
                            <motion.button
                                key={opt.id}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                whileHover={!isRevealed ? { scale: 1.01 } : {}}
                                whileTap={!isRevealed ? { scale: 0.99 } : {}}
                                onClick={() => !isRevealed && setSelectedOption(opt.id)}
                                aria-pressed={isSelected}
                                disabled={isRevealed}
                                className={cn(
                                    "w-full group relative flex items-center gap-3 px-4 py-3.5 rounded-xl border transition-all duration-200",
                                    !isRevealed && !isSelected && "bg-white/[0.03] border-white/10 hover:border-white/20 hover:bg-white/[0.05]",
                                    !isRevealed && isSelected && "bg-primary/20 border-primary/40 shadow-[0_0_20px_rgba(139,92,246,0.15)]",
                                    isRevealed && showCorrect && "bg-emerald-500/10 border-emerald-500/30",
                                    isRevealed && showWrong && "bg-red-500/10 border-red-500/30",
                                    isRevealed && !showCorrect && !showWrong && "bg-white/[0.02] border-white/10 opacity-60"
                                )}
                            >
                                <div className={cn(
                                    "w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-medium transition-all",
                                    !isRevealed && !isSelected && "bg-white/5 text-zinc-400 group-hover:bg-white/10",
                                    !isRevealed && isSelected && "bg-primary text-white",
                                    isRevealed && showCorrect && "bg-emerald-500 text-white",
                                    isRevealed && showWrong && "bg-red-500 text-white",
                                    isRevealed && !showCorrect && !showWrong && "bg-white/5 text-zinc-500"
                                )}>
                                    {opt.id}
                                </div>
                                <span className={cn(
                                    "flex-1 text-left text-sm transition-colors font-normal",
                                    !isRevealed && "text-zinc-400",
                                    !isRevealed && isSelected && "text-zinc-100",
                                    isRevealed && showCorrect && "text-emerald-300",
                                    isRevealed && showWrong && "text-red-300",
                                    isRevealed && !showCorrect && !showWrong && "text-zinc-500"
                                )}>
                                    {opt.text.charAt(0).toUpperCase() + opt.text.slice(1)}
                                </span>
                                {showCorrect && (
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        animate={{ scale: 1 }}
                                        className="flex-shrink-0"
                                    >
                                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                                    </motion.div>
                                )}
                                {showWrong && (
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        animate={{ scale: 1 }}
                                        className="flex-shrink-0"
                                    >
                                        <Circle className="h-5 w-5 text-red-400 fill-red-400/20" />
                                    </motion.div>
                                )}
                                {!isRevealed && isSelected && (
                                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-8 bg-primary rounded-r-full" />
                                )}
                            </motion.button>
                        );
                    })}
                </div>

                <AnimatePresence>
                    {isRevealed && (
                        <motion.div
                            initial={{ opacity: 0, y: 10, height: 0 }}
                            animate={{ opacity: 1, y: 0, height: 'auto' }}
                            exit={{ opacity: 0, y: -10, height: 0 }}
                            className="mt-4 overflow-hidden"
                        >
                            <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4">
                                <div className="flex items-start gap-3">
                                    <div className="p-1.5 bg-primary/10 rounded-lg flex-shrink-0 mt-0.5">
                                        <Lightbulb className="h-3.5 w-3.5 text-primary" />
                                    </div>
                                    <div>
                                        <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 block mb-1">Explanation</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed font-normal">
                                            {quiz.explanation}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {quizError && <p role="alert" className="mt-4 text-sm text-amber-300">Couldn&apos;t load a new question. Your answer is still here.</p>}
                <div className="mt-4 flex gap-3">
                    {!isRevealed ? (
                        <Button
                            onClick={handleCheck}
                            disabled={!selectedOption}
                            className={cn(
                                "flex-1 h-10 rounded-xl font-semibold text-xs transition-all",
                                selectedOption
                                    ? "bg-gradient-to-r from-primary to-violet-500 hover:from-primary/90 hover:to-violet-500/90 text-white shadow-lg shadow-primary/25"
                                    : "border border-white/[0.1] bg-[#161a2b] text-zinc-400 disabled:opacity-100 cursor-not-allowed"
                            )}
                        >
                            Check Answer
                        </Button>
                    ) : onRegenerateQuiz ? (
                        <Button
                            onClick={handleNextQuiz}
                            className="flex-1 h-10 rounded-xl bg-[#161a2b] hover:bg-[#1e2338] border border-white/[0.12] text-white font-semibold text-xs transition-all flex items-center justify-center gap-2"
                        >
                            {quizError ? "Retry next question" : "Next question"}
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

function J_ConfidenceMeter({
    rating,
    onChange
}: {
    rating: ConfidenceLevel | null;
    onChange: (level: ConfidenceLevel) => void;
}) {
    const levels: { level: ConfidenceLevel; emoji: string; label: string }[] = [
        { level: 1, emoji: '😕', label: 'Not yet' },
        { level: 2, emoji: '🤔', label: 'Getting there' },
        { level: 3, emoji: '😊', label: 'Confident' },
        { level: 4, emoji: '🔥', label: 'Can teach it' },
    ];

    return (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121523]/75 p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <p className="text-xs font-semibold text-muted-foreground mb-3">
                How confident do you feel about this concept?
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {levels.map(({ level, emoji, label }) => (
                    <button
                        key={level}
                        type="button"
                        aria-pressed={rating === level}
                        onClick={() => onChange(level)}
                        className={cn(
                            "flex flex-col items-center gap-1.5 p-3.5 rounded-xl border transition-all duration-200",
                            rating === level
                                ? "border-primary/45 bg-primary/12 shadow-[0_8px_20px_-8px_rgba(139,92,246,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
                                : "border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.05] hover:border-white/[0.15]"
                        )}
                    >
                        <span className="text-2xl">{emoji}</span>
                        <span className="text-[11px] font-medium text-zinc-300">
                            {label}
                        </span>
                    </button>
                ))}
            </div>
        </div>
    );
}

function CompactExplanationCard({ 
    point, 
    isBusy, 
    onExplainInChat 
}: { 
    point: string; 
    title: string; 
    isBusy: boolean;
    onExplainInChat: (msg: string) => void;
}) {
    return (
        <Card className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121523]/90 transition-all duration-200 hover:border-primary/30 hover:bg-[#151828] shadow-[0_12px_32px_-16px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)]">
            <CardContent className="flex flex-wrap items-start gap-3.5 p-4 sm:flex-nowrap sm:p-5">
                <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-violet-300 shadow-[0_8px_20px_-8px_rgba(139,92,246,0.4)] transition-transform duration-200 group-hover:scale-105">
                    <Lightbulb className="h-4 w-4" />
                </div>
                <div className="w-[calc(100%-3.5rem)] min-w-0 grow sm:w-auto">
                    <div
                        className="explanation-text prose prose-invert max-w-none break-words [&_.katex-display]:overflow-x-auto [&_pre]:overflow-x-auto text-zinc-200/95 transition-colors duration-200 selection:bg-primary/30
                            prose-p:text-[14px] prose-p:leading-[1.75] prose-p:text-zinc-200/90 prose-p:mb-3 prose-p:last:mb-0 prose-p:font-normal
                            prose-headings:text-white prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-base prose-h2:text-[15px] prose-h3:text-[14px] prose-h1:mt-5 prose-h1:mb-3 prose-h2:mt-4 prose-h2:mb-2.5 prose-h3:mt-3.5 prose-h3:mb-2
                            prose-strong:text-white prose-strong:font-semibold
                            prose-code:text-[13px] prose-code:text-emerald-300 prose-code:bg-white/[0.06] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded-md
                            prose-li:text-[14px] prose-li:leading-relaxed prose-li:text-zinc-200/90 prose-li:mb-2 prose-li:marker:text-violet-400/70
                            prose-ul:my-3 prose-ol:my-3
                            prose-hr:my-4 prose-hr:border-white/10"
                    >
                        <ReactMarkdown skipHtml remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}
                          components={{ img: ({ alt }) => <span>{alt || 'Illustration'}</span> }}>
                            {normalizeChatMath(point)}
                        </ReactMarkdown>
                    </div>
                </div>
                <div className="ml-auto flex shrink-0 gap-1.5">
                    <StudyAction icon={CanvasActionIcon.Explain} label={CanvasActionLabel.ExplainInChat}
                        disabled={isBusy} onClick={() => onExplainInChat(`Explain: "${point}"`)} />
                    <StudyAction icon={Copy} label="Copy explanation"
                        onClick={() => void copyStudyText(point)} />
                </div>
            </CardContent>
        </Card>
    );
}

export function ExplanationDialog({
    isOpen,
    onClose,
    returnFocus,
    title,
    content,
    isLoading,
    explanationError = false,
    onRetryExplanation,
    onExplainInChat,
    explanationMode,
    onExplanationModeChange,
    awaitingLevelChoice = false,
    isGlobalBusy = false,
    availableModes = [],
    enrichment,
    isEnrichmentLoading,
    enrichmentError = false,
    onRetryEnrichment,
    confidenceRating,
    onConfidenceChange,
    quizAnswer,
    onQuizAnswer,
    onGenerateSubMap,
    onRegenerateQuiz,
}: ExplanationDialogProps) {
    const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
    const toggleSection = (key: string) => setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
    const titleRef = React.useRef<HTMLHeadingElement>(null);
    const movingToChat = React.useRef(false);
    const misconceptions = normalizeMisconceptions(enrichment?.misconceptions);
    const explainInChat = (message: string) => { movingToChat.current = true; onExplainInChat(message); };

    return (
        <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
            <DialogContent showCloseButton={false}
                className="flex max-h-[min(90dvh,54rem)] w-[calc(100%-1rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-3xl border border-white/[0.09] bg-[#0d0f18] p-0 shadow-[0_32px_80px_-20px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
                onOpenAutoFocus={event => { if (titleRef.current) { event.preventDefault(); titleRef.current.focus(); } }}
                onCloseAutoFocus={event => {
                    if (movingToChat.current) event.preventDefault();
                    else if (returnFocus?.isConnected) { event.preventDefault(); returnFocus.focus({ preventScroll: true }); }
                }}>
                <DialogHeader className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 space-y-0 border-b border-white/[0.08] bg-[#121523]/95 px-5 py-4 text-left sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6 sm:py-5">
                    <div className="col-start-1 row-start-1 min-w-0 space-y-1.5">
                        <p className="flex items-center gap-2 text-xs font-medium text-violet-300/90"><Sparkles className="size-3.5 text-violet-400" aria-hidden="true" /> Concept Explanation</p>
                        <DialogTitle ref={titleRef} tabIndex={-1} className="line-clamp-3 break-words text-lg font-bold tracking-tight text-white leading-tight focus:outline-none sm:text-2xl">{title}</DialogTitle>
                        <DialogDescription className="sr-only">Read the explanation and choose a level that suits you.</DialogDescription>
                    </div>
                    {!awaitingLevelChoice && (
                    <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                        <div
                            role="tablist"
                            aria-label="Explanation level"
                            className="inline-flex w-full sm:w-auto items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0d0f18] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                        >
                            {([
                                { mode: 'Beginner' as const, icon: GraduationCap, active: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300 shadow-[0_4px_12px_-4px_rgba(16,185,129,0.35)]', dot: 'bg-emerald-400' },
                                { mode: 'Intermediate' as const, icon: BookOpen, active: 'border-sky-500/35 bg-sky-500/15 text-sky-300 shadow-[0_4px_12px_-4px_rgba(14,165,233,0.35)]', dot: 'bg-sky-400' },
                                { mode: 'Expert' as const, icon: Brain, active: 'border-violet-500/35 bg-violet-500/15 text-violet-300 shadow-[0_4px_12px_-4px_rgba(139,92,246,0.35)]', dot: 'bg-violet-400' },
                            ]).map(({ mode, icon: Icon, active, dot }) => {
                                const isActive = explanationMode === mode;
                                const isReady = availableModes.includes(mode);
                                return (
                                    <button
                                        key={mode}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        title={isReady ? `${mode} explanation ready` : `Switch to ${mode} explanation`}
                                        onClick={() => onExplanationModeChange(mode)}
                                        className={cn(
                                            "relative flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap",
                                            isActive
                                                ? active
                                                : "border-transparent text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                                        )}
                                    >
                                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                                        <span>{mode}</span>
                                        {isReady && (
                                            <span
                                                className={cn("size-1.5 rounded-full shrink-0", dot)}
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    )}
                    <DialogClose asChild>
                        <Button variant="ghost" size="icon" aria-label="Close explanation" className="col-start-2 row-start-1 size-10 shrink-0 rounded-xl border border-white/[0.08] bg-white/[0.03] text-muted-foreground hover:border-white/[0.15] hover:bg-white/[0.08] hover:text-white sm:col-start-3">
                            <X className="size-4" aria-hidden="true" />
                        </Button>
                    </DialogClose>
                </DialogHeader>
                <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-6">
                    {enrichment?.snapshot && <div className="pt-4"><D_ConceptSnapshot snapshot={enrichment.snapshot} /></div>}
                    <AnimatePresence mode="wait">
                        {awaitingLevelChoice ? (
                            <motion.div
                                key="choose-level"
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -6 }}
                                className="space-y-4 py-6"
                            >
                                <div className="space-y-1">
                                    <h3 className="text-base font-semibold text-white">Choose an explanation level</h3>
                                    <p className="text-sm text-zinc-400">Pick how deep you want to go — nothing is generated until you select a level.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {([
                                        {
                                            mode: 'Beginner' as const,
                                            title: 'Beginner',
                                            description: 'Plain language, simple analogies, and the core basics.',
                                            icon: GraduationCap,
                                            iconBox: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
                                            hoverBorder: 'hover:border-emerald-500/40',
                                            dot: 'bg-emerald-400',
                                        },
                                        {
                                            mode: 'Intermediate' as const,
                                            title: 'Intermediate',
                                            description: 'How it works, key connections, and why it matters.',
                                            icon: BookOpen,
                                            iconBox: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
                                            hoverBorder: 'hover:border-sky-500/40',
                                            dot: 'bg-sky-400',
                                        },
                                        {
                                            mode: 'Expert' as const,
                                            title: 'Expert',
                                            description: 'Technical depth, nuances, edge cases, and deeper insight.',
                                            icon: Brain,
                                            iconBox: 'border-violet-500/30 bg-violet-500/15 text-violet-300',
                                            hoverBorder: 'hover:border-violet-500/40',
                                            dot: 'bg-violet-400',
                                        },
                                    ]).map(({ mode, title: levelTitle, description, icon: Icon, iconBox, hoverBorder, dot }) => {
                                        const isReady = availableModes.includes(mode);
                                        return (
                                            <button
                                                key={mode}
                                                type="button"
                                                onClick={() => onExplanationModeChange(mode)}
                                                className={cn(
                                                    "group flex flex-col items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#121523]/90 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#161a2b] shadow-[0_12px_32px_-16px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                    hoverBorder
                                                )}
                                            >
                                                <div className="flex w-full items-center justify-between gap-2">
                                                    <div className={cn("flex size-10 items-center justify-center rounded-xl border", iconBox)}>
                                                        <Icon className="size-5" aria-hidden="true" />
                                                    </div>
                                                    {isReady && (
                                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                                                            <span className={cn("size-1.5 rounded-full", dot)} aria-hidden="true" />
                                                            Ready
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-sm font-semibold text-white">{levelTitle}</p>
                                                    <p className="text-xs leading-relaxed text-zinc-400">{description}</p>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </motion.div>
                        ) : isLoading ? (
                            <p key="loading" role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Loading {explanationMode.toLowerCase()} explanation…</p>
                        ) : (
                            <motion.div
                                key="content"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="space-y-4 py-3"
                            >
                                {!content.length && (
                                    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                                        <p className="text-sm text-muted-foreground">{explanationError ? 'Couldn’t load this explanation.' : 'No explanation is available at this level yet.'}</p>
                                        {onRetryExplanation && <Button variant="outline" size="sm" onClick={onRetryExplanation}>Retry explanation</Button>}
                                    </div>
                                )}
                                <div className="space-y-3">
                                    {content.map((point, index) => <CompactExplanationCard key={`${index}-${point}`} point={point} title={title} isBusy={isLoading} onExplainInChat={explainInChat} />)}
                                </div>

                                {/* Spacer between explanation cards and enrichment sections */}
                                {content.length > 0 && (isEnrichmentLoading || enrichment?.learningPath || enrichment?.relatedNodes?.length || enrichment?.realWorldRadar?.length || enrichment?.timeline?.length || misconceptions.length || enrichment?.microQuiz) && (
                                    <div className="relative my-3">
                                        <div className="absolute inset-0 flex items-center">
                                            <div className="w-full border-t border-white/[0.08]" />
                                        </div>
                                        <div className="relative flex justify-center">
                                            <span className="bg-[#0d0f18] px-4 text-[10px] uppercase tracking-[0.18em] font-semibold text-zinc-400">
                                                {isEnrichmentLoading ? 'Loading deep dive...' : 'Deep Dive'}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {enrichmentError && !isEnrichmentLoading && (
                                    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
                                        <p className="text-[11px] text-amber-200/80 leading-relaxed">
                                            Study tools couldn&apos;t load. You can still read the explanation.
                                        </p>
                                        {onRetryEnrichment && (
                                            <Button
                                                variant="ghost"
                                                onClick={onRetryEnrichment}
                                                className="h-7 shrink-0 rounded-lg border border-amber-500/25 text-amber-300 text-[10px] font-bold uppercase tracking-widest px-3 gap-1.5 hover:bg-amber-500/15"
                                            >
                                                <RefreshCw className="h-3 w-3" />
                                                Retry study tools
                                            </Button>
                                        )}
                                    </div>
                                )}

                                {(isEnrichmentLoading || enrichment?.learningPath) && (
                                    <>
                                        <SectionDivider icon={Compass} title="Learning Path" isOpen={openSections.learningPath} onToggle={() => toggleSection('learningPath')} />
                                        <AnimatePresence>                        {openSections.learningPath && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <SkeletonCard lines={3} />
                                ) : (
                                    <C_LearningPath learningPath={enrichment!.learningPath} currentName={title} onExplainInChat={explainInChat} />
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {(isEnrichmentLoading || (enrichment?.relatedNodes && enrichment.relatedNodes.length > 0)) && (
                                    <>
                                        <SectionDivider icon={Globe} title="Related concepts" isOpen={openSections.related} onToggle={() => toggleSection('related')} />
                                        <AnimatePresence>                        {openSections.related && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        <SkeletonCard lines={3} />
                                        <SkeletonCard lines={3} />
                                        <SkeletonCard lines={3} />
                                        <SkeletonCard lines={3} />
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                    <p className="px-2 text-sm text-muted-foreground">What concepts could I learn next?</p>
                                    <A_RelatedConcepts relatedNodes={enrichment!.relatedNodes} onExplainInChat={explainInChat} onGenerateSubMap={onGenerateSubMap} busy={isGlobalBusy} />
                                    </div>
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {(isEnrichmentLoading || (enrichment?.realWorldRadar && enrichment.realWorldRadar.length > 0)) && (
                                    <>
                                        <SectionDivider icon={Zap} title="Real-world examples" isOpen={openSections.applications} onToggle={() => toggleSection('applications')} />
                                        <AnimatePresence>                        {openSections.applications && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        <SkeletonCard lines={2} />
                                        <SkeletonCard lines={2} />
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <p className="px-2 text-sm text-muted-foreground">Where does this idea show up in practice?</p>
                                        <I_RealWorldRadar radar={enrichment!.realWorldRadar} concept={title} onExample={explainInChat} />
                                    </div>
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {(isEnrichmentLoading || (enrichment?.timeline && enrichment.timeline.length > 0)) && (
                                    <>
                                        <SectionDivider icon={Clock} title="Timeline" isOpen={openSections.timeline} onToggle={() => toggleSection('timeline')} />
                                        <AnimatePresence>                        {openSections.timeline && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <div className="flex gap-4 overflow-x-auto pb-2">
                                        <SkeletonCard lines={2} />
                                        <SkeletonCard lines={2} />
                                        <SkeletonCard lines={2} />
                                    </div>
                                ) : (
                                    <G_ConceptTimeline timeline={enrichment!.timeline} />
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {(isEnrichmentLoading || misconceptions.length > 0) && (
                                    <>
                                        <SectionDivider icon={AlertTriangle} title="Common misconceptions" isOpen={openSections.myths} onToggle={() => toggleSection('myths')} />
                                        <AnimatePresence>                        {openSections.myths && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <SkeletonCard lines={3} />
                                        <SkeletonCard lines={3} />
                                    </div>
                                ) : (
                                    <H_MisconceptionBuster misconceptions={misconceptions} />
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {(isEnrichmentLoading || enrichment?.microQuiz) && (
                                    <>
                                        <SectionDivider icon={Brain} title="Quiz" isOpen={openSections.quiz} onToggle={() => toggleSection('quiz')} />
                                        <AnimatePresence>                        {openSections.quiz && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-y-hidden">
                                {isEnrichmentLoading ? (
                                    <SkeletonCard lines={4} />
                                ) : (
                                    <E_MicroQuiz key={JSON.stringify(enrichment!.microQuiz)} quiz={enrichment!.microQuiz} initialAnswer={quizAnswer} onAnswer={onQuizAnswer} onRegenerateQuiz={onRegenerateQuiz} />
                                )}
                            </motion.div>
                                        )}
                                        </AnimatePresence>
                                    </>
                                )}

                                {onConfidenceChange && <SectionDivider icon={Star} title="Confidence" isOpen={openSections.confidence} onToggle={() => toggleSection('confidence')} />}
                                {onConfidenceChange && openSections.confidence && <J_ConfidenceMeter rating={confidenceRating} onChange={onConfidenceChange} />}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </DialogContent>
        </Dialog>
    );
}
