/**
 * MindScape Phase 14: Personalized Study Session Orchestrator
 *
 * Core Principles & Invariants (Phase 14 Hard Contract):
 * 1. Pure, deterministic, side-effect-free mathematical engine.
 * 2. Zero database migrations, zero persistent session tables (38/38 schema parity).
 * 3. Client state is disposable and non-authoritative.
 * 4. Priority pipeline: Priority 1 (spaced_review) > Priority 2 (gap_remediation) > Priority 3 (concept_exploration).
 * 5. Deduplication: One conceptId maximum per session. Higher priority suppresses lower priority.
 * 6. Deterministic tie-breaks: conceptId ASC (lexicographical) across all queues.
 * 7. Bounded admission: Greedy admission ensuring Σ estimatedMinutes <= budgetMinutes and activities.length <= 20.
 * 8. Concept exploration is strictly read-only: no events, no mastery updates, no persistence.
 */

import { ReviewQueueItem } from '@/lib/review-engine';
import { KnowledgeGap, KnowledgeGapType } from '@/lib/learning-paths';
import { ConceptGraphNode } from '@/lib/concept-graph';

// ── Activity Types & Constants ─────────────────────────────────────────────
export type StudyActivityType = 'spaced_review' | 'gap_remediation' | 'concept_exploration';

export const DEFAULT_BUDGET_MINUTES = 25;
export const MAX_SESSION_ACTIVITIES = 20;

export const ACTIVITY_DURATION_MINUTES: Record<StudyActivityType, number> = {
  spaced_review: 2,
  gap_remediation: 5,
  concept_exploration: 3,
};

export const GAP_SEVERITY_WEIGHTS: Record<KnowledgeGapType, number> = {
  fragile_knowledge: 4,
  critical_bottleneck: 3,
  memory_decay: 2,
  unconnected_island: 1,
};

// ── Activity Data Models ───────────────────────────────────────────────────
export interface StudyActivity {
  id: string; // Deterministic: `activity-${type}-${conceptId}`
  type: StudyActivityType;
  conceptId: string;
  conceptName: string;
  domain: string;
  estimatedMinutes: number;
  // Specific context
  boxLevel?: number;
  intervalDays?: number;
  gapType?: KnowledgeGapType;
  weakPrerequisiteName?: string;
  currentMasteryScore: number;
}

export interface AssembleSessionInput {
  dueReviews: ReviewQueueItem[];
  knowledgeGaps: KnowledgeGap[];
  recommendedConcepts: ConceptGraphNode[];
  timeBudgetMinutes?: number;
  asOf?: Date;
}

export interface StudySessionPlan {
  sessionId: string; // Transient client UUID
  totalEstimatedMinutes: number;
  activities: StudyActivity[];
  budgetMinutes: number;
  assembledAt: string;
}

export interface CompletedActivitySummary {
  activityId: string;
  conceptId: string;
  conceptName: string;
  type: StudyActivityType;
  status: 'completed' | 'skipped';
  resultingMasteryScore?: number; // From complete_card_review RPC
  newBoxLevel?: number;           // From complete_card_review RPC
  remedialPassed?: boolean;       // From submitRemedialQuizAction
  remedialScore?: number;         // From submitRemedialQuizAction
}

export interface SessionSummaryData {
  totalPlanned: number;
  totalCompleted: number;
  totalSkipped: number;
  cardsReviewed: number;
  remediationsCompleted: number;
  remediationsPassed: number;
  conceptsExplored: number;
  items: CompletedActivitySummary[];
}

/**
 * Pure, deterministic study session queue assembly engine.
 *
 * Ingests authoritative queues and compiles a bounded, deduplicated session queue
 * strictly obeying time constraints and priority hierarchies.
 */
