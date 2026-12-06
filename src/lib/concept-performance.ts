/**
 * MindScape Concept Performance Aggregator (Layer 4 Phase 2)
 *
 * Implements factual performance aggregation from append-only learning_events:
 * - Aggregates raw evidence (attempts, successes, failures, ratings, response times)
 * - Pure deterministic aggregation function for offline / memory / test usage
 * - Database RPC helper for production serverless execution
 * - Does NOT alter, update, or invent mastery or review state.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { LearningEventRecord } from './learning-events';

export interface ConceptPerformanceRecord {
  conceptId: string;
  userId?: string;
  attemptsCount: number;
  correctCount: number;
  incorrectCount: number;
  accuracyRate: number;
  avgRating: number;
  latestRating: number | null;
  avgResponseTimeMs: number;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  cognitiveTierDistribution: Record<string, number>;
}

/**
 * Pure deterministic calculation of concept performance from raw learning events.
 * Bounded by asOf timestamp.
 */
export function aggregatePerformanceFromEvents(
  conceptId: string,
  events: LearningEventRecord[],
  asOf?: Date
): ConceptPerformanceRecord {
  if (asOf && (!(asOf instanceof Date) || isNaN(asOf.getTime()))) {
    throw new Error('aggregatePerformanceFromEvents requires a valid asOf Date object for strict determinism');
  }

  // 1. Filter: match conceptId, strictly <= asOf (if provided), and sorted chronologically
  const validEvents = events
    .filter((e) => e.conceptId === conceptId)
    .filter((e) => !asOf || new Date(e.createdAt).getTime() <= asOf.getTime())
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  if (validEvents.length === 0) {
    return {
      conceptId,
      attemptsCount: 0,
      correctCount: 0,
      incorrectCount: 0,
      accuracyRate: 0.0,
      avgRating: 0.0,
      latestRating: null,
      avgResponseTimeMs: 0.0,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      cognitiveTierDistribution: {},
    };
  }

  let totalRating = 0;
  let totalResponseTime = 0;
  let responseTimeCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let lastSuccessAt: string | null = null;
  let lastFailureAt: string | null = null;
  const cognitiveTierDistribution: Record<string, number> = {};

  for (const ev of validEvents) {
    totalRating += ev.rating;

    if (ev.rating >= 3) {
      correctCount++;
      lastSuccessAt = ev.createdAt;
    } else {
      incorrectCount++;
      lastFailureAt = ev.createdAt;
    }

    if (typeof ev.responseTimeMs === 'number' && ev.responseTimeMs >= 0) {
      totalResponseTime += ev.responseTimeMs;
      responseTimeCount++;
    }

    const tier = ev.cognitiveTier || 'unclassified';
    cognitiveTierDistribution[tier] = (cognitiveTierDistribution[tier] || 0) + 1;
  }

  const attemptsCount = validEvents.length;
  const lastEvent = validEvents[validEvents.length - 1];

  return {
    conceptId,
    userId: lastEvent.userId,
    attemptsCount,
    correctCount,
    incorrectCount,
    accuracyRate: Number((correctCount / attemptsCount).toFixed(4)),
    avgRating: Number((totalRating / attemptsCount).toFixed(2)),
    latestRating: lastEvent.rating,
    avgResponseTimeMs: responseTimeCount > 0 ? Number((totalResponseTime / responseTimeCount).toFixed(2)) : 0.0,
    lastAttemptAt: lastEvent.createdAt,
    lastSuccessAt,
    lastFailureAt,
    cognitiveTierDistribution,
  };
}

/**
 * Retrieves the aggregated concept performance from PostgreSQL for the authenticated user.
 */
export async function getUserConceptPerformance(
  supabase: SupabaseClient,
  conceptId: string,
  asOf?: Date
): Promise<ConceptPerformanceRecord | null> {
  const { data, error } = await supabase.rpc('get_user_concept_performance', {
    p_concept_id: conceptId,
    p_as_of: asOf ? asOf.toISOString() : new Date().toISOString(),
  });

  if (error) {
    console.error('[concept-performance] get_user_concept_performance RPC failed:', error);
    throw new Error(error.message || 'Failed to aggregate concept performance');
  }

  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }

  const row = data[0];
  return {
    conceptId: row.concept_id,
    userId: row.user_id,
    attemptsCount: Number(row.attempts_count || 0),
    correctCount: Number(row.correct_count || 0),
    incorrectCount: Number(row.incorrect_count || 0),
    accuracyRate: Number(row.accuracy_rate || 0),
    avgRating: Number(row.avg_rating || 0),
    latestRating: row.latest_rating !== null ? Number(row.latest_rating) : null,
    avgResponseTimeMs: Number(row.avg_response_time_ms || 0),
    lastAttemptAt: row.last_attempt_at,
    lastSuccessAt: row.last_success_at,
    lastFailureAt: row.last_failure_at,
    cognitiveTierDistribution: row.cognitive_tier_distribution || {},
  };
}
