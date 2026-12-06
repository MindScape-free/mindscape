'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Brain,
  CheckCircle2,
  AlertCircle,
  Eye,
  RefreshCw,
  Sparkles,
  Zap,
  Target,
  Loader2,
  Clock,
  Layers,
  HelpCircle,
} from 'lucide-react';
import { ReviewQueueItem, CompleteCardReviewResult } from '@/lib/review-engine';
import { MindMapData } from '@/types/mind-map';
import { cn } from '@/lib/utils';

export interface CanvasReviewDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  queueState: {
    queue: ReviewQueueItem[];
    dueNow: ReviewQueueItem[];
    upcoming: ReviewQueueItem[];
    totalSchedulesCount: number;
    hasNoSchedules: boolean;
    isAllCaughtUp: boolean;
    isLoading: boolean;
    isSubmitting: boolean;
    error: string | null;
    submitReview: (conceptId: string, rating: number, responseTimeMs?: number) => Promise<CompleteCardReviewResult | null>;
    verifySubmission: (conceptId: string, expectedRating: number, submittedAfterIso: string) => Promise<{
      success: boolean;
      committed: boolean;
      latestRating?: number;
      eventId?: string;
      error?: string;
    }>;
    refresh: () => Promise<void>;
  };
  activeMapTopic?: string;
  activeMapData?: MindMapData | null;
  onFocusNode?: (nodeName: string) => void;
  onStartQuiz?: () => void;
}

interface MatchedMapNode {
  name: string;
  description?: string;
  insight?: string;
}

function findMatchingMapNode(data: MindMapData | null | undefined, conceptName: string): MatchedMapNode | null {
  if (!data || !conceptName || !('subTopics' in data) || !Array.isArray(data.subTopics)) return null;
  const target = conceptName.toLowerCase().trim();

  for (const st of data.subTopics || []) {
    const stName = st.name.toLowerCase();
    if (stName === target || stName.includes(target) || target.includes(stName)) {
      return { name: st.name, description: st.thought || st.insight, insight: st.insight };
    }
    for (const cat of st.categories || []) {
      const catName = cat.name.toLowerCase();
      if (catName === target || catName.includes(target) || target.includes(catName)) {
        return { name: cat.name, description: cat.thought || cat.insight, insight: cat.insight };
      }
      for (const sub of cat.subCategories || []) {
        const subName = sub.name.toLowerCase();
        if (subName === target || subName.includes(target) || target.includes(subName)) {
          return { name: sub.name, description: sub.description, insight: sub.insight };
        }
      }
    }
  }
  return null;
}