export function assembleStudySession(input: AssembleSessionInput): StudySessionPlan {
  const asOf = input.asOf || new Date();
  const rawBudget = input.timeBudgetMinutes !== undefined ? input.timeBudgetMinutes : DEFAULT_BUDGET_MINUTES;

  // 1. Budget Normalization (Negative, zero, or non-finite budget produces empty activities)
  const budgetMinutes = Number.isFinite(rawBudget) && rawBudget > 0 ? Math.floor(rawBudget) : 0;

  if (budgetMinutes < ACTIVITY_DURATION_MINUTES.spaced_review) {
    return {
      sessionId: `session-${asOf.getTime()}`,
      totalEstimatedMinutes: 0,
      activities: [],
      budgetMinutes,
      assembledAt: asOf.toISOString(),
    };
  }

  const admittedConceptIds = new Set<string>();
  const activities: StudyActivity[] = [];
  let currentTotalMinutes = 0;

  // ── Priority 1: Spaced Reviews ─────────────────────────────────────────────
  // Primary sort: due_at ASC (most overdue first)
  // Deterministic tie-breaker: conceptId ASC
  const sortedReviews = [...(input.dueReviews || [])]
    .filter(r => {
      if (!r.conceptId) return false;
      const dueDate = new Date(r.dueAt);
      return dueDate.getTime() <= asOf.getTime();
    })
    .sort((a, b) => {
      const timeA = new Date(a.dueAt).getTime();
      const timeB = new Date(b.dueAt).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return a.conceptId.localeCompare(b.conceptId);
    });

  const reviewCost = ACTIVITY_DURATION_MINUTES.spaced_review;
  for (const r of sortedReviews) {
    if (activities.length >= MAX_SESSION_ACTIVITIES) break;
    if (admittedConceptIds.has(r.conceptId)) continue;

    if (currentTotalMinutes + reviewCost <= budgetMinutes) {
      admittedConceptIds.add(r.conceptId);
      currentTotalMinutes += reviewCost;
      activities.push({
        id: `activity-spaced_review-${r.conceptId}`,
        type: 'spaced_review',
        conceptId: r.conceptId,
        conceptName: r.conceptName || 'Untitled Concept',
        domain: r.domain || 'General',
        estimatedMinutes: reviewCost,
        boxLevel: r.boxLevel,
        intervalDays: r.intervalDays,
        currentMasteryScore: r.masteryScore ?? 0,
      });
    }
  }

  // ── Priority 2: Gap Remediation ───────────────────────────────────────────
  // Primary sort: severity DESC (fragile > bottleneck > decay > island)
  // Deterministic tie-breaker: conceptId ASC
  const sortedGaps = [...(input.knowledgeGaps || [])]
    .filter(g => Boolean(g.conceptId))
    .sort((a, b) => {
      const weightA = GAP_SEVERITY_WEIGHTS[a.type] ?? 0;
      const weightB = GAP_SEVERITY_WEIGHTS[b.type] ?? 0;
      if (weightA !== weightB) return weightB - weightA;
      return a.conceptId.localeCompare(b.conceptId);
    });

  const gapCost = ACTIVITY_DURATION_MINUTES.gap_remediation;
  for (const g of sortedGaps) {
    if (activities.length >= MAX_SESSION_ACTIVITIES) break;
    if (admittedConceptIds.has(g.conceptId)) continue;

    if (currentTotalMinutes + gapCost <= budgetMinutes) {
      admittedConceptIds.add(g.conceptId);
      currentTotalMinutes += gapCost;
      activities.push({
        id: `activity-gap_remediation-${g.conceptId}`,
        type: 'gap_remediation',
        conceptId: g.conceptId,
        conceptName: g.conceptName || 'Untitled Concept',
        domain: g.domain || 'General',
        estimatedMinutes: gapCost,
        gapType: g.type,
        weakPrerequisiteName: g.relatedConceptName,
        currentMasteryScore: g.masteryScore ?? 0,
      });
    }
  }

  // ── Priority 3: Concept Exploration (Strictly Read-Only) ──────────────────
  // Candidates: masteryScore < 0.80, no active gap, not due for review
  // Primary sort: canonicalKey or id ASC
  // Deterministic tie-breaker: conceptId ASC
  const activeGapConceptIds = new Set((input.knowledgeGaps || []).map(g => g.conceptId));
  const dueReviewConceptIds = new Set((input.dueReviews || []).map(r => r.conceptId));

  const sortedExplorations = [...(input.recommendedConcepts || [])]
    .filter(c => {
      if (!c.id) return false;
      const score = c.masteryScore ?? 0;
      return score < 0.80 && !activeGapConceptIds.has(c.id) && !dueReviewConceptIds.has(c.id);
    })
    .sort((a, b) => {
      return a.id.localeCompare(b.id);
    });

  const explorationCost = ACTIVITY_DURATION_MINUTES.concept_exploration;
  for (const c of sortedExplorations) {
    if (activities.length >= MAX_SESSION_ACTIVITIES) break;
    if (admittedConceptIds.has(c.id)) continue;

    if (currentTotalMinutes + explorationCost <= budgetMinutes) {
      admittedConceptIds.add(c.id);
      currentTotalMinutes += explorationCost;
      activities.push({
        id: `activity-concept_exploration-${c.id}`,
        type: 'concept_exploration',
        conceptId: c.id,
        conceptName: c.name || 'Untitled Concept',
        domain: c.domain || 'General',
        estimatedMinutes: explorationCost,
        currentMasteryScore: c.masteryScore ?? 0,
      });
    }
  }

  return {
    sessionId: `session-${asOf.getTime()}`,
    totalEstimatedMinutes: currentTotalMinutes,
    activities,
    budgetMinutes,
    assembledAt: asOf.toISOString(),
  };
}
