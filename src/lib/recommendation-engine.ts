/**
 * MindScape Learning Recommendation Engine (Layer 4 Phase 5)
 *
 * Implements a pure, deterministic recommendation layer that synthesizes:
 * - Spaced retrieval due dates (from review_schedules)
 * - Derived concept mastery scores (from user_mastery)
 * - Factual performance evidence (from concept performance / learning_events)
 * - Concept prerequisites & relationships (from concept_edges)
 *
 * Core Principles:
 * 1. Strictly deterministic (no random selections, no black-box LLM dependencies).
 * 2. User-isolated: Consumes ONLY authenticated user evidence.
 * 3. Priority Pipeline: Due Reviews > Recent Failures > Weak Foundations > Memory Decay > Advancement > Discovery.
 * 4. Deduplication: One recommendation per conceptId (highest priority suppresses lower).
 * 5. Deterministic tie-breaking: conceptId ASC.
 */

import { UserMasteryRecord } from './mastery-engine';
import { ReviewScheduleRecord } from './review-engine';
import { ConceptPerformanceRecord } from './concept-performance';

export type RecommendationReason =
  | 'due_for_review'
  | 'recently_failed'
  | 'weak_foundation'
  | 'memory_decay'
  | 'ready_for_advancement'
  | 'unpracticed_discovery';

export type RecommendationUrgency = 'high' | 'medium' | 'low';
export type RecommendedActivityType = 'spaced_review' | 'gap_remediation' | 'concept_exploration';

export interface LearningRecommendation {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  priority: number; // 1 = highest urgency
  reason: RecommendationReason;
  urgency: RecommendationUrgency;
  title: string;
  explanation: string;
  recommendedActivity: RecommendedActivityType;
  estimatedMinutes: number;
}

export interface ConceptMetadataInput {
  name: string;
  domain?: string;
  canonicalKey?: string;
}

export interface ConceptEdgeInput {
  sourceConceptId: string;
  targetConceptId: string;
  relationType: string;
}

export interface GenerateRecommendationsInput {
  userId: string;
  masteryRecords?: UserMasteryRecord[];
  reviewSchedules?: ReviewScheduleRecord[];
  performanceRecords?: ConceptPerformanceRecord[];
  conceptMetadata: Record<string, ConceptMetadataInput>;
  conceptEdges?: ConceptEdgeInput[];
  asOf?: Date;
  limit?: number;
}

const DEFAULT_RECOMMENDATION_LIMIT = 10;
const MAX_RECOMMENDATION_LIMIT = 50;

/**
 * Pure deterministic recommendation engine.
 * Generates personalized learning recommendations based on factual evidence.
 */
