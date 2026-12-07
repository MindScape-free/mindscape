'use server';

import { requireAuth } from '@/lib/require-auth';
import { createClient } from '@/lib/server';
import { rateLimit } from '@/lib/rate-limit';
import { isUUIDv4 } from '@/lib/node-identity';
import {
  generateLearningRecommendations,
  LearningRecommendation,
  GenerateRecommendationsInput,
  ConceptMetadataInput,
  ConceptEdgeInput,
} from '@/lib/recommendation-engine';
import {
  getUserMastery,
  explainMasteryFromEvents,
  UserMasteryRecord,
} from '@/lib/mastery-engine';
import {
  getReviewQueue,
  completeCardReview,
  ReviewScheduleRecord,
  ReviewQueueItem,
  CompleteCardReviewResult,
} from '@/lib/review-engine';
import { getMapConcepts } from '@/lib/concept-engine';
import {
  getLearningEventsForUser,
  LearningEventRecord,
} from '@/lib/learning-events';
import {
  aggregatePerformanceFromEvents,
  ConceptPerformanceRecord,
} from '@/lib/concept-performance';

// ── Types ──────────────────────────────────────────────────────────────────

export interface DailyLearningPlanActionInput {
  timeBudgetMinutes?: number;
  limit?: number;
}

export interface DailyLearningPlanActionResult {
  success: boolean;
  data?: {
    recommendations: LearningRecommendation[];
    timeBudgetMinutes: number;
    totalEstimatedMinutes: number;
    asOf: string;
  };
  error?: string;
  code?: string;
}

export interface ConceptMasteryCardData {
  conceptId: string;
  conceptName: string;
  domain: string;
  canonicalKey: string;

  // Authoritative Mastery State
  masteryScore: number;
  masteryPercentage: number;
  confidenceTier: 'unpracticed' | 'novice' | 'developing' | 'competent' | 'mastered';
  volumeDamped: boolean;

  // Factual Historical Metrics
  attemptsCount: number;
  correctCount: number;
  accuracyRate: number;
  latestRating: number | null;
  avgResponseTimeMs: number;

  // Retention & Spaced Retrieval
  retentionHealth: 'fresh' | 'stable' | 'decaying' | 'stale';
  lastPracticedAt: string | null;
  daysSinceLastPractice: number | null;
  boxLevel: number | null;
  nextReviewDueAt: string | null;
  isDueForReview: boolean;

  // Explainability
  explanationSummary: string;
}

export interface ConceptMasteryCardActionResult {
  success: boolean;
  data?: ConceptMasteryCardData;
  error?: string;
  code?: string;
}

export interface UnifiedReviewQueueActionResult {
  success: boolean;
  data?: ReviewQueueItem[];
  error?: string;
  code?: string;
  totalSchedulesCount?: number;
}


// ── Actions ────────────────────────────────────────────────────────────────

/**
 * Server Action: Compiles the user's authoritative daily learning plan.
 * Synthesizes due reviews, recently failed concepts, weak foundations,
 * memory decay, and discoveries using the pure deterministic recommendation engine.
 */
