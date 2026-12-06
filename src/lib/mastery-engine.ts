/**
 * MindScape Mastery Engine (Phase 6: User Mastery Projection)
 *
 * Implements the derived, eventually consistent, 100% rebuildable user mastery projection.
 *
 * Core Invariants:
 * 1. learning_events is the sole immutable, durable source of truth.
 * 2. user_mastery is an eventually consistent, rebuildable projection.
 * 3. Mastery calculation is strictly deterministic given (events, asOf, algorithmVersion).
 * 4. Stale projection overwrites are rejected via concurrency-safe upsert gating.
 * 5. Full rebuild reconciles and deletes orphaned/stale projection rows.
 * 6. Events with concept_id IS NULL are excluded from concept-level user_mastery.
 * 7. Zero FSRS, zero spaced repetition scheduling, zero embeddings, zero concept edges.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { LearningEventRecord } from './learning-events';

export const ALGORITHM_VERSION = 1;
export const DEFAULT_HALF_LIFE_DAYS = 30.0;
export const DEFAULT_LAMBDA = Math.LN2 / DEFAULT_HALF_LIFE_DAYS; // ~0.0231049 day^-1

export interface UserMasteryRecord {
  id: string;
  userId: string;
  conceptId: string;
  masteryScore: number;
  attemptsCount: number;
  correctCount: number;
  lastAttemptAt: string | null;
  lastRating: number | null;
  algorithmVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface MasteryCalculationOptions {
  asOf: Date;
  algorithmVersion?: number;
  decayHalfLifeDays?: number;
}

export interface MasteryCalculationResult {
  masteryScore: number;
  attemptsCount: number;
  correctCount: number;
  lastAttemptAt: string | null;
  lastRating: number | null;
  algorithmVersion: number;
}

/**
 * Pure deterministic mastery calculation function.
 * Given the same (events, asOf, algorithmVersion), this produces the exact same numerical result.
 * No internal hidden clocks or implicit new Date() calls.
 */
export function calculateMasteryFromEvents(
  events: LearningEventRecord[],
  options: MasteryCalculationOptions
): MasteryCalculationResult {
  if (!options || !(options.asOf instanceof Date) || isNaN(options.asOf.getTime())) {
    throw new Error('calculateMasteryFromEvents requires a valid asOf Date object for strict determinism');
  }

  const asOf = options.asOf;
  const version = options.algorithmVersion || ALGORITHM_VERSION;
  const halfLife = options.decayHalfLifeDays && options.decayHalfLifeDays > 0
    ? options.decayHalfLifeDays
    : DEFAULT_HALF_LIFE_DAYS;
  const lambda = Math.LN2 / halfLife;

  // 1. Filter: strictly prior to asOf, and exclude events with NULL conceptId
  const validEvents = events
    .filter((e) => e.conceptId !== null && e.conceptId !== undefined)
    .filter((e) => new Date(e.createdAt).getTime() <= asOf.getTime())
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  if (validEvents.length === 0) {
    return {
      masteryScore: 0.0,
      attemptsCount: 0,
      correctCount: 0,
      lastAttemptAt: null,
      lastRating: null,
      algorithmVersion: version,
    };
  }

  let totalWeightedScore = 0.0;
  let totalWeight = 0.0;
  let correctCount = 0;
  let lastAttemptAt: string | null = null;
  let lastRating: number | null = null;

  for (const event of validEvents) {
    lastAttemptAt = event.createdAt;
    lastRating = event.rating;

    // 2. Semantic scoring policy:
    let eventScore = 0.0;
    const isQuiz = event.eventType === 'quiz_attempt';

    if (isQuiz) {
      if (event.rating >= 3) {
        correctCount += 1;
        eventScore = 1.0;
      } else {
        eventScore = 0.0;
      }
    } else {
      // Graded recall / Socratic scale
      if (event.rating >= 3) {
        correctCount += 1;
      }
      switch (event.rating) {
        case 5:
          eventScore = 1.00;
          break;
        case 4:
          eventScore = 0.85;
          break;
        case 3:
          eventScore = 0.65;
          break;
        case 2:
          eventScore = 0.30;
          break;
        default:
          eventScore = 0.00;
      }
    }

    // 3. Recency decay weighting:
    const eventTime = new Date(event.createdAt).getTime();
    const deltaDays = Math.max(0, (asOf.getTime() - eventTime) / (1000 * 60 * 60 * 24));
    const weight = Math.exp(-lambda * deltaDays);

    totalWeightedScore += eventScore * weight;
    totalWeight += weight;
  }

  const rawScore = totalWeight > 0 ? totalWeightedScore / totalWeight : 0.0;

  // 4. Volume damping for cold start (attenuated until at least 3 attempts exist):
  const dampingFactor = Math.min(1.0, validEvents.length / 3.0);
  const finalMastery = Math.min(1.0, Math.max(0.0, rawScore * dampingFactor));

  // Round to 4 decimal places for floating-point determinism
  const roundedMastery = Math.round(finalMastery * 10000) / 10000;

  return {
    masteryScore: roundedMastery,
    attemptsCount: validEvents.length,
    correctCount,
    lastAttemptAt,
    lastRating,
    algorithmVersion: version,
  };
}

