/**
 * MindScape Review Engine (Phase 7: Spaced Retrieval Schedule)
 *
 * Implements the derived, eventually consistent, 100% rebuildable review schedule projection.
 *
 * Core Invariants:
 * 1. learning_events is the sole immutable, durable source of truth.
 * 2. review_schedules is a downstream derived projection consuming learning_events & mastery.
 * 3. Schedule calculation is strictly deterministic given (events, asOf, algorithmVersion).
 * 4. Zero-event concepts have NO review_schedules row (no phantom schedules).
 * 5. Failure ALWAYS resets to Box 1 / 1-day interval; high-mastery floor is NEVER applied on failure.
 * 6. High-mastery floor (>= Box 2 / 3 days) applies ONLY after successful outcomes.
 * 7. Mastery for modulation is evaluated over the SAME asOf-bounded events to preserve temporal consistency.
 * 8. Stale projection overwrites are rejected via concurrency-safe upsert gating.
 * 9. Full rebuild reconciles and deletes orphaned/stale schedule rows.
 * 10. FSRS is strictly deferred; algorithmVersion = 1 denotes deterministic Leitner v1.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { LearningEventRecord } from './learning-events';
import { calculateMasteryFromEvents } from './mastery-engine';

export const ALGORITHM_VERSION = 1;

export const LEITNER_BOX_INTERVALS: Record<number, number> = {
  1: 1.0,   // Box 1: Review every 24 Hours
  2: 3.0,   // Box 2: Review every 3 Days
  3: 7.0,   // Box 3: Review every 7 Days
  4: 21.0,  // Box 4: Review every 21 Days
  5: 60.0,  // Box 5: Review every 60 Days
};

export interface ReviewScheduleRecord {
  id: string;
  userId: string;
  conceptId: string;
  boxLevel: number;
  intervalDays: number;
  dueAt: string;
  consecutiveSuccesses: number;
  lastReviewedAt: string;
  scheduledAt: string;
  stability: number | null;
  difficulty: number | null;
  algorithmVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewCalculationOptions {
  asOf: Date;
  algorithmVersion?: number;
}

export interface ReviewCalculationResult {
  boxLevel: number;
  intervalDays: number;
  dueAt: string;
  consecutiveSuccesses: number;
  lastReviewedAt: string;
  algorithmVersion: number;
  masteryScore: number;
}

export interface ReviewQueueItem {
  conceptId: string;
  conceptName: string;
  canonicalKey: string;
  domain: string;
  boxLevel: number;
  intervalDays: number;
  dueAt: string;
  lastReviewedAt: string;
  masteryScore: number;
  isOverdue: boolean;
}

/**
 * Phase 13: Complete Card Review — Result type from the complete_card_review RPC.
 *
 * Contract C16 / Gate N R6 locked return contract:
 * - eventId: UUID of created learning_events row (null if retry absorbed)
 * - alreadyApplied: true if review was absorbed within 60-second duplicate window
 * - resultingMasteryScore: updated mastery score from synchronous projection
 * - newBoxLevel: updated Leitner box level from synchronous projection
 * - eventCreatedAt: server-authoritative timestamp
 */
export interface CompleteCardReviewResult {
  eventId: string | null;
  alreadyApplied: boolean;
  resultingMasteryScore: number;
  newBoxLevel: number;
  eventCreatedAt: string;
}

/**
 * Pure deterministic review schedule calculation.
 * Replays authoritative learning_events chronologically up to asOf.
 * Returns null if the concept has zero eligible events prior to asOf.
 * No internal hidden clocks.
 */