export async function getDailyLearningPlanAction(
  input?: DailyLearningPlanActionInput
): Promise<DailyLearningPlanActionResult> {
  try {
    const userId = await requireAuth();
    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return { success: false, error: 'Rate limit exceeded. Please try again shortly.', code: 'RATE_LIMIT' };
    }

    const supabase = await createClient();
    const asOf = new Date();

    const rawBudget = input?.timeBudgetMinutes;
    const timeBudgetMinutes = Number.isFinite(rawBudget) && (rawBudget as number) > 0
      ? Math.min(Math.max(5, Math.floor(rawBudget as number)), 180)
      : 25;

    const rawLimit = input?.limit;
    const limit = Number.isFinite(rawLimit) && (rawLimit as number) > 0
      ? Math.min(Math.max(1, Math.floor(rawLimit as number)), 50)
      : 10;

    // 1. Fetch user's mastery projections
    const masteryRecords: UserMasteryRecord[] = await getUserMastery(supabase, userId);

    // 2. Fetch user's review schedules
    const { data: rawSchedules, error: schedErr } = await supabase
      .from('review_schedules')
      .select('*')
      .eq('user_id', userId);

    if (schedErr) {
      console.error('[learning-actions] Failed to fetch review schedules:', schedErr);
      return { success: false, error: 'Failed to load review schedules', code: 'DB_ERROR' };
    }

    const reviewSchedules: ReviewScheduleRecord[] = (rawSchedules || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      conceptId: row.concept_id,
      boxLevel: row.box_level,
      intervalDays: row.interval_days,
      dueAt: row.due_at,
      consecutiveSuccesses: row.consecutive_successes,
      lastReviewedAt: row.last_reviewed_at,
      scheduledAt: row.scheduled_at,
      stability: row.stability ?? null,
      difficulty: row.difficulty ?? null,
      algorithmVersion: row.algorithm_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));

    // 3. Fetch user's learning events for performance aggregation
    const events: LearningEventRecord[] = await getLearningEventsForUser(supabase, userId, { limit: 500 });

    // 4. Collect all concept IDs the user is engaged with (via mastery, schedules, or map_concepts)
    const conceptIdSet = new Set<string>();
    masteryRecords.forEach((m) => conceptIdSet.add(m.conceptId));
    reviewSchedules.forEach((s) => conceptIdSet.add(s.conceptId));

    const { data: userMapConcepts } = await supabase
      .from('map_concepts')
      .select('concept_id')
      .eq('user_id', userId);

    (userMapConcepts || []).forEach((mc: any) => {
      if (mc.concept_id) conceptIdSet.add(mc.concept_id);
    });

    if (conceptIdSet.size === 0) {
      return {
        success: true,
        data: {
          recommendations: [],
          timeBudgetMinutes,
          totalEstimatedMinutes: 0,
          asOf: asOf.toISOString(),
        },
      };
    }

    // 5. Fetch concept metadata for all relevant concepts (global catalog)
    const conceptIds = Array.from(conceptIdSet);
    const { data: conceptsData, error: conceptsErr } = await supabase
      .from('concepts')
      .select('id, name, domain, canonical_key, status')
      .in('id', conceptIds)
      .neq('status', 'deleted');

    if (conceptsErr) {
      console.error('[learning-actions] Failed to fetch concepts:', conceptsErr);
      return { success: false, error: 'Failed to load concepts', code: 'DB_ERROR' };
    }

    const conceptMetadata: Record<string, ConceptMetadataInput> = {};
    for (const c of conceptsData || []) {
      conceptMetadata[c.id] = {
        name: c.name,
        domain: c.domain,
        canonicalKey: c.canonical_key,
      };
    }

    // 6. Aggregate performance records per concept
    const performanceRecords: ConceptPerformanceRecord[] = [];
    for (const cid of conceptIds) {
      const perf = aggregatePerformanceFromEvents(cid, events, asOf);
      if (perf.attemptsCount > 0) {
        performanceRecords.push(perf);
      }
    }

    // 7. Fetch user's concept edges (prerequisite relations)
    const { data: edgesData } = await supabase
      .from('concept_edges')
      .select('source_concept_id, target_concept_id, relation_type')
      .eq('user_id', userId);

    const conceptEdges: ConceptEdgeInput[] = (edgesData || []).map((e: any) => ({
      sourceConceptId: e.source_concept_id,
      targetConceptId: e.target_concept_id,
      relationType: e.relation_type,
    }));

    // 8. Execute pure deterministic recommendation engine
    const recInput: GenerateRecommendationsInput = {
      userId,
      masteryRecords,
      reviewSchedules,
      performanceRecords,
      conceptMetadata,
      conceptEdges,
      asOf,
      limit,
    };

    const allRecommendations = generateLearningRecommendations(recInput);

    // 9. Bounded time admission for daily plan
    let accumulatedMinutes = 0;
    const budgetedRecommendations: LearningRecommendation[] = [];

    for (const rec of allRecommendations) {
      if (accumulatedMinutes + rec.estimatedMinutes <= timeBudgetMinutes || budgetedRecommendations.length === 0) {
        budgetedRecommendations.push(rec);
        accumulatedMinutes += rec.estimatedMinutes;
      }
    }

    return {
      success: true,
      data: {
        recommendations: budgetedRecommendations,
        timeBudgetMinutes,
        totalEstimatedMinutes: accumulatedMinutes,
        asOf: asOf.toISOString(),
      },
    };
  } catch (err: any) {
    console.error('[learning-actions] getDailyLearningPlanAction error:', err);
    return { success: false, error: err?.message || 'Failed to generate learning plan', code: 'INTERNAL_ERROR' };
  }
}

