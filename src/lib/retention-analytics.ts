/**
 * MindScape Retention Analytics & Cognitive Velocity Engine (Phase 15)
 *
 * Implements pure, deterministic analytical calculations:
 * - Ebbinghaus Memory Decay Radar using authoritative Phase 6 decay parameters
 * - Bounded Cognitive Velocity metrics over 7d/30d/90d horizons
 * - 14-Day Workload Forecast strictly aggregated from authoritative Phase 7 review_schedules.due_at
 * - Retention efficiency by cognitive tier
 * - Analytical cross-correlation with Phase 11 Knowledge Gaps
 *
 * Core Invariants:
 * 1. Pure deterministic mathematical engine: requires explicit injected asOf (never internal new Date()).
 * 2. Zero persistence: 0 new tables, 0 columns, 0 triggers, 0 migrations.
 * 3. Zero new learning events: read-only analytics, no telemetry pollution in learning_events.
 * 4. Phase 6 decay constant reuse: imports DEFAULT_HALF_LIFE_DAYS and DEFAULT_LAMBDA directly.
 * 5. Phase 7 authority preserved: forecasts due dates as-is; zero simulated Leitner transitions.
 * 6. Phase 11 authority preserved: consumes KnowledgeGap items; does not recreate gap detection.
 * 7. Bounded computation: max 90d history, 14d forecast, top 50 concepts, top 20 domains.
 */

import { DEFAULT_HALF_LIFE_DAYS, DEFAULT_LAMBDA } from '@/lib/mastery-engine';
import { KnowledgeGap, KnowledgeGapType } from '@/lib/learning-paths';

// ==========================================
// Types & Interfaces
// ==========================================

export type TimeHorizon = '7d' | '30d' | '90d';

export type RetentionTier = 'stable' | 'vulnerable' | 'critical' | 'unrated';

export type MasteryTier = 'mastered' | 'competent' | 'developing' | 'novice' | 'unseen';

export interface ConceptInputRecord {
  id: string;
  name: string;
  domain: string;
  createdAt: string;
}

export interface LearningEventInputRecord {
  id: string;
  conceptId: string | null;
  eventType: string;
  rating: number;
  cognitiveTier: string | null;
  createdAt: string;
}

export interface UserMasteryInputRecord {
  conceptId: string;
  masteryScore: number;
  attemptsCount: number;
  correctCount: number;
  lastAttemptAt: string | null;
  lastRating?: number | null;
}

export interface ReviewScheduleInputRecord {
  conceptId: string;
  boxLevel: number;
  intervalDays: number;
  dueAt: string;
  lastReviewedAt?: string | null;
}

export interface ConceptRetentionDetail {
  conceptId: string;
  conceptName: string;
  domain: string;
  masteryScore: number;
  masteryTier: MasteryTier;
  retentionRate: number; // 0.0 - 1.0
  retentionTier: RetentionTier;
  lastAttemptAt: string | null;
  daysSinceLastAttempt: number | null;
  currentBoxLevel: number | null;
  correlatedGapTypes: KnowledgeGapType[];
}

export interface DomainRetentionSummary {
  domain: string;
  totalConcepts: number;
  averageRetentionRate: number;
  stableCount: number;
  vulnerableCount: number;
  criticalCount: number;
}

export interface CognitiveVelocityMetrics {
  timeHorizon: TimeHorizon;
  windowDays: number;
  totalAttempts: number;
  successfulReviews: number;
  reviewAccuracyRate: number; // 0.0 - 1.0
  conceptsActiveInWindow: number;
  conceptsCreatedInWindow: number;
  masteredConceptsActiveInWindow: number;
  currentBoxDistribution: {
    box1: number;
    box2: number;
    box3: number;
    box4: number;
    box5: number;
  };
}

export interface DailyWorkloadForecast {
  dayIndex: number; // 0 to 13
  dateString: string; // YYYY-MM-DD
  dueCount: number;
  isTodayOrOverdue: boolean;
}

export interface TierEfficiencySummary {
  cognitiveTier: string;
  totalEvents: number;
  successfulEvents: number;
  accuracyRate: number;
}

export type GapCorrelationStatus = 'available' | 'unavailable';

export interface GapCorrelationPayload {
  status: GapCorrelationStatus;
  totalGapsCorrelated: number;
  errorMessage?: string;
}