export function calculateScheduleFromEvents(
  events: LearningEventRecord[],
  options: ReviewCalculationOptions
): ReviewCalculationResult | null {
  if (!options || !(options.asOf instanceof Date) || isNaN(options.asOf.getTime())) {
    throw new Error('calculateScheduleFromEvents requires a valid asOf Date object for strict determinism');
  }

  const asOf = options.asOf;
  const version = options.algorithmVersion || ALGORITHM_VERSION;

  // 1. Filter: strictly prior to asOf, and exclude events with NULL conceptId
  const validEvents = events
    .filter((e) => e.conceptId !== null && e.conceptId !== undefined)
    .filter((e) => new Date(e.createdAt).getTime() <= asOf.getTime())
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  // 2. Zero-event concepts have NO review schedule row
  if (validEvents.length === 0) {
    return null;
  }

  let boxLevel = 1;
  let consecutiveSuccesses = 0;
  let lastReviewedAt = validEvents[0].createdAt;
  let lastIsSuccess = false;

  // 3. Chronological replay
  for (const event of validEvents) {
    lastReviewedAt = event.createdAt;
    const isSuccess = event.rating >= 3;
    lastIsSuccess = isSuccess;

    if (isSuccess) {
      consecutiveSuccesses += 1;
      boxLevel = Math.min(5, boxLevel + 1);
    } else {
      // FAILURE ALWAYS resets to Box 1 / 1 day; mastery floor is NEVER applied on failure
      consecutiveSuccesses = 0;
      boxLevel = 1;
    }
  }

  // 4. Compute recency-decayed concept mastery over the SAME bounded event set
  const masteryResult = calculateMasteryFromEvents(validEvents, { asOf, algorithmVersion: version });
  const boundedMasteryScore = masteryResult.masteryScore;

  // 5. High-mastery modulation: ONLY if last outcome was SUCCESS and mastery >= 0.85
  if (lastIsSuccess && boundedMasteryScore >= 0.85) {
    boxLevel = Math.max(2, boxLevel);
  }

  // 6. Map box level to interval days
  const intervalDays = LEITNER_BOX_INTERVALS[boxLevel] || 1.0;

  // 7. Calculate due_at: lastReviewedAt + intervalDays
  const lastTimeMs = new Date(lastReviewedAt).getTime();
  const dueAtMs = lastTimeMs + intervalDays * 86400000;
  const dueAt = new Date(dueAtMs).toISOString();

  return {
    boxLevel,
    intervalDays,
    dueAt,
    consecutiveSuccesses,
    lastReviewedAt,
    algorithmVersion: version,
    masteryScore: boundedMasteryScore,
  };
}

/**
 * Projects review schedule for a single concept by calling the concurrency-safe database RPC.
 * Best-effort and eventually consistent; never throws uncaught exceptions if offline.
 */