/**
 * Server Action: Fetches the authoritative read-only Concept Mastery Card data.
 * Merges concept metadata, factual performance, derived mastery, review schedule,
 * and deterministic explanation without calculating mastery client-side.
 */
export async function getConceptMasteryCardAction(
  conceptId: string
): Promise<ConceptMasteryCardActionResult> {
  try {
    const userId = await requireAuth();
    if (!conceptId || typeof conceptId !== 'string' || !isUUIDv4(conceptId)) {
      return { success: false, error: 'Invalid concept ID format', code: 'INVALID_ID' };
    }

    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return { success: false, error: 'Rate limit exceeded. Please try again shortly.', code: 'RATE_LIMIT' };
    }

    const supabase = await createClient();
    const asOf = new Date();

    // 1. Fetch global concept identity
    const { data: concept, error: conceptErr } = await supabase
      .from('concepts')
      .select('id, name, domain, canonical_key, status')
      .eq('id', conceptId)
      .neq('status', 'deleted')
      .maybeSingle();

    if (conceptErr || !concept) {
      return { success: false, error: 'Concept not found or deleted', code: 'NOT_FOUND' };
    }

    // 2. Fetch user's mastery projection for this concept
    const { data: masteryRow } = await supabase
      .from('user_mastery')
      .select('*')
      .eq('user_id', userId)
      .eq('concept_id', conceptId)
      .maybeSingle();

    // 3. Fetch user's review schedule for this concept
    const { data: scheduleRow } = await supabase
      .from('review_schedules')
      .select('*')
      .eq('user_id', userId)
      .eq('concept_id', conceptId)
      .maybeSingle();

    // 4. Fetch user's learning events for this concept
    const events: LearningEventRecord[] = await getLearningEventsForUser(supabase, userId, {
      conceptId,
      limit: 100,
    });

    // 5. Generate deterministic explanation and factual performance
    const explanation = explainMasteryFromEvents(events, { asOf });
    const performance = aggregatePerformanceFromEvents(conceptId, events, asOf);

    // Spaced review state
    let boxLevel: number | null = null;
    let nextReviewDueAt: string | null = null;
    let isDueForReview = false;

    if (scheduleRow) {
      boxLevel = scheduleRow.box_level;
      nextReviewDueAt = scheduleRow.due_at;
      isDueForReview = new Date(scheduleRow.due_at).getTime() <= asOf.getTime();
    }

    const masteryScore = masteryRow?.mastery_score ?? explanation.masteryScore;
    const masteryPercentage = Math.round(masteryScore * 100);

    const cardData: ConceptMasteryCardData = {
      conceptId: concept.id,
      conceptName: concept.name,
      domain: concept.domain,
      canonicalKey: concept.canonical_key,

      masteryScore,
      masteryPercentage,
      confidenceTier: explanation.confidenceTier,
      volumeDamped: explanation.volumeDamped,

      attemptsCount: performance.attemptsCount,
      correctCount: performance.correctCount,
      accuracyRate: performance.accuracyRate,
      latestRating: performance.latestRating,
      avgResponseTimeMs: performance.avgResponseTimeMs,

      retentionHealth: explanation.retentionHealth,
      lastPracticedAt: performance.lastAttemptAt,
      daysSinceLastPractice: explanation.daysSinceLastPractice,
      boxLevel,
      nextReviewDueAt,
      isDueForReview,

      explanationSummary: explanation.explanationSummary,
    };

    return {
      success: true,
      data: cardData,
    };
  } catch (err: any) {
    console.error('[learning-actions] getConceptMasteryCardAction error:', err);
    return { success: false, error: err?.message || 'Failed to fetch concept mastery', code: 'INTERNAL_ERROR' };
  }
}