export interface RetentionAnalyticsPayload {
  asOf: string;
  timeHorizon: TimeHorizon;
  domainFilter: string | null;
  overview: {
    totalConcepts: number;
    stableCount: number;
    vulnerableCount: number;
    criticalCount: number;
    unratedCount: number;
    overallAverageRetention: number; // Arithmetic mean of retentionRate across rated concepts
  };
  velocity: CognitiveVelocityMetrics;
  workloadForecast: DailyWorkloadForecast[]; // Exactly 14 items
  tierEfficiency: TierEfficiencySummary[];
  domainSummaries: DomainRetentionSummary[];
  topDecayingConcepts: ConceptRetentionDetail[]; // Top 50 most decayed
  gapCorrelation: GapCorrelationPayload;
}

export interface RetentionAnalyticsInput {
  asOf: Date;
  timeHorizon: TimeHorizon;
  domainFilter?: string | null;
  concepts: ConceptInputRecord[];
  learningEvents: LearningEventInputRecord[];
  userMastery: UserMasteryInputRecord[];
  reviewSchedules: ReviewScheduleInputRecord[];
  knowledgeGaps?: KnowledgeGap[];
  gapCorrelationStatus?: GapCorrelationStatus;
  gapCorrelationError?: string;
}

// Ceilings
export const MAX_TOP_DECAYING_CONCEPTS = 50;
export const MAX_DOMAINS_RETURNED = 20;
export const WORKLOAD_FORECAST_DAYS = 14;

// ==========================================
// Mathematical Engine
// ==========================================

/**
 * Categorizes a numeric mastery score [0, 100] into canonical MasteryTier.
 */
export function categorizeMasteryScore(score: number | null | undefined): MasteryTier {
  if (score === null || score === undefined || score <= 0) return 'unseen';
  if (score >= 80) return 'mastered';
  if (score >= 60) return 'competent';
  if (score >= 30) return 'developing';
  return 'novice';
}

/**
 * Pure Ebbinghaus retention probability calculation.
 * R(t) = e^(-lambda * deltaT)
 * Uses authoritative DEFAULT_LAMBDA from Phase 6.
 */
export function calculateRetentionRate(
  lastAttemptAt: Date | string | null | undefined,
  asOf: Date
): { retentionRate: number; daysSinceLastAttempt: number | null; retentionTier: RetentionTier } {
  if (!lastAttemptAt) {
    return {
      retentionRate: 0.0,
      daysSinceLastAttempt: null,
      retentionTier: 'unrated',
    };
  }

  const attemptDate = typeof lastAttemptAt === 'string' ? new Date(lastAttemptAt) : lastAttemptAt;
  if (isNaN(attemptDate.getTime())) {
    return {
      retentionRate: 0.0,
      daysSinceLastAttempt: null,
      retentionTier: 'unrated',
    };
  }

  const elapsedMs = asOf.getTime() - attemptDate.getTime();
  const deltaDays = Math.max(0, elapsedMs / (1000 * 60 * 60 * 24));
  const rate = Math.exp(-DEFAULT_LAMBDA * deltaDays);
  // Round to 4 decimal places for precision without float noise
  const normalizedRate = Math.round(rate * 10000) / 10000;

  let tier: RetentionTier = 'critical';
  if (normalizedRate >= 0.80) {
    tier = 'stable';
  } else if (normalizedRate >= 0.50) {
    tier = 'vulnerable';
  }

  return {
    retentionRate: normalizedRate,
    daysSinceLastAttempt: Math.round(deltaDays * 10) / 10,
    retentionTier: tier,
  };
}

/**
 * Aggregates authoritative review_schedules.due_at into a 14-day calendar forecast.
 * Preserves Phase 7 authority: zero simulation of future Leitner steps.
 */
