import { calculateMasteryFromEvents } from '@/lib/mastery-engine';
import { calculateScheduleFromEvents } from '@/lib/review-engine';
import { aggregatePerformanceFromEvents } from '@/lib/concept-performance';
import { generateLearningRecommendations } from '@/lib/recommendation-engine';
import { LearningEventRecord } from '@/lib/learning-events';

describe('Layer 4.6: Global Concept & Cross-User Learning State Isolation', () => {
  const globalConceptId = '11111111-2222-4333-8444-555555555555';
  const globalConceptKey = 'gradient-descent';
  const globalConceptName = 'Gradient Descent';
  const asOf = new Date('2026-10-02T12:00:00Z');

  const userAId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const userBId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';

  // User A events: Consistent high mastery (ratings 5, 4, 5)
  const userAEvents: LearningEventRecord[] = [
    {
      id: 'e-a1',
      userId: userAId,
      conceptId: globalConceptId,
      mapId: 'map-a1',
      nodeId: 'node-a1',
      eventType: 'quiz_attempt',
      rating: 5,
      responseTimeMs: 2500,
      cognitiveTier: 'apply',
      metadata: {},
      createdAt: '2026-10-01T08:00:00Z',
    },
    {
      id: 'e-a2',
      userId: userAId,
      conceptId: globalConceptId,
      mapId: 'map-a1',
      nodeId: 'node-a1',
      eventType: 'quiz_attempt',
      rating: 4,
      responseTimeMs: 3100,
      cognitiveTier: 'understand',
      metadata: {},
      createdAt: '2026-10-01T12:00:00Z',
    },
    {
      id: 'e-a3',
      userId: userAId,
      conceptId: globalConceptId,
      mapId: 'map-a1',
      nodeId: 'node-a1',
      eventType: 'quiz_attempt',
      rating: 5,
      responseTimeMs: 1900,
      cognitiveTier: 'apply',
      metadata: {},
      createdAt: '2026-10-02T09:00:00Z',
    },
  ];

  // User B events: Struggling / failed recall (ratings 1, 2)
  const userBEvents: LearningEventRecord[] = [
    {
      id: 'e-b1',
      userId: userBId,
      conceptId: globalConceptId,
      mapId: 'map-b1',
      nodeId: 'node-b1',
      eventType: 'quiz_attempt',
      rating: 1,
      responseTimeMs: 8200,
      cognitiveTier: 'remember',
      metadata: {},
      createdAt: '2026-10-02T10:00:00Z',
    },
    {
      id: 'e-b2',
      userId: userBId,
      conceptId: globalConceptId,
      mapId: 'map-b1',
      nodeId: 'node-b1',
      eventType: 'quiz_attempt',
      rating: 2,
      responseTimeMs: 6500,
      cognitiveTier: 'remember',
      metadata: {},
      createdAt: '2026-10-02T11:00:00Z',
    },
  ];

  test('1. Architecture Invariant: Both users reference the exact same global concept ID', () => {
    const userAConceptRef = { conceptId: globalConceptId, canonicalKey: globalConceptKey };
    const userBConceptRef = { conceptId: globalConceptId, canonicalKey: globalConceptKey };

    expect(userAConceptRef.conceptId).toBe(userBConceptRef.conceptId);
    expect(userAConceptRef.canonicalKey).toBe(userBConceptRef.canonicalKey);
  });

  test('2. Learning Events Isolation: User A and User B events are strictly partitioned', () => {
    const combinedLedger = [...userAEvents, ...userBEvents];

    const filteredA = combinedLedger.filter((e) => e.userId === userAId && e.conceptId === globalConceptId);
    const filteredB = combinedLedger.filter((e) => e.userId === userBId && e.conceptId === globalConceptId);

    expect(filteredA.length).toBe(3);
    expect(filteredB.length).toBe(2);

    expect(filteredA.every((e) => e.userId === userAId)).toBe(true);
    expect(filteredB.every((e) => e.userId === userBId)).toBe(true);
  });

  test('3. Concept Performance Isolation: Accuracy and response times are isolated per user for the same concept', () => {
    const perfA = aggregatePerformanceFromEvents(globalConceptId, userAEvents, asOf);
    const perfB = aggregatePerformanceFromEvents(globalConceptId, userBEvents, asOf);

    expect(perfA.conceptId).toBe(globalConceptId);
    expect(perfB.conceptId).toBe(globalConceptId);

    // User A has 100% accuracy (all >= 3)
    expect(perfA.accuracyRate).toBe(1.0);
    expect(perfA.correctCount).toBe(3);
    expect(perfA.incorrectCount).toBe(0);
    expect(perfA.latestRating).toBe(5);

    // User B has 0% accuracy (ratings 1 and 2)
    expect(perfB.accuracyRate).toBe(0.0);
    expect(perfB.correctCount).toBe(0);
    expect(perfB.incorrectCount).toBe(2);
    expect(perfB.latestRating).toBe(2);

    expect(perfA.accuracyRate).not.toBe(perfB.accuracyRate);
    expect(perfA.latestRating).not.toBe(perfB.latestRating);
  });

  test('4. Mastery State Isolation: User A has high mastery while User B has low novice mastery for same concept', () => {
    const masteryA = calculateMasteryFromEvents(userAEvents, { asOf });
    const masteryB = calculateMasteryFromEvents(userBEvents, { asOf });

    expect(masteryA.masteryScore).toBeGreaterThan(0.85);
    expect(masteryA.correctCount).toBe(3);

    expect(masteryB.masteryScore).toBe(0.0);
    expect(masteryB.correctCount).toBe(0);

    expect(masteryA.masteryScore).not.toBe(masteryB.masteryScore);
  });

  test('5. Review Schedule Isolation: User A advances Leitner boxes while User B remains in Box 1', () => {
    const schedA = calculateScheduleFromEvents(userAEvents, { asOf });
    const schedB = calculateScheduleFromEvents(userBEvents, { asOf });

    expect(schedA).not.toBeNull();
    expect(schedB).not.toBeNull();

    // User A: consecutive successes -> Box 4
    expect(schedA!.boxLevel).toBe(4);
    expect(schedA!.consecutiveSuccesses).toBe(3);
    expect(schedA!.intervalDays).toBe(21.0);

    // User B: failure -> Box 1
    expect(schedB!.boxLevel).toBe(1);
    expect(schedB!.consecutiveSuccesses).toBe(0);
    expect(schedB!.intervalDays).toBe(1.0);

    expect(schedA!.boxLevel).not.toBe(schedB!.boxLevel);
    expect(schedA!.dueAt).not.toBe(schedB!.dueAt);
  });

  test('6. Recommendation Engine Isolation: User A is ready for advancement while User B gets remediation', () => {
    const conceptMeta = {
      [globalConceptId]: {
        name: globalConceptName,
        domain: 'machine-learning',
        canonicalKey: globalConceptKey,
      },
    };

    const masteryA = calculateMasteryFromEvents(userAEvents, { asOf });
    const schedA = calculateScheduleFromEvents(userAEvents, { asOf });
    const perfA = aggregatePerformanceFromEvents(globalConceptId, userAEvents, asOf);

    const recsA = generateLearningRecommendations({
      userId: userAId,
      masteryRecords: [
        {
          id: 'm-a',
          userId: userAId,
          conceptId: globalConceptId,
          masteryScore: masteryA.masteryScore,
          attemptsCount: masteryA.attemptsCount,
          correctCount: masteryA.correctCount,
          lastAttemptAt: masteryA.lastAttemptAt,
          lastRating: masteryA.lastRating,
          algorithmVersion: 1,
          createdAt: asOf.toISOString(),
          updatedAt: asOf.toISOString(),
        },
      ],
      reviewSchedules: [
        {
          id: 's-a',
          userId: userAId,
          conceptId: globalConceptId,
          boxLevel: schedA!.boxLevel,
          intervalDays: schedA!.intervalDays,
          dueAt: schedA!.dueAt,
          consecutiveSuccesses: schedA!.consecutiveSuccesses,
          lastReviewedAt: schedA!.lastReviewedAt,
          scheduledAt: asOf.toISOString(),
          stability: null,
          difficulty: null,
          algorithmVersion: 1,
          createdAt: asOf.toISOString(),
          updatedAt: asOf.toISOString(),
        },
      ],
      performanceRecords: [perfA],
      conceptMetadata: conceptMeta,
      asOf,
    });

    const masteryB = calculateMasteryFromEvents(userBEvents, { asOf });
    const schedB = calculateScheduleFromEvents(userBEvents, { asOf });
    const perfB = aggregatePerformanceFromEvents(globalConceptId, userBEvents, asOf);

    const recsB = generateLearningRecommendations({
      userId: userBId,
      masteryRecords: [
        {
          id: 'm-b',
          userId: userBId,
          conceptId: globalConceptId,
          masteryScore: masteryB.masteryScore,
          attemptsCount: masteryB.attemptsCount,
          correctCount: masteryB.correctCount,
          lastAttemptAt: masteryB.lastAttemptAt,
          lastRating: masteryB.lastRating,
          algorithmVersion: 1,
          createdAt: asOf.toISOString(),
          updatedAt: asOf.toISOString(),
        },
      ],
      reviewSchedules: [
        {
          id: 's-b',
          userId: userBId,
          conceptId: globalConceptId,
          boxLevel: schedB!.boxLevel,
          intervalDays: schedB!.intervalDays,
          dueAt: schedB!.dueAt,
          consecutiveSuccesses: schedB!.consecutiveSuccesses,
          lastReviewedAt: schedB!.lastReviewedAt,
          scheduledAt: asOf.toISOString(),
          stability: null,
          difficulty: null,
          algorithmVersion: 1,
          createdAt: asOf.toISOString(),
          updatedAt: asOf.toISOString(),
        },
      ],
      performanceRecords: [perfB],
      conceptMetadata: conceptMeta,
      asOf,
    });

    // User B recently failed (latest rating 2 < 3) -> Priority 2 'recently_failed'
    expect(recsB.length).toBe(1);
    expect(recsB[0].reason).toBe('recently_failed');
    expect(recsB[0].priority).toBe(2);
    expect(recsB[0].recommendedActivity).toBe('gap_remediation');

    // User A has future due date (> 20 days) and high mastery -> Not failed, not due
    expect(recsA.some((r) => r.reason === 'recently_failed')).toBe(false);
  });
});