/**
 * Server Action: Fetches the unified review queue for the authenticated user.
 * When `mapId` is provided, restricts the queue and schedule count strictly
 * to concepts linked to that active mind map via `map_concepts`.
 */
export async function getUnifiedReviewQueueAction(
  limit?: number,
  mapId?: string
): Promise<UnifiedReviewQueueActionResult> {
  try {
    const userId = await requireAuth();
    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return { success: false, error: 'Rate limit exceeded. Please try again shortly.', code: 'RATE_LIMIT' };
    }

    const supabase = await createClient();
    const boundedLimit = Number.isFinite(limit) && (limit as number) > 0
      ? Math.min(Math.max(1, Math.floor(limit as number)), 100)
      : 20;

    if (mapId !== undefined) {
      if (
        !mapId ||
        typeof mapId !== 'string' ||
        mapId === 'pending' ||
        mapId.startsWith('share_') ||
        mapId.startsWith('public_')
      ) {
        return { success: true, data: [], totalSchedulesCount: 0 };
      }

      const junctions = await getMapConcepts(supabase, userId, mapId);
      if (!junctions || junctions.length === 0) {
        return { success: true, data: [], totalSchedulesCount: 0 };
      }

      const mapConceptIds = Array.from(new Set(junctions.map((j) => j.conceptId)));

      const { count: totalSchedulesCount, error: countErr } = await supabase
        .from('review_schedules')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .in('concept_id', mapConceptIds);

      if (countErr) {
        console.warn('[learning-actions] Failed to count map-scoped review schedules:', countErr);
      }

      const { data: scheduleRows, error: schedErr } = await supabase
        .from('review_schedules')
        .select('concept_id, box_level, interval_days, due_at, last_reviewed_at')
        .eq('user_id', userId)
        .in('concept_id', mapConceptIds)
        .order('due_at', { ascending: true })
        .limit(boundedLimit);

      if (schedErr) {
        throw schedErr;
      }

      if (!scheduleRows || scheduleRows.length === 0) {
        return {
          success: true,
          data: [],
          totalSchedulesCount: typeof totalSchedulesCount === 'number' ? totalSchedulesCount : 0,
        };
      }

      const scheduledConceptIds = Array.from(new Set(scheduleRows.map((r: any) => r.concept_id)));

      const [{ data: conceptRows }, { data: masteryRows }] = await Promise.all([
        supabase
          .from('concepts')
          .select('id, name, canonical_key, domain, status')
          .in('id', scheduledConceptIds),
        supabase
          .from('user_mastery')
          .select('concept_id, mastery_score')
          .eq('user_id', userId)
          .in('concept_id', scheduledConceptIds),
      ]);

      const conceptById = new Map<string, any>();
      (conceptRows || []).forEach((c: any) => {
        if (c.status !== 'deleted') {
          conceptById.set(c.id, c);
        }
      });

      const masteryByConceptId = new Map<string, number>();
      (masteryRows || []).forEach((m: any) => {
        masteryByConceptId.set(m.concept_id, Number(m.mastery_score) || 0);
      });

      const nowMs = Date.now();
      const scopedQueue: ReviewQueueItem[] = [];
      for (const row of scheduleRows as any[]) {
        const concept = conceptById.get(row.concept_id);
        if (!concept) continue;

        scopedQueue.push({
          conceptId: row.concept_id,
          conceptName: concept.name,
          canonicalKey: concept.canonical_key,
          domain: concept.domain,
          boxLevel: row.box_level,
          intervalDays: row.interval_days,
          dueAt: row.due_at,
          lastReviewedAt: row.last_reviewed_at,
          masteryScore: masteryByConceptId.get(row.concept_id) ?? 0,
          isOverdue: new Date(row.due_at).getTime() <= nowMs,
        });
      }

      return {
        success: true,
        data: scopedQueue,
        totalSchedulesCount: typeof totalSchedulesCount === 'number' ? totalSchedulesCount : scopedQueue.length,
      };
    }

    const queue = await getReviewQueue(supabase, userId, { limit: boundedLimit });

    // Count total review schedules to distinguish new user (0 total) vs caught up (0 due)
    const { count: totalSchedulesCount, error: countErr } = await supabase
      .from('review_schedules')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (countErr) {
      console.warn('[learning-actions] Failed to count total review schedules:', countErr);
    }

    return {
      success: true,
      data: queue,
      totalSchedulesCount: typeof totalSchedulesCount === 'number' ? totalSchedulesCount : queue.length,
    };
  } catch (err: any) {
    console.error('[learning-actions] getUnifiedReviewQueueAction error:', err);
    return { success: false, error: err?.message || 'Failed to fetch review queue', code: 'INTERNAL_ERROR' };
  }
}