export interface MasteryExplanation {
  masteryScore: number;
  attemptsCount: number;
  correctCount: number;
  accuracyRate: number;
  confidenceTier: 'unpracticed' | 'novice' | 'developing' | 'competent' | 'mastered';
  retentionHealth: 'fresh' | 'stable' | 'decaying' | 'stale';
  daysSinceLastPractice: number | null;
  volumeDamped: boolean;
  explanationSummary: string;
}

/**
 * Deterministic mastery explanation engine (Layer 4 Phase 3.4).
 * Explains internally why a concept has its current derived mastery score.
 */
export function explainMasteryFromEvents(
  events: LearningEventRecord[],
  options: MasteryCalculationOptions
): MasteryExplanation {
  const mastery = calculateMasteryFromEvents(events, options);
  const asOf = options.asOf;

  const accuracyRate = mastery.attemptsCount > 0
    ? Number((mastery.correctCount / mastery.attemptsCount).toFixed(4))
    : 0.0;

  // Confidence Tier
  let confidenceTier: MasteryExplanation['confidenceTier'] = 'unpracticed';
  if (mastery.attemptsCount === 0) {
    confidenceTier = 'unpracticed';
  } else if (mastery.masteryScore < 0.40) {
    confidenceTier = 'novice';
  } else if (mastery.masteryScore < 0.70) {
    confidenceTier = 'developing';
  } else if (mastery.masteryScore < 0.85) {
    confidenceTier = 'competent';
  } else {
    confidenceTier = 'mastered';
  }

  // Days since last practice & Retention Health
  let daysSinceLastPractice: number | null = null;
  let retentionHealth: MasteryExplanation['retentionHealth'] = 'fresh';

  if (mastery.lastAttemptAt) {
    const elapsedMs = Math.max(0, asOf.getTime() - new Date(mastery.lastAttemptAt).getTime());
    daysSinceLastPractice = Number((elapsedMs / (1000 * 60 * 60 * 24)).toFixed(1));

    if (daysSinceLastPractice < 3) {
      retentionHealth = 'fresh';
    } else if (daysSinceLastPractice < 14) {
      retentionHealth = 'stable';
    } else if (daysSinceLastPractice < 30) {
      retentionHealth = 'decaying';
    } else {
      retentionHealth = 'stale';
    }
  }

  const volumeDamped = mastery.attemptsCount > 0 && mastery.attemptsCount < 3;

  // Deterministic summary string
  let explanationSummary = '';
  if (mastery.attemptsCount === 0) {
    explanationSummary = 'Concept has not yet been practiced.';
  } else if (volumeDamped) {
    explanationSummary = `Preliminary score based on ${mastery.attemptsCount} attempt(s) (${Math.round(accuracyRate * 100)}% accuracy). Score is volume-damped until 3 attempts are completed.`;
  } else {
    const dayText = daysSinceLastPractice !== null && daysSinceLastPractice < 1
      ? 'today'
      : `${Math.round(daysSinceLastPractice || 0)} day(s) ago`;
    explanationSummary = `${confidenceTier.toUpperCase()} mastery (${Math.round(mastery.masteryScore * 100)}%) across ${mastery.attemptsCount} attempts with ${Math.round(accuracyRate * 100)}% accuracy. Last practiced ${dayText} (${retentionHealth}).`;
  }

  return {
    masteryScore: mastery.masteryScore,
    attemptsCount: mastery.attemptsCount,
    correctCount: mastery.correctCount,
    accuracyRate,
    confidenceTier,
    retentionHealth,
    daysSinceLastPractice,
    volumeDamped,
    explanationSummary,
  };
}