export function generateLearningRecommendations(
  input: GenerateRecommendationsInput
): LearningRecommendation[] {
  const asOf = input.asOf instanceof Date && !isNaN(input.asOf.getTime())
    ? input.asOf
    : new Date();

  const limit = Math.min(
    Math.max(1, input.limit || DEFAULT_RECOMMENDATION_LIMIT),
    MAX_RECOMMENDATION_LIMIT
  );

  const masteryMap = new Map<string, UserMasteryRecord>();
  for (const m of input.masteryRecords || []) {
    masteryMap.set(m.conceptId, m);
  }

  const scheduleMap = new Map<string, ReviewScheduleRecord>();
  for (const s of input.reviewSchedules || []) {
    scheduleMap.set(s.conceptId, s);
  }

  const performanceMap = new Map<string, ConceptPerformanceRecord>();
  for (const p of input.performanceRecords || []) {
    performanceMap.set(p.conceptId, p);
  }

  // Count prerequisite dependencies (concepts that block other concepts)
  const blockingCountMap = new Map<string, number>();
  for (const edge of input.conceptEdges || []) {
    if (edge.relationType === 'prerequisite_of') {
      const current = blockingCountMap.get(edge.sourceConceptId) || 0;
      blockingCountMap.set(edge.sourceConceptId, current + 1);
    }
  }

  const candidates: LearningRecommendation[] = [];
  const processedConceptIds = new Set<string>();

  // ── Priority 1: Due & Overdue Spaced Reviews ──────────────────────────────
  for (const [conceptId, schedule] of scheduleMap.entries()) {
    const meta = input.conceptMetadata[conceptId] || { name: 'Concept ' + conceptId.slice(0, 8), domain: 'general' };
    const dueTime = new Date(schedule.dueAt).getTime();
    const isDue = dueTime <= asOf.getTime();

    if (isDue) {
      const isOverdue = (asOf.getTime() - dueTime) >= (24 * 60 * 60 * 1000);
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 1,
        reason: 'due_for_review',
        urgency: isOverdue ? 'high' : 'medium',
        title: `Spaced Review: ${meta.name}`,
        explanation: isOverdue
          ? `Review is overdue by ${Math.round((asOf.getTime() - dueTime) / 86400000)} day(s). Reinforce memory retention before decay accelerates.`
          : `Scheduled for spaced retrieval review (Box ${schedule.boxLevel}).`,
        recommendedActivity: 'spaced_review',
        estimatedMinutes: 2,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Priority 2: Recently Failed Concepts ──────────────────────────────────
  for (const [conceptId, meta] of Object.entries(input.conceptMetadata)) {
    if (processedConceptIds.has(conceptId)) continue;

    const perf = performanceMap.get(conceptId);
    const mastery = masteryMap.get(conceptId);

    const isRecentFailure =
      (perf && perf.latestRating !== null && perf.latestRating < 3) ||
      (mastery && mastery.lastRating !== null && mastery.lastRating < 3);

    if (isRecentFailure) {
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 2,
        reason: 'recently_failed',
        urgency: 'high',
        title: `Remediate: ${meta.name}`,
        explanation: 'Last practice attempt was unsuccessful. Clear up misconceptions through targeted practice questions.',
        recommendedActivity: 'gap_remediation',
        estimatedMinutes: 5,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Priority 3: Weak Foundations & Prerequisite Blockers ──────────────────
  for (const [conceptId, meta] of Object.entries(input.conceptMetadata)) {
    if (processedConceptIds.has(conceptId)) continue;

    const mastery = masteryMap.get(conceptId);
    if (!mastery || mastery.attemptsCount === 0) continue;

    if (mastery.masteryScore < 0.40) {
      const blocksCount = blockingCountMap.get(conceptId) || 0;
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 3,
        reason: 'weak_foundation',
        urgency: blocksCount > 0 ? 'high' : 'medium',
        title: blocksCount > 0 ? `Core Blocker: ${meta.name}` : `Strengthen: ${meta.name}`,
        explanation: blocksCount > 0
          ? `Foundational prerequisite blocking ${blocksCount} advanced concept(s). Mastery is at ${Math.round(mastery.masteryScore * 100)}%.`
          : `Mastery score (${Math.round(mastery.masteryScore * 100)}%) is below fluency threshold. Recommended for targeted practice.`,
        recommendedActivity: 'gap_remediation',
        estimatedMinutes: 5,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Priority 4: Memory Decay (Stale Knowledge) ────────────────────────────
  for (const [conceptId, meta] of Object.entries(input.conceptMetadata)) {
    if (processedConceptIds.has(conceptId)) continue;

    const mastery = masteryMap.get(conceptId);
    if (!mastery || !mastery.lastAttemptAt) continue;

    const daysSince = (asOf.getTime() - new Date(mastery.lastAttemptAt).getTime()) / 86400000;
    if (daysSince >= 14 && mastery.masteryScore >= 0.40) {
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 4,
        reason: 'memory_decay',
        urgency: daysSince >= 30 ? 'high' : 'medium',
        title: `Refresh: ${meta.name}`,
        explanation: `Last practiced ${Math.round(daysSince)} days ago. Proactively refresh recall before retention decays further.`,
        recommendedActivity: 'spaced_review',
        estimatedMinutes: 2,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Priority 5: Ready for Advancement / Reinforcement ─────────────────────
  for (const [conceptId, meta] of Object.entries(input.conceptMetadata)) {
    if (processedConceptIds.has(conceptId)) continue;

    const mastery = masteryMap.get(conceptId);
    if (mastery && mastery.masteryScore >= 0.40 && mastery.masteryScore < 0.85) {
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 5,
        reason: 'ready_for_advancement',
        urgency: 'low',
        title: `Advance: ${meta.name}`,
        explanation: `Developing mastery at ${Math.round(mastery.masteryScore * 100)}%. Deepen understanding to reach full proficiency.`,
        recommendedActivity: 'gap_remediation',
        estimatedMinutes: 4,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Priority 6: Unpracticed Discovery ─────────────────────────────────────
  for (const [conceptId, meta] of Object.entries(input.conceptMetadata)) {
    if (processedConceptIds.has(conceptId)) continue;

    const mastery = masteryMap.get(conceptId);
    if (!mastery || mastery.attemptsCount === 0) {
      candidates.push({
        conceptId,
        conceptName: meta.name,
        canonicalKey: meta.canonicalKey || meta.name.toLowerCase().replace(/\s+/g, '-'),
        domain: meta.domain || 'general',
        priority: 6,
        reason: 'unpracticed_discovery',
        urgency: 'low',
        title: `Explore: ${meta.name}`,
        explanation: 'New concept identified in your knowledge map. Start with introductory questions.',
        recommendedActivity: 'concept_exploration',
        estimatedMinutes: 3,
      });
      processedConceptIds.add(conceptId);
    }
  }

  // ── Deterministic Sorting & Bounded Extraction ────────────────────────────
  // Priority: 1 > 2 > 3 > 4 > 5 > 6
  // Tie-breaker: conceptId ASC (lexicographical)
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    const urgencyOrder = { high: 1, medium: 2, low: 3 };
    if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
      return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    }
    return a.conceptId.localeCompare(b.conceptId);
  });

  return candidates.slice(0, limit);
}
