import {
  categorizeMasteryScore,
  calculateRetentionRate,
  calculateWorkloadForecast,
  calculateCognitiveVelocity,
  calculateTierEfficiency,
  calculateRetentionAnalytics,
  RetentionAnalyticsInput,
  ConceptInputRecord,
  LearningEventInputRecord,
  UserMasteryInputRecord,
  ReviewScheduleInputRecord,
  MAX_TOP_DECAYING_CONCEPTS,
  MAX_DOMAINS_RETURNED,
} from '@/lib/retention-analytics';
import { DEFAULT_LAMBDA, DEFAULT_HALF_LIFE_DAYS } from '@/lib/mastery-engine';
import { KnowledgeGap } from '@/lib/learning-paths';

describe('Phase 15: Retention Analytics Engine', () => {
  const fixedAsOf = new Date('2026-09-19T12:00:00.000Z');

  describe('1. categorizeMasteryScore', () => {
    test('categorizes null, undefined, or <= 0 as unseen', () => {
      expect(categorizeMasteryScore(null)).toBe('unseen');
      expect(categorizeMasteryScore(undefined)).toBe('unseen');
      expect(categorizeMasteryScore(0)).toBe('unseen');
      expect(categorizeMasteryScore(-5)).toBe('unseen');
    });

    test('categorizes 1..29 as novice', () => {
      expect(categorizeMasteryScore(1)).toBe('novice');
      expect(categorizeMasteryScore(29)).toBe('novice');
    });

    test('categorizes 30..59 as developing', () => {
      expect(categorizeMasteryScore(30)).toBe('developing');
      expect(categorizeMasteryScore(59.9)).toBe('developing');
    });

    test('categorizes 60..79 as competent', () => {
      expect(categorizeMasteryScore(60)).toBe('competent');
      expect(categorizeMasteryScore(79.9)).toBe('competent');
    });

    test('categorizes >= 80 as mastered', () => {
      expect(categorizeMasteryScore(80)).toBe('mastered');
      expect(categorizeMasteryScore(100)).toBe('mastered');
    });
  });

  describe('2. calculateRetentionRate', () => {
    test('returns 1.0 and stable tier when elapsed time is 0 (just reviewed)', () => {
      const result = calculateRetentionRate(fixedAsOf, fixedAsOf);
      expect(result.retentionRate).toBe(1.0);
      expect(result.daysSinceLastAttempt).toBe(0);
      expect(result.retentionTier).toBe('stable');
    });

    test('returns exact 0.50 at half-life (30 days elapsed) matching Phase 6 decay parameter', () => {
      const thirtyDaysPrior = new Date(fixedAsOf.getTime() - 30 * 24 * 60 * 60 * 1000);
      const result = calculateRetentionRate(thirtyDaysPrior, fixedAsOf);

      // exp(-ln(2)/30 * 30) = exp(-ln(2)) = 0.5
      expect(result.retentionRate).toBe(0.5);
      expect(result.daysSinceLastAttempt).toBe(30);
      expect(result.retentionTier).toBe('vulnerable');
    });

    test('returns 0.25 at two half-lives (60 days elapsed) with critical tier', () => {
      const sixtyDaysPrior = new Date(fixedAsOf.getTime() - 60 * 24 * 60 * 60 * 1000);
      const result = calculateRetentionRate(sixtyDaysPrior, fixedAsOf);

      expect(result.retentionRate).toBe(0.25);
      expect(result.daysSinceLastAttempt).toBe(60);
      expect(result.retentionTier).toBe('critical');
    });

    test('returns stable tier for retention rate >= 0.80', () => {
      // 5 days elapsed: exp(-0.0231049 * 5) = 0.8909
      const fiveDaysPrior = new Date(fixedAsOf.getTime() - 5 * 24 * 60 * 60 * 1000);
      const result = calculateRetentionRate(fiveDaysPrior, fixedAsOf);

      expect(result.retentionRate).toBeGreaterThanOrEqual(0.80);
      expect(result.retentionTier).toBe('stable');
    });

    test('returns unrated with 0.0 retention for null, undefined, or invalid date', () => {
      const nullRes = calculateRetentionRate(null, fixedAsOf);
      expect(nullRes.retentionRate).toBe(0.0);
      expect(nullRes.daysSinceLastAttempt).toBeNull();
      expect(nullRes.retentionTier).toBe('unrated');

      const invalidRes = calculateRetentionRate('not-a-date', fixedAsOf);
      expect(invalidRes.retentionRate).toBe(0.0);
      expect(invalidRes.retentionTier).toBe('unrated');
    });

    test('clamps future dates (negative elapsed time) to deltaT = 0', () => {
      const futureDate = new Date(fixedAsOf.getTime() + 10 * 24 * 60 * 60 * 1000);
      const result = calculateRetentionRate(futureDate, fixedAsOf);
      expect(result.retentionRate).toBe(1.0);
      expect(result.daysSinceLastAttempt).toBe(0);
      expect(result.retentionTier).toBe('stable');
    });
  });

  describe('3. calculateWorkloadForecast', () => {
    test('generates exactly 14 forecast days (Day 0 to Day 13)', () => {
      const forecast = calculateWorkloadForecast([], fixedAsOf);
      expect(forecast).toHaveLength(14);
      expect(forecast[0].dayIndex).toBe(0);
      expect(forecast[0].isTodayOrOverdue).toBe(true);
      expect(forecast[13].dayIndex).toBe(13);
      expect(forecast[13].isTodayOrOverdue).toBe(false);
    });

    test('aggregates overdue cards and cards due today into Day 0', () => {
      const schedules: ReviewScheduleInputRecord[] = [
        {
          conceptId: 'c1',
          boxLevel: 1,
          intervalDays: 1,
          dueAt: new Date(fixedAsOf.getTime() - 48 * 60 * 60 * 1000).toISOString(), // 2 days overdue
        },
        {
          conceptId: 'c2',
          boxLevel: 2,
          intervalDays: 3,
          dueAt: new Date(fixedAsOf.getTime() - 2 * 60 * 60 * 1000).toISOString(), // 2 hours overdue
        },
        {
          conceptId: 'c3',
          boxLevel: 1,
          intervalDays: 1,
          dueAt: fixedAsOf.toISOString(), // due right now
        },
      ];

      const forecast = calculateWorkloadForecast(schedules, fixedAsOf);
      expect(forecast[0].dueCount).toBe(3);
    });

    test('places future scheduled cards in their respective days and ignores beyond Day 13', () => {
      const schedules: ReviewScheduleInputRecord[] = [
        {
          conceptId: 'c-day1',
          boxLevel: 1,
          intervalDays: 1,
          dueAt: new Date(fixedAsOf.getTime() + 1 * 24 * 60 * 60 * 1000).toISOString(),
        },
        {
          conceptId: 'c-day3',
          boxLevel: 2,
          intervalDays: 3,
          dueAt: new Date(fixedAsOf.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        },
        {
          conceptId: 'c-day3-b',
          boxLevel: 2,
          intervalDays: 3,
          dueAt: new Date(fixedAsOf.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        },
        {
          conceptId: 'c-far-future',
          boxLevel: 5,
          intervalDays: 60,
          dueAt: new Date(fixedAsOf.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(), // Day 30 (out of bounds)
        },
      ];

      const forecast = calculateWorkloadForecast(schedules, fixedAsOf);
      expect(forecast[1].dueCount).toBe(1);
      expect(forecast[3].dueCount).toBe(2);

      // Verify far future is not counted in 14-day total
      const total14Days = forecast.reduce((sum, d) => sum + d.dueCount, 0);
      expect(total14Days).toBe(3);
    });
  });

  describe('4. calculateCognitiveVelocity', () => {
    const concepts: ConceptInputRecord[] = [
      { id: 'c1', name: 'Concept 1', domain: 'Math', createdAt: new Date(fixedAsOf.getTime() - 5 * 86400000).toISOString() },
      { id: 'c2', name: 'Concept 2', domain: 'Math', createdAt: new Date(fixedAsOf.getTime() - 20 * 86400000).toISOString() },
      { id: 'c3', name: 'Concept 3', domain: 'Physics', createdAt: new Date(fixedAsOf.getTime() - 50 * 86400000).toISOString() },
    ];

    const userMastery: UserMasteryInputRecord[] = [
      { conceptId: 'c1', masteryScore: 85, attemptsCount: 10, correctCount: 9, lastAttemptAt: fixedAsOf.toISOString() },
      { conceptId: 'c2', masteryScore: 50, attemptsCount: 5, correctCount: 3, lastAttemptAt: fixedAsOf.toISOString() },
      { conceptId: 'c3', masteryScore: 90, attemptsCount: 15, correctCount: 14, lastAttemptAt: null },
    ];

    const reviewSchedules: ReviewScheduleInputRecord[] = [
      { conceptId: 'c1', boxLevel: 4, intervalDays: 21, dueAt: fixedAsOf.toISOString() },
      { conceptId: 'c2', boxLevel: 2, intervalDays: 3, dueAt: fixedAsOf.toISOString() },
      { conceptId: 'c3', boxLevel: 5, intervalDays: 60, dueAt: fixedAsOf.toISOString() },
    ];

    test('calculates 7d velocity metrics accurately', () => {
      const events: LearningEventInputRecord[] = [
        {
          id: 'e1',
          conceptId: 'c1',
          eventType: 'card_review',
          rating: 4,
          cognitiveTier: 'remember',
          createdAt: new Date(fixedAsOf.getTime() - 2 * 86400000).toISOString(),
        },
        {
          id: 'e2',
          conceptId: 'c1',
          eventType: 'card_review',
          rating: 2, // failed
          cognitiveTier: 'understand',
          createdAt: new Date(fixedAsOf.getTime() - 3 * 86400000).toISOString(),
        },
        {
          id: 'e3',
          conceptId: 'c2',
          eventType: 'quiz_attempt',
          rating: 5,
          cognitiveTier: 'apply',
          createdAt: new Date(fixedAsOf.getTime() - 4 * 86400000).toISOString(),
        },
        // Outside 7d window (15 days ago)
        {
          id: 'e4',
          conceptId: 'c3',
          eventType: 'card_review',
          rating: 5,
          cognitiveTier: 'remember',
          createdAt: new Date(fixedAsOf.getTime() - 15 * 86400000).toISOString(),
        },
      ];

      const velocity = calculateCognitiveVelocity('7d', events, concepts, userMastery, reviewSchedules, fixedAsOf);

      expect(velocity.timeHorizon).toBe('7d');
      expect(velocity.windowDays).toBe(7);
      expect(velocity.totalAttempts).toBe(3); // e1, e2, e3
      expect(velocity.successfulReviews).toBe(1); // e1 (card_review with rating 4)
      expect(velocity.reviewAccuracyRate).toBe(0.5); // 1 success out of 2 card_reviews
      expect(velocity.conceptsActiveInWindow).toBe(2); // c1, c2
      expect(velocity.conceptsCreatedInWindow).toBe(1); // only c1 created 5 days ago (within 7d)
      expect(velocity.masteredConceptsActiveInWindow).toBe(1); // only c1 has mastery >= 80 (85) and was active
      expect(velocity.currentBoxDistribution).toEqual({
        box1: 0,
        box2: 1,
        box3: 0,
        box4: 1,
        box5: 1,
      });
    });

    test('calculates 90d velocity window correctly', () => {
      const events: LearningEventInputRecord[] = [
        { id: 'e1', conceptId: 'c3', eventType: 'card_review', rating: 5, cognitiveTier: 'remember', createdAt: new Date(fixedAsOf.getTime() - 45 * 86400000).toISOString() },
        { id: 'e2', conceptId: 'c3', eventType: 'card_review', rating: 2, cognitiveTier: 'remember', createdAt: new Date(fixedAsOf.getTime() - 85 * 86400000).toISOString() },
        { id: 'e3', conceptId: 'c3', eventType: 'card_review', rating: 5, cognitiveTier: 'remember', createdAt: new Date(fixedAsOf.getTime() - 100 * 86400000).toISOString() }, // > 90d (excluded)
      ];

      const velocity = calculateCognitiveVelocity('90d', events, concepts, userMastery, reviewSchedules, fixedAsOf);
      expect(velocity.windowDays).toBe(90);
      expect(velocity.totalAttempts).toBe(2); // e1, e2
      expect(velocity.successfulReviews).toBe(1); // e1
      expect(velocity.reviewAccuracyRate).toBe(0.5);
    });

    test('handles 0 review events gracefully with 0.0 accuracy rate', () => {
      const velocity = calculateCognitiveVelocity('30d', [], concepts, userMastery, reviewSchedules, fixedAsOf);
      expect(velocity.totalAttempts).toBe(0);
      expect(velocity.successfulReviews).toBe(0);
      expect(velocity.reviewAccuracyRate).toBe(0.0);
      expect(velocity.conceptsActiveInWindow).toBe(0);
    });
  });

  describe('5. calculateTierEfficiency', () => {
    test('computes accuracy by cognitive tier correctly', () => {
      const events: LearningEventInputRecord[] = [
        { id: 'e1', conceptId: 'c1', eventType: 'card_review', rating: 4, cognitiveTier: 'remember', createdAt: fixedAsOf.toISOString() },
        { id: 'e2', conceptId: 'c1', eventType: 'card_review', rating: 2, cognitiveTier: 'remember', createdAt: fixedAsOf.toISOString() },
        { id: 'e3', conceptId: 'c1', eventType: 'quiz_attempt', rating: 5, cognitiveTier: 'apply', createdAt: fixedAsOf.toISOString() },
      ];

      const efficiency = calculateTierEfficiency(events, '7d', fixedAsOf);
      const rememberTier = efficiency.find(t => t.cognitiveTier === 'remember');
      const applyTier = efficiency.find(t => t.cognitiveTier === 'apply');
      const understandTier = efficiency.find(t => t.cognitiveTier === 'understand');

      expect(rememberTier?.totalEvents).toBe(2);
      expect(rememberTier?.successfulEvents).toBe(1);
      expect(rememberTier?.accuracyRate).toBe(0.5);

      expect(applyTier?.totalEvents).toBe(1);
      expect(applyTier?.successfulEvents).toBe(1);
      expect(applyTier?.accuracyRate).toBe(1.0);

      expect(understandTier?.totalEvents).toBe(0);
      expect(understandTier?.accuracyRate).toBe(0.0);
    });
  });

  describe('6. calculateRetentionAnalytics (Master Orchestrator)', () => {
    const concepts: ConceptInputRecord[] = [
      { id: 'c-alpha', name: 'Alpha', domain: 'Biology', createdAt: new Date(fixedAsOf.getTime() - 10 * 86400000).toISOString() },
      { id: 'c-beta', name: 'Beta', domain: 'Biology', createdAt: new Date(fixedAsOf.getTime() - 40 * 86400000).toISOString() },
      { id: 'c-gamma', name: 'Gamma', domain: 'Chemistry', createdAt: new Date(fixedAsOf.getTime() - 80 * 86400000).toISOString() },
      { id: 'c-delta', name: 'Delta', domain: 'Chemistry', createdAt: new Date(fixedAsOf.getTime() - 5 * 86400000).toISOString() },
    ];

    const userMastery: UserMasteryInputRecord[] = [
      { conceptId: 'c-alpha', masteryScore: 90, attemptsCount: 5, correctCount: 5, lastAttemptAt: new Date(fixedAsOf.getTime() - 1 * 86400000).toISOString() },
      { conceptId: 'c-beta', masteryScore: 65, attemptsCount: 8, correctCount: 6, lastAttemptAt: new Date(fixedAsOf.getTime() - 35 * 86400000).toISOString() },
      { conceptId: 'c-gamma', masteryScore: 30, attemptsCount: 4, correctCount: 2, lastAttemptAt: new Date(fixedAsOf.getTime() - 70 * 86400000).toISOString() },
      // c-delta has no mastery row (unseen)
    ];

    const reviewSchedules: ReviewScheduleInputRecord[] = [
      { conceptId: 'c-alpha', boxLevel: 4, intervalDays: 21, dueAt: new Date(fixedAsOf.getTime() + 10 * 86400000).toISOString() },
      { conceptId: 'c-beta', boxLevel: 2, intervalDays: 3, dueAt: new Date(fixedAsOf.getTime() - 1 * 86400000).toISOString() }, // overdue
      { conceptId: 'c-gamma', boxLevel: 1, intervalDays: 1, dueAt: new Date(fixedAsOf.getTime() - 5 * 86400000).toISOString() }, // overdue
    ];

    const knowledgeGaps: KnowledgeGap[] = [
      {
        id: 'gap-1',
        type: 'memory_decay',
        conceptId: 'c-gamma',
        conceptName: 'Gamma',
        domain: 'Chemistry',
        masteryScore: 30,
        severity: 'high',
        description: 'Decay risk',
        suggestedAction: 'Review',
      },
    ];

    test('throws error if asOf is missing or invalid', () => {
      expect(() => {
        calculateRetentionAnalytics({
          asOf: null as any,
          timeHorizon: '30d',
          concepts: [],
          learningEvents: [],
          userMastery: [],
          reviewSchedules: [],
        });
      }).toThrow('calculateRetentionAnalytics requires a valid asOf Date object');
    });

    test('calculates correct overview counts and average retention', () => {
      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        concepts,
        learningEvents: [],
        userMastery,
        reviewSchedules,
        knowledgeGaps,
      });

      expect(payload.overview.totalConcepts).toBe(4);
      expect(payload.overview.unratedCount).toBe(1);
      expect(payload.overview.stableCount).toBe(1);
      expect(payload.overview.criticalCount).toBe(2);
      expect(payload.overview.overallAverageRetention).toBeGreaterThan(0);
    });

    test('sorts top decaying concepts with deterministic tie-breaking', () => {
      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        concepts,
        learningEvents: [],
        userMastery,
        reviewSchedules,
        knowledgeGaps,
      });

      const top = payload.topDecayingConcepts;
      expect(top).toHaveLength(4);

      // Rated concepts should precede unrated
      expect(top[0].conceptId).toBe('c-gamma'); // most decayed rated concept
      expect(top[1].conceptId).toBe('c-beta');
      expect(top[2].conceptId).toBe('c-alpha');
      expect(top[3].conceptId).toBe('c-delta'); // unrated concept at the end

      // Check Phase 11 gap correlation on c-gamma
      expect(top[0].correlatedGapTypes).toContain('memory_decay');
    });

    test('applies domainFilter strictly when requested', () => {
      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        domainFilter: 'Biology',
        concepts,
        learningEvents: [],
        userMastery,
        reviewSchedules,
        knowledgeGaps,
      });

      expect(payload.domainFilter).toBe('Biology');
      expect(payload.overview.totalConcepts).toBe(2); // Alpha, Beta
      expect(payload.topDecayingConcepts.every(c => c.domain === 'Biology')).toBe(true);
    });

    test('generates bounded domain summaries sorted by critical count', () => {
      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        concepts,
        learningEvents: [],
        userMastery,
        reviewSchedules,
        knowledgeGaps,
      });

      expect(payload.domainSummaries).toHaveLength(2);
      expect(payload.domainSummaries[0].criticalCount).toBeGreaterThanOrEqual(
        payload.domainSummaries[1].criticalCount
      );
    });

    test('enforces topDecayingConcepts ceiling at MAX_TOP_DECAYING_CONCEPTS (50)', () => {
      // Generate 75 dummy concepts
      const manyConcepts: ConceptInputRecord[] = [];
      const manyMastery: UserMasteryInputRecord[] = [];
      for (let i = 0; i < 75; i++) {
        const id = `concept-${i}`;
        manyConcepts.push({ id, name: `Concept ${i}`, domain: 'Bulk', createdAt: fixedAsOf.toISOString() });
        manyMastery.push({ conceptId: id, masteryScore: 50, attemptsCount: 1, correctCount: 1, lastAttemptAt: new Date(fixedAsOf.getTime() - i * 86400000).toISOString() });
      }

      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        concepts: manyConcepts,
        learningEvents: [],
        userMastery: manyMastery,
        reviewSchedules: [],
      });

      expect(payload.topDecayingConcepts).toHaveLength(MAX_TOP_DECAYING_CONCEPTS);
      expect(payload.topDecayingConcepts.length).toBe(50);
    });

    test('enforces domainSummaries ceiling at MAX_DOMAINS_RETURNED (20)', () => {
      // Generate 25 domains
      const manyConcepts: ConceptInputRecord[] = [];
      for (let i = 0; i < 25; i++) {
        manyConcepts.push({
          id: `c-dom-${i}`,
          name: `Concept in Dom ${i}`,
          domain: `Domain-${i}`,
          createdAt: fixedAsOf.toISOString(),
        });
      }

      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '30d',
        concepts: manyConcepts,
        learningEvents: [],
        userMastery: [],
        reviewSchedules: [],
      });

      expect(payload.domainSummaries).toHaveLength(MAX_DOMAINS_RETURNED);
      expect(payload.domainSummaries.length).toBe(20);
    });

    test('handles empty collections without throwing', () => {
      const payload = calculateRetentionAnalytics({
        asOf: fixedAsOf,
        timeHorizon: '7d',
        concepts: [],
        learningEvents: [],
        userMastery: [],
        reviewSchedules: [],
      });

      expect(payload.overview.totalConcepts).toBe(0);
      expect(payload.overview.overallAverageRetention).toBe(0);
      expect(payload.topDecayingConcepts).toHaveLength(0);
      expect(payload.domainSummaries).toHaveLength(0);
      expect(payload.workloadForecast).toHaveLength(14);
    });
  });
});