export interface CompleteCardReviewActionResult {
  success: boolean;
  data?: CompleteCardReviewResult;
  error?: string;
  code?: string;
}

/**
 * Server Action: Authenticated submission of a card review.
 * Derives userId strictly from the server session and invokes the authoritative RPC.
 */
export async function completeCardReviewAction(
  conceptId: string,
  rating: number,
  _responseTimeMs?: number
): Promise<CompleteCardReviewActionResult> {
  try {
    const userId = await requireAuth();
    if (!conceptId || typeof conceptId !== 'string' || !isUUIDv4(conceptId)) {
      return { success: false, error: 'Invalid concept ID format', code: 'INVALID_ID' };
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { success: false, error: 'Rating must be an integer between 1 and 5', code: 'INVALID_RATING' };
    }

    const rateCheck = await rateLimit(userId, 'default');
    if (!rateCheck.success) {
      return { success: false, error: 'Rate limit exceeded. Please try again shortly.', code: 'RATE_LIMIT' };
    }

    const supabase = await createClient();
    const result = await completeCardReview(supabase, userId, conceptId, rating);

    return {
      success: true,
      data: result,
    };
  } catch (err: any) {
    console.error('[learning-actions] completeCardReviewAction error:', err);
    return { success: false, error: err?.message || 'Failed to complete review', code: 'INTERNAL_ERROR' };
  }
}

export interface VerifyReviewSubmissionActionResult {
  success: boolean;
  committed: boolean;
  latestRating?: number;
  eventId?: string;
  error?: string;
}

/**
 * Server Action: Authoritatively verifies whether a card review was committed
 * to the append-only learning_events ledger. Used to reconcile ambiguous network
 * outcomes without creating duplicate review events or silently changing ratings.
 */