const RATING_CONFIG = [
  { rating: 1, label: 'Blackout', hint: 'Forgot completely (Reset to Box 1)', color: 'border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20' },
  { rating: 2, label: 'Hard', hint: 'Struggled with recall (Reset to Box 1)', color: 'border-orange-500/30 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20' },
  { rating: 3, label: 'Good', hint: 'Recalled with effort (+1 Box level)', color: 'border-blue-500/30 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20' },
  { rating: 4, label: 'Easy', hint: 'Recalled accurately (+1 Box level)', color: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20' },
  { rating: 5, label: 'Mastered', hint: 'Flawless recall (+1 Box, max 60d)', color: 'border-purple-500/30 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20' },
];

export function CanvasReviewDrawer({
  isOpen,
  onClose,
  queueState,
  activeMapTopic,
  activeMapData,
  onFocusNode,
  onStartQuiz,
}: CanvasReviewDrawerProps) {
  const {
    dueNow,
    upcoming,
    hasNoSchedules,
    isAllCaughtUp,
    isLoading,
    isSubmitting,
    submitReview,
    verifySubmission,
    refresh,
  } = queueState;

  const [currentIndex, _setCurrentIndex] = useState<number>(0);
  const [revealedConceptId, setRevealedConceptId] = useState<string | null>(null);
  const [lastSubmissionTime, setLastSubmissionTime] = useState<number>(0);
  const [pendingRetryRating, setPendingRetryRating] = useState<number | null>(null);
  const [reconciliationError, setReconciliationError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CompleteCardReviewResult | null>(null);
  const previousActiveElementRef = React.useRef<HTMLElement | null>(null);

  // Restore focus to trigger element when drawer closes
  useEffect(() => {
    if (isOpen) {
      previousActiveElementRef.current = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
    } else if (previousActiveElementRef.current) {
      previousActiveElementRef.current.focus?.();
      previousActiveElementRef.current = null;
    }
  }, [isOpen]);

  // Derive bounded active index without setting state in effect
  const activeIndex = currentIndex < dueNow.length ? currentIndex : 0;
  const currentCard: ReviewQueueItem | undefined = dueNow[activeIndex];
  const isAnswerRevealed = Boolean(currentCard && revealedConceptId === currentCard.conceptId);

  const setIsAnswerRevealed = useCallback((revealed: boolean) => {
    setRevealedConceptId((prev) => {
      if (!currentCard) return null;
      return revealed ? currentCard.conceptId : (prev === currentCard.conceptId ? null : prev);
    });
  }, [currentCard]);

  const matchedNode = useMemo(() => {
    if (!currentCard) return null;
    return findMatchingMapNode(activeMapData, currentCard.conceptName);
  }, [currentCard, activeMapData]);

  // Handle rating submission with authoritative verification on ambiguous drops
  const handleRatingSubmit = useCallback(async (rating: number) => {
    if (!currentCard || isSubmitting) return;

    const conceptId = currentCard.conceptId;
    const submittedAfterIso = new Date(Date.now() - 5000).toISOString();
    const responseTimeMs = lastSubmissionTime > 0 ? Date.now() - lastSubmissionTime : 1500;

    setReconciliationError(null);
    setPendingRetryRating(null);

    try {
      const result = await submitReview(conceptId, rating, responseTimeMs);

      if (result) {
        setLastResult(result);
        setRevealedConceptId(null);
        setLastSubmissionTime(Date.now());
        // Next card will naturally load as queue refreshes
      } else {
        // Network or RPC failure: verify against append-only learning_events ledger
        const check = await verifySubmission(conceptId, rating, submittedAfterIso);
        if (check.success && check.committed) {
          // Reconciled: already committed successfully to the ledger!
          await refresh();
          setLastResult({
            eventId: check.eventId || null,
            alreadyApplied: true,
            resultingMasteryScore: currentCard.masteryScore,
            newBoxLevel: currentCard.boxLevel,
            eventCreatedAt: new Date().toISOString(),
          });
          setRevealedConceptId(null);
          setLastSubmissionTime(Date.now());
        } else {
          // Genuinely failed: preserve rating for safe retry without silent alterations
          setPendingRetryRating(rating);
          setReconciliationError('Could not verify submission on ledger. Click Retry to re-submit safely.');
        }
      }
    } catch (err: any) {
      // Catch-all: check ledger before presenting error
      try {
        const check = await verifySubmission(conceptId, rating, submittedAfterIso);
        if (check.success && check.committed) {
          await refresh();
          setLastResult({
            eventId: check.eventId || null,
            alreadyApplied: true,
            resultingMasteryScore: currentCard.masteryScore,
            newBoxLevel: currentCard.boxLevel,
            eventCreatedAt: new Date().toISOString(),
          });
          setRevealedConceptId(null);
          return;
        }
      } catch (_) {
        // Verification itself failed
      }
      setPendingRetryRating(rating);
      setReconciliationError(err?.message || 'Network error during review. Click Retry to re-submit safely.');
    }
  }, [currentCard, isSubmitting, lastSubmissionTime, submitReview, verifySubmission, refresh]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen || !currentCard) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in an input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsAnswerRevealed(!isAnswerRevealed);
      } else if (isAnswerRevealed && ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].includes(e.code)) {
        e.preventDefault();
        const rating = parseInt(e.code.replace('Digit', ''), 10);
        if (rating >= 1 && rating <= 5) {
          handleRatingSubmit(rating);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentCard, isAnswerRevealed, handleRatingSubmit, setIsAnswerRevealed]);

  const nextDueText = useMemo(() => {
    if (upcoming.length === 0) return 'No future reviews scheduled';
    const nextDate = new Date(upcoming[0].dueAt);
    return `Next review: ${nextDate.toLocaleDateString()} at ${nextDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }, [upcoming]);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg md:max-w-xl p-0 flex flex-col h-full bg-zinc-950 text-zinc-100 border-l border-white/10 z-[300]"
      >
        {/* Header */}
        <SheetHeader className="p-6 border-b border-white/10 bg-zinc-900/60 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <SheetTitle className="text-xl font-black font-orbitron uppercase tracking-wider text-white">
                  Study Review
                </SheetTitle>
                <SheetDescription className="text-xs text-zinc-400">
                  Daily spaced retrieval practice with Leitner progression
                </SheetDescription>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => refresh()}
              disabled={isLoading}
              className="h-8 w-8 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
              title="Refresh Queue"
            >
              <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
            </Button>
          </div>

          {/* Progress Banner */}
          {!hasNoSchedules && !isAllCaughtUp && dueNow.length > 0 && (
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/5 text-xs text-zinc-400">
              <span className="font-orbitron font-bold uppercase tracking-wider text-primary">
                Card {currentIndex + 1} of {dueNow.length} Due
              </span>
              <span className="text-zinc-500 font-mono">
                {dueNow.length - (currentIndex + 1)} remaining
              </span>
            </div>
          )}
        </SheetHeader>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Loading Skeleton */}
          {isLoading && dueNow.length === 0 && !hasNoSchedules && (
            <div className="flex flex-col items-center justify-center h-64 gap-4 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-zinc-400">Syncing spaced retrieval queue...</p>
            </div>
          )}

          {/* State 1: New User — Zero Review Schedules Exist */}
          {!isLoading && hasNoSchedules && (
            <div className="flex flex-col items-center justify-center text-center py-12 px-4 space-y-6 animate-in fade-in zoom-in duration-300">
              <div className="w-16 h-16 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 shadow-xl shadow-violet-500/5">
                <Sparkles className="h-8 w-8 animate-pulse" />
              </div>
              <div className="space-y-2 max-w-sm">
                <h3 className="text-2xl font-black font-orbitron uppercase tracking-tight text-white">
                  Start Practicing
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  You don&apos;t have any concepts scheduled for spaced repetition yet. Complete your first practice quiz on this map to unlock personalized review schedules.
                </p>
              </div>

              {onStartQuiz && (
                <Button
                  onClick={onStartQuiz}
                  size="lg"
                  className="rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black font-orbitron uppercase tracking-wider text-xs px-6 h-12 shadow-lg shadow-violet-600/20 gap-2"
                >
                  <Zap className="h-4 w-4" />
                  Practice This Map
                </Button>
              )}
            </div>
          )}

          {/* State 2: All Caught Up — Schedules exist, but 0 currently due */}
          {!isLoading && isAllCaughtUp && (
            <div className="flex flex-col items-center justify-center text-center py-12 px-4 space-y-6 animate-in fade-in zoom-in duration-300">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-xl shadow-emerald-500/5">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div className="space-y-2 max-w-sm">
                <h3 className="text-2xl font-black font-orbitron uppercase tracking-tight text-white">
                  All Caught Up!
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  You have reviewed every due concept for today. Your memory consolidation is on track.
                </p>
                <div className="pt-2">
                  <Badge variant="outline" className="border-white/10 bg-white/5 text-zinc-300 font-mono text-xs py-1.5 px-3">
                    <Clock className="h-3.5 w-3.5 mr-1.5 text-zinc-400" />
                    {nextDueText}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                {onStartQuiz && (
                  <Button
                    onClick={onStartQuiz}
                    variant="outline"
                    className="rounded-xl border-white/10 hover:bg-white/5 text-zinc-300 font-orbitron uppercase tracking-wider text-xs h-10 gap-2"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Quiz Map Ahead
                  </Button>
                )}
                <Button
                  onClick={onClose}
                  className="rounded-xl bg-primary hover:bg-primary/90 text-white font-orbitron uppercase tracking-wider text-xs h-10"
                >
                  Return to Canvas
                </Button>
              </div>
            </div>
          )}

          {/* State 3: Active Card Review */}
          {!isLoading && currentCard && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Card Surface */}
              <div className="rounded-2xl border border-white/10 bg-zinc-900/40 p-6 space-y-6 shadow-2xl relative overflow-hidden backdrop-blur-sm">
                {/* Leitner Box & Domain Metadata */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary font-mono text-xs">
                      Box {currentCard.boxLevel} • {currentCard.intervalDays}d interval
                    </Badge>
                    <Badge variant="outline" className="border-white/10 bg-white/5 text-zinc-400 text-xs">
                      {currentCard.domain || 'general'}
                    </Badge>
                  </div>

                  {currentCard.isOverdue && (
                    <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs animate-pulse">
                      Overdue
                    </Badge>
                  )}
                </div>

                {/* Concept Title & Spotlight */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="text-2xl font-black font-orbitron text-white tracking-wide">
                      {currentCard.conceptName}
                    </h2>

                    {onFocusNode && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onFocusNode(matchedNode ? matchedNode.name : currentCard.conceptName)}
                        className="h-8 gap-1.5 text-[11px] font-orbitron font-bold uppercase tracking-wider rounded-xl bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white border border-white/10"
                        title="Spotlight node on Canvas"
                      >
                        <Target className="h-3.5 w-3.5 text-primary" />
                        <span>Canvas</span>
                      </Button>
                    )}
                  </div>

                  {/* Active map relation badge */}
                  {matchedNode && (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1 w-fit">
                      <Layers className="h-3 w-3" />
                      <span>Node on active canvas: &ldquo;{matchedNode.name}&rdquo;</span>
                    </div>
                  )}
                </div>

                {/* Recall Prompt (Front) */}
                <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400 font-orbitron">
                    <HelpCircle className="h-3.5 w-3.5 text-primary" />
                    <span>Recall Prompt</span>
                  </div>
                  <p className="text-sm text-zinc-200 leading-relaxed">
                    Explain the core definition, key mechanisms, and practical significance of{' '}
                    <span className="text-white font-semibold">{currentCard.conceptName}</span>
                    {activeMapTopic ? ` in relation to ${activeMapTopic}` : ''}.
                  </p>
                </div>

                {/* Answer Reveal Section */}
                {!isAnswerRevealed ? (
                  <div className="pt-2">
                    <Button
                      onClick={() => setIsAnswerRevealed(true)}
                      size="lg"
                      className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-white font-orbitron font-black uppercase tracking-wider text-xs gap-2 shadow-lg shadow-primary/20"
                    >
                      <Eye className="h-4 w-4" />
                      Reveal Answer (Space)
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4 pt-2 border-t border-white/10 animate-in fade-in duration-300">
                    {/* Answer / Context Panel */}
                    <div className="p-4 rounded-xl bg-zinc-900/80 border border-white/10 space-y-3">
                      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-emerald-400 font-orbitron">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Explanation & Insights
                        </span>
                        <span className="text-zinc-500 font-mono">
                          Mastery: {Math.round(currentCard.masteryScore * 100)}%
                        </span>
                      </div>

                      <div className="text-sm text-zinc-300 leading-relaxed space-y-2">
                        {matchedNode?.description ? (
                          <p>{matchedNode.description}</p>
                        ) : (
                          <p>
                            {currentCard.conceptName} is a foundational concept in {currentCard.domain}. Review how this concept interfaces with surrounding nodes on your canvas to strengthen contextual retention.
                          </p>
                        )}

                        {matchedNode?.insight && (
                          <div className="mt-2 p-2.5 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium">
                            💡 {matchedNode.insight}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Reconciliation / Error Banner */}
                    {reconciliationError && (
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs space-y-2">
                        <div className="flex items-center gap-2 font-bold">
                          <AlertCircle className="h-4 w-4 text-red-400" />
                          <span>{reconciliationError}</span>
                        </div>
                        {pendingRetryRating !== null && (
                          <Button
                            size="sm"
                            onClick={() => handleRatingSubmit(pendingRetryRating)}
                            disabled={isSubmitting}
                            className="w-full bg-red-600 hover:bg-red-500 text-white font-orbitron uppercase text-xs h-8"
                          >
                            {isSubmitting ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                            Retry Rating {pendingRetryRating}
                          </Button>
                        )}
                      </div>
                    )}

                    {/* Rating Choices 1 - 5 */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-400 font-bold uppercase tracking-wider font-orbitron">
                        <span>Rate Recall Difficulty</span>
                        <span className="text-zinc-500 text-[10px]">Keys [1] - [5]</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                        {RATING_CONFIG.map(({ rating, label, hint, color }) => (
                          <button
                            key={rating}
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleRatingSubmit(rating)}
                            className={cn(
                              "flex sm:flex-col items-center sm:justify-center justify-between p-2.5 rounded-xl border text-left sm:text-center transition-all active:scale-95 disabled:opacity-50",
                              color
                            )}
                            title={hint}
                          >
                            <span className="text-base font-black font-orbitron">{rating}</span>
                            <span className="text-[10px] font-bold uppercase tracking-tight">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Success Feedback from previous card */}
              {lastResult && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs text-emerald-400">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {lastResult.alreadyApplied
                      ? `Review recorded in ledger. Box level: ${lastResult.newBoxLevel}.`
                      : `Review saved. Box level updated to ${lastResult.newBoxLevel}.`}
                  </span>
                  <span className="font-mono text-zinc-400">
                    Mastery: {Math.round(lastResult.resultingMasteryScore * 100)}%
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 bg-zinc-900/60 backdrop-blur-md flex items-center justify-between text-xs text-zinc-500 font-mono">
          <span>MindScape Leitner v1</span>
          <span>Append-Only Ledger Verified</span>
        </div>
      </SheetContent>
    </Sheet>
  );
}
