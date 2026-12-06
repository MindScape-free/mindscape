/**
 * MindScape Unified Quiz Engine (Phase 3B)
 *
 * Canonical implementation for quiz answer evaluation, scoring,
 * weakness calculation, learning_events telemetry logging, and
 * adaptive map deepening dispatch.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { Quiz, QuizResult } from '@/ai/schemas/quiz-schema';
import { logQuizAttemptEvents } from './learning-events';

export interface WeakSection {
  tag: string;
  score: number;
}

export interface QuizEvaluationInput {
  quiz: Quiz;
  answers: Record<string, string>;
  userId?: string | null;
  mapId?: string | null;
  topic: string;
  existingWeakTags?: string[];
  supabase?: SupabaseClient | null;
  onQuizDeepen?: (weakSections: WeakSection[], quizTopic: string) => void;
  awardXP?: (eventType: any, metadata?: Record<string, any>) => Promise<any>;
}

export interface QuizEvaluationOutput {
  results: QuizResult;
  sessionWeakTags: string[];
  weakSections: WeakSection[];
}

/**
 * Pure evaluation function that scores answers, detects weak areas, and computes accuracy per concept tag.
 */
export function evaluateQuizAnswers(
  quiz: Quiz,
  answers: Record<string, string>,
  existingWeakTags: string[] = []
): { results: QuizResult; sessionWeakTags: string[]; weakSections: WeakSection[] } {
  const results: QuizResult = {
    score: 0,
    totalQuestions: quiz.questions.length,
    correctAnswers: [],
    wrongAnswers: [],
    weakAreas: {},
    strongAreas: []
  };

  const strongAreaTags = new Set<string>();
  const sessionWeakTagsSet = new Set<string>(existingWeakTags);

  quiz.questions.forEach((q) => {
    if (answers[q.id] === q.correctOptionId) {
      results.score++;
      results.correctAnswers.push(q.id);
      strongAreaTags.add(q.conceptTag);
    } else {
      results.wrongAnswers.push(q.id);
      results.weakAreas[q.conceptTag] = (results.weakAreas[q.conceptTag] || 0) + 1;
      sessionWeakTagsSet.add(q.conceptTag);
    }
  });

  results.strongAreas = Array.from(strongAreaTags).filter((tag) => !results.weakAreas[tag]);

  // Concept-level accuracy calculation: questions per tag, not total questions
  const tagQuestionCounts = quiz.questions.reduce((acc: Record<string, number>, q) => {
    acc[q.conceptTag] = (acc[q.conceptTag] || 0) + 1;
    return acc;
  }, {});

  // Weak sections: tags with < 60% accuracy, sorted lowest score first
  const weakSections: WeakSection[] = Object.entries(results.weakAreas)
    .map(([tag, mistakeCount]) => ({
      tag,
      score: Math.round(((tagQuestionCounts[tag] - mistakeCount) / tagQuestionCounts[tag]) * 100)
    }))
    .filter((s) => s.score < 60)
    .sort((a, b) => a.score - b.score);

  return {
    results,
    sessionWeakTags: Array.from(sessionWeakTagsSet),
    weakSections
  };
}

/**
 * Canonical orchestrator for quiz submission.
 * Handles evaluation, telemetry logging to learning_events, and adaptive deepening triggering.
 */
export async function processQuizSubmission(
  input: QuizEvaluationInput
): Promise<QuizEvaluationOutput> {
  const { quiz, answers, userId, mapId, topic, existingWeakTags = [], supabase, onQuizDeepen, awardXP } = input;

  const evaluation = evaluateQuizAnswers(quiz, answers, existingWeakTags);

  // Optional XP award dispatch (safely no-oped if disabled)
  if (awardXP) {
    const scorePct = Math.round((evaluation.results.score / evaluation.results.totalQuestions) * 100);
    awardXP('QUIZ_COMPLETED', { score: evaluation.results.score, total: evaluation.results.totalQuestions })
      .catch((err) => console.error('[QuizEngine] XP dispatch error:', err));
    if (scorePct === 100) {
      awardXP('QUIZ_PERFECT')
        .catch((err) => console.error('[QuizEngine] XP dispatch error:', err));
    } else if (scorePct >= 80) {
      awardXP('QUIZ_BONUS_80')
        .catch((err) => console.error('[QuizEngine] XP dispatch error:', err));
    }
  }

  // Factual ledger telemetry logging to learning_events
  if (userId && supabase && quiz.questions.length > 0) {
    logQuizAttemptEvents(
      supabase,
      userId,
      mapId || null,
      quiz,
      answers
    ).catch((err) => console.error('[QuizEngine] Telemetry logging error:', err));
  }

  // Adaptive map deepening dispatch: triggers expansion of weak knowledge branches
  if (onQuizDeepen && evaluation.weakSections.length > 0) {
    setTimeout(() => onQuizDeepen(evaluation.weakSections, topic), 800);
  }

  return evaluation;
}