export async function verifyReviewSubmissionAction(
  conceptId: string,
  expectedRating: number,
  submittedAfterIso: string
): Promise<VerifyReviewSubmissionActionResult> {
  try {
    const userId = await requireAuth();
    if (!conceptId || typeof conceptId !== 'string' || !isUUIDv4(conceptId)) {
      return { success: false, committed: false, error: 'Invalid concept ID format' };
    }

    const supabase = await createClient();

    // Guard against client clock skew: bound threshold by server lookback window (65 seconds, matching RPC 60s duplicate absorption)
    const serverNow = Date.now();
    const parsedClientTime = submittedAfterIso ? new Date(submittedAfterIso).getTime() : serverNow - 65_000;
    const safeThresholdTime = Number.isFinite(parsedClientTime) ? Math.min(parsedClientTime, serverNow - 60_000) : serverNow - 65_000;
    const effectiveThresholdIso = new Date(safeThresholdTime).toISOString();

    const { data: event, error: eventErr } = await supabase
      .from('learning_events')
      .select('id, rating, created_at')
      .eq('user_id', userId)
      .eq('concept_id', conceptId)
      .eq('event_type', 'card_review')
      .gte('created_at', effectiveThresholdIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (eventErr) {
      console.error('[learning-actions] verifyReviewSubmissionAction error:', eventErr);
      return { success: false, committed: false, error: 'Failed to verify ledger state' };
    }

    if (event && event.rating === expectedRating) {
      return {
        success: true,
        committed: true,
        latestRating: event.rating,
        eventId: event.id,
      };
    }

    return {
      success: true,
      committed: false,
      latestRating: event?.rating,
    };
  } catch (err: any) {
    console.error('[learning-actions] verifyReviewSubmissionAction catch:', err);
    return { success: false, committed: false, error: err?.message || 'Verification failed' };
  }
}

export interface MapNodeMasteryItem {
  nodeId: string;
  conceptId: string;
  conceptName: string;
  masteryScore: number;
  confidenceTier: 'unpracticed' | 'novice' | 'developing' | 'competent' | 'mastered';
  boxLevel: number | null;
  isDueForReview: boolean;
  needsPractice: boolean;
}

export interface MapMasteryOverlayActionResult {
  success: boolean;
  data?: Record<string, MapNodeMasteryItem>; // Keyed by nodeId
  error?: string;
  code?: string;
}

/**
 * Server Action: Fetches batched mastery and review status for all concept-linked nodes on a map.
 * Enforces NODE != CONCEPT separation and prevents N+1 queries.
 */
export async function getMapMasteryOverlayAction(
  mapId: string
): Promise<MapMasteryOverlayActionResult> {
  try {
    const userId = await requireAuth();
    if (!mapId || typeof mapId !== 'string') {
      return { success: false, error: 'Invalid map ID', code: 'INVALID_ID' };
    }

    const supabase = await createClient();
    const junctions = await getMapConcepts(supabase, userId, mapId);
    if (!junctions || junctions.length === 0) {
      return { success: true, data: {} };
    }

    const conceptIds = Array.from(new Set(junctions.map((j) => j.conceptId)));
    const asOf = new Date();

    // Batch fetch user mastery for these concepts
    const { data: masteryRows } = await supabase
      .from('user_mastery')
      .select('concept_id, mastery_score')
      .eq('user_id', userId)
      .in('concept_id', conceptIds);

    const masteryMap = new Map<string, number>();
    (masteryRows || []).forEach((row: any) => {
      masteryMap.set(row.concept_id, Number(row.mastery_score) || 0);
    });

    // Batch fetch review schedules for these concepts
    const { data: scheduleRows } = await supabase
      .from('review_schedules')
      .select('concept_id, box_level, due_at')
      .eq('user_id', userId)
      .in('concept_id', conceptIds);

    const scheduleMap = new Map<string, { boxLevel: number; dueAt: string }>();
    (scheduleRows || []).forEach((row: any) => {
      scheduleMap.set(row.concept_id, {
        boxLevel: row.box_level,
        dueAt: row.due_at,
      });
    });

    const result: Record<string, MapNodeMasteryItem> = {};
    for (const j of junctions) {
      const score = masteryMap.get(j.conceptId) ?? 0;
      const sched = scheduleMap.get(j.conceptId);
      const isDue = sched ? new Date(sched.dueAt).getTime() <= asOf.getTime() : false;
      const confidenceTier = score >= 0.85 ? 'mastered'
        : score >= 0.65 ? 'competent'
        : score >= 0.40 ? 'developing'
        : score > 0 ? 'novice'
        : 'unpracticed';

      result[j.nodeId] = {
        nodeId: j.nodeId,
        conceptId: j.conceptId,
        conceptName: j.conceptName,
        masteryScore: score,
        confidenceTier,
        boxLevel: sched ? sched.boxLevel : null,
        isDueForReview: isDue,
        needsPractice: score < 0.5 && score > 0,
      };
    }

    return { success: true, data: result };
  } catch (err: any) {
    console.error('[learning-actions] getMapMasteryOverlayAction error:', err);
    return { success: false, error: err?.message || 'Failed to fetch map mastery overlay', code: 'INTERNAL_ERROR' };
  }
}