export async function projectReviewSchedule(
  supabase: SupabaseClient,
  userId: string,
  conceptId: string,
  asOf?: Date
): Promise<ReviewScheduleRecord | null> {
  if (!userId || !conceptId || !supabase || typeof supabase.rpc !== 'function') return null;

  try {
    const { data, error } = await supabase.rpc('project_review_schedule', {
      p_user_id: userId,
      p_concept_id: conceptId,
      p_as_of: asOf ? asOf.toISOString() : undefined,
    });

    if (error) {
      console.warn('[review-engine] Failed to project review schedule:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      userId: data.user_id,
      conceptId: data.concept_id,
      boxLevel: data.box_level,
      intervalDays: data.interval_days,
      dueAt: data.due_at,
      consecutiveSuccesses: data.consecutive_successes,
      lastReviewedAt: data.last_reviewed_at,
      scheduledAt: data.scheduled_at,
      stability: data.stability,
      difficulty: data.difficulty,
      algorithmVersion: data.algorithm_version,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  } catch (err) {
    console.warn('[review-engine] projectReviewSchedule RPC error:', err);
    return null;
  }
}

/**
 * Rebuilds all review schedules for a user from authoritative learning_events.
 * Reconciles and deletes stale/orphaned schedule rows where concepts have no active events or were deleted.
 */
export async function rebuildUserReviewSchedules(
  supabase: SupabaseClient,
  userId: string,
  asOf?: Date
): Promise<{ rebuiltCount: number; deletedStaleCount: number }> {
  if (!userId || !supabase || typeof supabase.rpc !== 'function') {
    return { rebuiltCount: 0, deletedStaleCount: 0 };
  }

  const { data, error } = await supabase.rpc('rebuild_all_review_schedules', {
    p_user_id: userId,
    p_as_of: asOf ? asOf.toISOString() : undefined,
  });

  if (error) {
    console.error('[review-engine] Failed to rebuild review schedules:', error);
    throw error;
  }

  const result = Array.isArray(data) && data.length > 0 ? data[0] : { rebuilt_count: 0, deleted_stale_count: 0 };

  return {
    rebuiltCount: result.rebuilt_count || 0,
    deletedStaleCount: result.deleted_stale_count || 0,
  };
}

/**
 * Queries the review queue for due or overdue concepts for an authenticated user.
 */
export async function getReviewQueue(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    asOf?: Date;
    limit?: number;
  }
): Promise<ReviewQueueItem[]> {
  if (!userId || !supabase || typeof supabase.rpc !== 'function') return [];

  const { data, error } = await supabase.rpc('get_user_review_queue', {
    p_user_id: userId,
    p_as_of: options?.asOf ? options.asOf.toISOString() : undefined,
    p_limit: options?.limit || 20,
  });

  if (error) {
    console.error('[review-engine] Failed to fetch review queue:', error);
    throw error;
  }

  return (data || []).map((row: any) => ({
    conceptId: row.concept_id,
    conceptName: row.concept_name,
    canonicalKey: row.canonical_key,
    domain: row.domain,
    boxLevel: row.box_level,
    intervalDays: row.interval_days,
    dueAt: row.due_at,
    lastReviewedAt: row.last_reviewed_at,
    masteryScore: row.mastery_score,
    isOverdue: row.is_overdue,
  }));
}

/**
 * Phase 13: Completes a spaced retrieval card review via the atomic RPC.
 *
 * Contract C16: Concept Ownership & Review Eligibility.
 *
 * The RPC enforces:
 * - Caller authorization (service_role OR auth.uid() = p_user_id)
 * - Concept ownership validation
 * - Pre-lock and post-lock due_at eligibility checks (TOCTOU-safe)
 * - Two-key advisory transaction lock for concurrency safety
 * - 60-second retry absorption to prevent duplicate events
 * - Synchronous mastery and review schedule projections
 *
 * @param supabase - Authenticated Supabase client
 * @param userId - The authenticated user's ID
 * @param conceptId - The concept being reviewed
 * @param rating - Review rating (1-5): 1=Again/Failed, 3=Good, 5=Mastered
 * @returns Result with eventId, alreadyApplied, resultingMasteryScore, newBoxLevel, eventCreatedAt
 */
export async function completeCardReview(
  supabase: SupabaseClient,
  userId: string,
  conceptId: string,
  rating: number
): Promise<CompleteCardReviewResult> {
  if (!userId || !conceptId || !supabase || typeof supabase.rpc !== 'function') {
    throw new Error('completeCardReview requires a valid Supabase client, userId, and conceptId');
  }

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('rating must be an integer between 1 and 5');
  }

  const { data, error } = await supabase.rpc('complete_card_review', {
    p_user_id: userId,
    p_concept_id: conceptId,
    p_rating: rating,
  });

  if (error) {
    console.error('[review-engine] complete_card_review RPC error:', error);
    throw new Error(error.message || 'complete_card_review RPC failed');
  }

  // RETURNS TABLE returns an array; take the first (and only) row
  const row = Array.isArray(data) ? data[0] : data;

  if (!row) {
    throw new Error('[review-engine] complete_card_review returned no rows');
  }

  return {
    eventId: row.event_id ?? null,
    alreadyApplied: Boolean(row.already_applied),
    resultingMasteryScore: Number(row.resulting_mastery ?? 0),
    newBoxLevel: Number(row.new_box_level ?? 1),
    eventCreatedAt: row.event_created_at,
  };
}