/**
 * Projects mastery for a single concept by calling the concurrency-safe database RPC.
 * Best-effort and eventually consistent; never throws uncaught exceptions if offline.
 */
export async function projectConceptMastery(
  supabase: SupabaseClient,
  userId: string,
  conceptId: string,
  asOf?: Date
): Promise<UserMasteryRecord | null> {
  if (!userId || !conceptId || !supabase || typeof supabase.rpc !== 'function') return null;

  try {
    const { data, error } = await supabase.rpc('project_concept_mastery', {
      p_user_id: userId,
      p_concept_id: conceptId,
      p_as_of: asOf ? asOf.toISOString() : undefined,
    });

    if (error) {
      console.warn('[mastery-engine] Failed to project concept mastery:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      userId: data.user_id,
      conceptId: data.concept_id,
      masteryScore: data.mastery_score,
      attemptsCount: data.attempts_count,
      correctCount: data.correct_count,
      lastAttemptAt: data.last_attempt_at,
      lastRating: data.last_rating,
      algorithmVersion: data.algorithm_version,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch (err) {
    console.warn('[mastery-engine] projectConceptMastery RPC error:', err);
    return null;
  }
}

/**
 * Rebuilds all mastery records for a user from authoritative learning_events.
 * Reconciles and deletes stale/orphaned mastery rows where concepts have no active events.
 */
export async function rebuildUserMastery(
  supabase: SupabaseClient,
  userId: string,
  asOf?: Date
): Promise<{ rebuiltCount: number; deletedStaleCount: number }> {
  if (!userId) return { rebuiltCount: 0, deletedStaleCount: 0 };

  const { data, error } = await supabase.rpc('rebuild_all_user_mastery', {
    p_user_id: userId,
    p_as_of: asOf ? asOf.toISOString() : undefined,
  });

  if (error) {
    console.error('[mastery-engine] Failed to rebuild user mastery:', error);
    throw error;
  }

  const result = Array.isArray(data) && data.length > 0 ? data[0] : { rebuilt_count: 0, deleted_stale_count: 0 };

  return {
    rebuiltCount: result.rebuilt_count || 0,
    deletedStaleCount: result.deleted_stale_count || 0,
  };
}

/**
 * Fetches current mastery records for an authenticated user.
 * Read-only query against the derived projection table.
 */
export async function getUserMastery(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    conceptId?: string;
    minScore?: number;
    limit?: number;
  }
): Promise<UserMasteryRecord[]> {
  let query = supabase
    .from('user_mastery')
    .select('*')
    .eq('user_id', userId)
    .order('mastery_score', { ascending: false });

  if (options?.conceptId) {
    query = query.eq('concept_id', options.conceptId);
  }
  if (options?.minScore !== undefined) {
    query = query.gte('mastery_score', options.minScore);
  }
  if (options?.limit && options.limit > 0) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[mastery-engine] Failed to fetch user mastery:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    conceptId: row.concept_id,
    masteryScore: row.mastery_score,
    attemptsCount: row.attempts_count,
    correctCount: row.correct_count,
    lastAttemptAt: row.last_attempt_at,
    lastRating: row.last_rating,
    algorithmVersion: row.algorithm_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}