export function calculateWorkloadForecast(
  reviewSchedules: ReviewScheduleInputRecord[],
  asOf: Date
): DailyWorkloadForecast[] {
  const forecast: DailyWorkloadForecast[] = [];
  
  // Format YYYY-MM-DD helper based on UTC calendar dates
  const toYmd = (d: Date): string => {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const asOfYmd = toYmd(asOf);

  // Initialize 14 forecast days (Day 0 to Day 13)
  const dayBuckets: { [ymd: string]: number } = {};
  const dayDates: { index: number; ymd: string; isToday: boolean }[] = [];

  for (let i = 0; i < WORKLOAD_FORECAST_DAYS; i++) {
    const targetDate = new Date(asOf.getTime() + i * 24 * 60 * 60 * 1000);
    const ymd = toYmd(targetDate);
    dayBuckets[ymd] = 0;
    dayDates.push({ index: i, ymd, isToday: i === 0 });
  }

  let overdueOrTodayCount = 0;

  for (const schedule of reviewSchedules) {
    if (!schedule.dueAt) continue;
    const dueDate = new Date(schedule.dueAt);
    if (isNaN(dueDate.getTime())) continue;

    const dueYmd = toYmd(dueDate);

    // Overdue or due today
    if (dueDate.getTime() <= asOf.getTime() || dueYmd <= asOfYmd) {
      overdueOrTodayCount++;
    } else if (dayBuckets[dueYmd] !== undefined) {
      dayBuckets[dueYmd]++;
    }
  }

  for (const day of dayDates) {
    forecast.push({
      dayIndex: day.index,
      dateString: day.ymd,
      dueCount: day.isToday ? overdueOrTodayCount : (dayBuckets[day.ymd] || 0),
      isTodayOrOverdue: day.isToday,
    });
  }

  return forecast;
}

/**
 * Calculates cognitive velocity over bounded window [asOf - W days, asOf].
 * Strictly derived from factual learning_events, concepts, and user_mastery.
 */
export function calculateCognitiveVelocity(
  timeHorizon: TimeHorizon,
  learningEvents: LearningEventInputRecord[],
  concepts: ConceptInputRecord[],
  userMastery: UserMasteryInputRecord[],
  reviewSchedules: ReviewScheduleInputRecord[],
  asOf: Date
): CognitiveVelocityMetrics {
  const windowDays = timeHorizon === '7d' ? 7 : timeHorizon === '30d' ? 30 : 90;
  const windowStartMs = asOf.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const asOfMs = asOf.getTime();

  // Filter events in window
  const windowEvents = learningEvents.filter(e => {
    const eventTime = new Date(e.createdAt).getTime();
    return eventTime >= windowStartMs && eventTime <= asOfMs;
  });

  const totalAttempts = windowEvents.length;

  // Review attempts & successes (card_review with rating >= 3)
  const reviewEvents = windowEvents.filter(e => e.eventType === 'card_review');
  const successfulReviews = reviewEvents.filter(e => e.rating >= 3).length;
  const reviewAccuracyRate = reviewEvents.length > 0
    ? Math.round((successfulReviews / reviewEvents.length) * 10000) / 10000
    : 0.0;

  // Distinct concepts active in window (R2-01)
  const activeConceptIds = new Set<string>();
  for (const event of windowEvents) {
    if (event.conceptId) {
      activeConceptIds.add(event.conceptId);
    }
  }
  const conceptsActiveInWindow = activeConceptIds.size;

  // Concepts created in window (R2-01)
  let conceptsCreatedInWindow = 0;
  for (const concept of concepts) {
    const createdTime = new Date(concept.createdAt).getTime();
    if (createdTime >= windowStartMs && createdTime <= asOfMs) {
      conceptsCreatedInWindow++;
    }
  }

  // Currently mastered concepts active in window (R2-02)
  const masteryMap = new Map<string, number>();
  for (const m of userMastery) {
    masteryMap.set(m.conceptId, m.masteryScore);
  }

  let masteredConceptsActiveInWindow = 0;
  for (const conceptId of activeConceptIds) {
    const score = masteryMap.get(conceptId);
    if (score !== undefined && score >= 80) {
      masteredConceptsActiveInWindow++;
    }
  }

  // Snapshot Leitner box distribution from review_schedules
  const boxCounts = { box1: 0, box2: 0, box3: 0, box4: 0, box5: 0 };
  for (const s of reviewSchedules) {
    if (s.boxLevel === 1) boxCounts.box1++;
    else if (s.boxLevel === 2) boxCounts.box2++;
    else if (s.boxLevel === 3) boxCounts.box3++;
    else if (s.boxLevel === 4) boxCounts.box4++;
    else if (s.boxLevel === 5) boxCounts.box5++;
  }

  return {
    timeHorizon,
    windowDays,
    totalAttempts,
    successfulReviews,
    reviewAccuracyRate,
    conceptsActiveInWindow,
    conceptsCreatedInWindow,
    masteredConceptsActiveInWindow,
    currentBoxDistribution: boxCounts,
  };
}

/**
 * Calculates recall efficiency by cognitive tier over bounded window.
 */
export function calculateTierEfficiency(
  learningEvents: LearningEventInputRecord[],
  timeHorizon: TimeHorizon,
  asOf: Date
): TierEfficiencySummary[] {
  const windowDays = timeHorizon === '7d' ? 7 : timeHorizon === '30d' ? 30 : 90;
  const windowStartMs = asOf.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const asOfMs = asOf.getTime();

  const tiers = ['remember', 'understand', 'apply', 'analyze'];
  const stats: { [tier: string]: { total: number; success: number } } = {};
  for (const tier of tiers) {
    stats[tier] = { total: 0, success: 0 };
  }

  for (const e of learningEvents) {
    const eventTime = new Date(e.createdAt).getTime();
    if (eventTime < windowStartMs || eventTime > asOfMs) continue;

    const tier = e.cognitiveTier ? e.cognitiveTier.toLowerCase() : null;
    if (tier && stats[tier]) {
      stats[tier].total++;
      if (e.rating >= 3) {
        stats[tier].success++;
      }
    }
  }

  return tiers.map(tier => {
    const { total, success } = stats[tier];
    return {
      cognitiveTier: tier,
      totalEvents: total,
      successfulEvents: success,
      accuracyRate: total > 0 ? Math.round((success / total) * 10000) / 10000 : 0.0,
    };
  });
}

/**
 * Master pure analytical engine function.
 */
export function calculateRetentionAnalytics(
  input: RetentionAnalyticsInput
): RetentionAnalyticsPayload {
  const {
    asOf,
    timeHorizon,
    domainFilter,
    concepts,
    learningEvents,
    userMastery,
    reviewSchedules,
    knowledgeGaps = [],
  } = input;

  if (!asOf || !(asOf instanceof Date) || isNaN(asOf.getTime())) {
    throw new Error('calculateRetentionAnalytics requires a valid asOf Date object for strict determinism');
  }

  // Filter concepts by domain if specified
  const filteredConcepts = domainFilter && domainFilter.trim().length > 0
    ? concepts.filter(c => c.domain.toLowerCase() === domainFilter.trim().toLowerCase())
    : concepts;

  // Build lookups
  const masteryMap = new Map<string, UserMasteryInputRecord>();
  for (const m of userMastery) {
    masteryMap.set(m.conceptId, m);
  }

  const scheduleMap = new Map<string, ReviewScheduleInputRecord>();
  for (const s of reviewSchedules) {
    scheduleMap.set(s.conceptId, s);
  }

  // Gap lookup by conceptId
  const gapMap = new Map<string, KnowledgeGapType[]>();
  for (const gap of knowledgeGaps) {
    const existing = gapMap.get(gap.conceptId) || [];
    if (!existing.includes(gap.type)) {
      existing.push(gap.type);
    }
    gapMap.set(gap.conceptId, existing);
  }

  // Calculate retention details for all concepts
  const conceptDetails: ConceptRetentionDetail[] = [];
  let stableCount = 0;
  let vulnerableCount = 0;
  let criticalCount = 0;
  let unratedCount = 0;
  let totalRetentionSum = 0;
  let ratedConceptsCount = 0;

  // Domain groupings
  const domainMap = new Map<string, {
    total: number;
    retentionSum: number;
    ratedCount: number;
    stable: number;
    vulnerable: number;
    critical: number;
  }>();

  for (const concept of filteredConcepts) {
    const mastery = masteryMap.get(concept.id);
    const schedule = scheduleMap.get(concept.id);
    const lastAttemptAt = mastery?.lastAttemptAt || schedule?.lastReviewedAt || null;

    const { retentionRate, daysSinceLastAttempt, retentionTier } = calculateRetentionRate(lastAttemptAt, asOf);
    const masteryTier = categorizeMasteryScore(mastery?.masteryScore);

    if (retentionTier === 'stable') stableCount++;
    else if (retentionTier === 'vulnerable') vulnerableCount++;
    else if (retentionTier === 'critical') criticalCount++;
    else if (retentionTier === 'unrated') unratedCount++;

    if (retentionTier !== 'unrated') {
      totalRetentionSum += retentionRate;
      ratedConceptsCount++;
    }

    // Domain stats
    const dom = concept.domain || 'General';
    const domStat = domainMap.get(dom) || {
      total: 0,
      retentionSum: 0,
      ratedCount: 0,
      stable: 0,
      vulnerable: 0,
      critical: 0,
    };
    domStat.total++;
    if (retentionTier === 'stable') domStat.stable++;
    else if (retentionTier === 'vulnerable') domStat.vulnerable++;
    else if (retentionTier === 'critical') domStat.critical++;

    if (retentionTier !== 'unrated') {
      domStat.retentionSum += retentionRate;
      domStat.ratedCount++;
    }
    domainMap.set(dom, domStat);

    conceptDetails.push({
      conceptId: concept.id,
      conceptName: concept.name,
      domain: concept.domain,
      masteryScore: mastery?.masteryScore || 0,
      masteryTier,
      retentionRate,
      retentionTier,
      lastAttemptAt,
      daysSinceLastAttempt,
      currentBoxLevel: schedule?.boxLevel || null,
      correlatedGapTypes: gapMap.get(concept.id) || [],
    });
  }

  // Sort concepts deterministically for top decaying list
  // 1. retentionRate ASC (most decayed first)
  // 2. masteryScore ASC (lowest mastery first)
  // 3. conceptId ASC (lexicographical tie-breaker)
  const sortedDecaying = [...conceptDetails].sort((a, b) => {
    // Put rated before unrated
    if (a.retentionTier === 'unrated' && b.retentionTier !== 'unrated') return 1;
    if (a.retentionTier !== 'unrated' && b.retentionTier === 'unrated') return -1;

    if (a.retentionRate !== b.retentionRate) {
      return a.retentionRate - b.retentionRate;
    }
    if (a.masteryScore !== b.masteryScore) {
      return a.masteryScore - b.masteryScore;
    }
    return a.conceptId.localeCompare(b.conceptId);
  });

  const topDecayingConcepts = sortedDecaying.slice(0, MAX_TOP_DECAYING_CONCEPTS);

  // Compile domain summaries
  const domainSummaries: DomainRetentionSummary[] = [];
  domainMap.forEach((stat, domain) => {
    domainSummaries.push({
      domain,
      totalConcepts: stat.total,
      averageRetentionRate: stat.ratedCount > 0
        ? Math.round((stat.retentionSum / stat.ratedCount) * 10000) / 10000
        : 0.0,
      stableCount: stat.stable,
      vulnerableCount: stat.vulnerable,
      criticalCount: stat.critical,
    });
  });

  // Sort domain summaries by critical count DESC, then domain ASC
  domainSummaries.sort((a, b) => {
    if (b.criticalCount !== a.criticalCount) {
      return b.criticalCount - a.criticalCount;
    }
    return a.domain.localeCompare(b.domain);
  });

  const boundedDomainSummaries = domainSummaries.slice(0, MAX_DOMAINS_RETURNED);

  // Workload forecast
  const relevantSchedules = domainFilter && domainFilter.trim().length > 0
    ? reviewSchedules.filter(s => filteredConcepts.some(c => c.id === s.conceptId))
    : reviewSchedules;
  const workloadForecast = calculateWorkloadForecast(relevantSchedules, asOf);

  // Cognitive velocity
  const velocity = calculateCognitiveVelocity(
    timeHorizon,
    learningEvents,
    filteredConcepts,
    userMastery,
    reviewSchedules,
    asOf
  );

  // Tier efficiency
  const tierEfficiency = calculateTierEfficiency(learningEvents, timeHorizon, asOf);

  // Retention Health %: Arithmetic mean across all rated active concepts
  const overallAverageRetention = ratedConceptsCount > 0
    ? Math.round((totalRetentionSum / ratedConceptsCount) * 10000) / 10000
    : 0.0;

  const gapStatus: GapCorrelationStatus = input.gapCorrelationStatus || 'available';
  const gapCorrelation: GapCorrelationPayload = {
    status: gapStatus,
    totalGapsCorrelated: gapStatus === 'available' ? knowledgeGaps.length : 0,
    errorMessage: input.gapCorrelationError,
  };

  return {
    asOf: asOf.toISOString(),
    timeHorizon,
    domainFilter: domainFilter || null,
    overview: {
      totalConcepts: filteredConcepts.length,
      stableCount,
      vulnerableCount,
      criticalCount,
      unratedCount,
      overallAverageRetention,
    },
    velocity,
    workloadForecast,
    tierEfficiency,
    domainSummaries: boundedDomainSummaries,
    topDecayingConcepts,
    gapCorrelation,
  };
}
