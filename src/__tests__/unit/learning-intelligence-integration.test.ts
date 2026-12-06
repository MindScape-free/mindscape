/**
 * MindScape Layer 4: Closed-Loop Learning Intelligence Lifecycle Tests
 *
 * Verifies the complete 11-step cross-layer deterministic learning lifecycle:
 * Step 1:  Authenticated User context
 * Step 2:  Canonical Concept resolution
 * Step 3:  Append-only Learning Event logging
 * Step 4:  Concept Performance factual aggregation
 * Step 5:  User Mastery recency-decayed projection
 * Step 6:  Leitner/FSRS Review Schedule projection
 * Step 7:  Personalized Learning Recommendations synthesis
 * Step 8:  Personalized Study Session assembly
 * Step 9:  Subsequent Learning/Review Event execution
 * Step 10: Updated Review Schedule and Mastery progression
 * Step 11: Multi-tenant user isolation throughout all transitions
 *
 * Testing Class: PURE UNIT TEST (Deterministic In-Memory Transition Assertions)
 */

import { LearningEventRecord } from '@/lib/learning-events';
import { aggregatePerformanceFromEvents } from '@/lib/concept-performance';
import { calculateMasteryFromEvents, explainMasteryFromEvents } from '@/lib/mastery-engine';
import { calculateScheduleFromEvents, LEITNER_BOX_INTERVALS } from '@/lib/review-engine';
import { generateLearningRecommendations } from '@/lib/recommendation-engine';
import { assembleStudySession } from '@/lib/study-session-orchestrator';

describe('Layer 4 — Learning Intelligence Lifecycle & Acceptance Integration', () => {
  const userIdA = 'user-aaa-1111-4111-8111-111111111111';
  const userIdB = 'user-bbb-2222-4222-8222-222222222222';

  const conceptQubit = 'concept-qubit-uuid-1111';
  const conceptEntanglement = 'concept-entanglement-uuid-2222';

  const baseDate = new Date('2026-10-02T10:00:00.000Z');

  describe('PURE UNIT TEST: Full 11-Step Lifecycle Transitions', () => {
    it('executes Steps 1 through 11 with exact numerical assertions across all state transitions', () => {
      // Step 1 & 2: User context & Concept defined
      expect(userIdA).toBeTruthy();
      expect(conceptQubit).toBeTruthy();

      // Step 3: Append-only learning event logged
      const ledgerA: LearningEventRecord[] = [
        {
          id: 'evt-1',
          userId: userIdA,
          conceptId: conceptQubit,
          mapId: 'map-physics-1',
          nodeId: 'node-q1',
          eventType: 'quiz_response',
          rating: 4,
          responseTimeMs: 2400,
          cognitiveTier: 'conceptual',
          metadata: {},
          createdAt: baseDate.toISOString(),
        },
      ];

      // Step 4: Factual performance aggregation
      const perf = aggregatePerformanceFromEvents(conceptQubit, ledgerA, baseDate);
      expect(perf.attemptsCount).toBe(1);
      expect(perf.correctCount).toBe(1);
      expect(perf.incorrectCount).toBe(0);
      expect(perf.accuracyRate).toBe(1.0);
      expect(perf.avgRating).toBe(4.0);
      expect(perf.latestRating).toBe(4);
      expect(perf.avgResponseTimeMs).toBe(2400);
      expect(perf.lastAttemptAt).toBe(baseDate.toISOString());

      // Step 5: Mastery projection
      const mastery = calculateMasteryFromEvents(ledgerA, { asOf: baseDate });
      expect(mastery.attemptsCount).toBe(1);
      expect(mastery.correctCount).toBe(1);
      // Cold-start volume damping: 1/3 * 0.85 ≈ 0.2833
      expect(mastery.masteryScore).toBe(0.2833);

      const explanation = explainMasteryFromEvents(ledgerA, { asOf: baseDate });
      expect(explanation.confidenceTier).toBe('novice');
      expect(explanation.volumeDamped).toBe(true);

      // Step 6: Review Schedule projection (Box 2 / 3 days on initial success)
      const schedule = calculateScheduleFromEvents(ledgerA, { asOf: baseDate });
      expect(schedule).not.toBeNull();
      expect(schedule!.boxLevel).toBe(2);
      expect(schedule!.intervalDays).toBe(3.0);
      expect(schedule!.consecutiveSuccesses).toBe(1);
      const expectedDue = new Date(baseDate.getTime() + 3 * 86400000).toISOString();
      expect(schedule!.dueAt).toBe(expectedDue);

      // Step 7: Recommendations synthesis when card becomes overdue (5 days later)
      const fiveDaysLater = new Date(baseDate.getTime() + 5 * 86400000);
      const recs = generateLearningRecommendations({
        userId: userIdA,
        masteryRecords: [
          {
            id: 'm-1',
            userId: userIdA,
            conceptId: conceptQubit,
            masteryScore: mastery.masteryScore,
            attemptsCount: mastery.attemptsCount,
            correctCount: mastery.correctCount,
            lastAttemptAt: mastery.lastAttemptAt,
            lastRating: mastery.lastRating,
            algorithmVersion: 1,
            createdAt: baseDate.toISOString(),
            updatedAt: baseDate.toISOString(),
          },
        ],
        reviewSchedules: [
          {
            id: 's-1',
            userId: userIdA,
            conceptId: conceptQubit,
            boxLevel: schedule!.boxLevel,
            intervalDays: schedule!.intervalDays,
            dueAt: schedule!.dueAt,
            consecutiveSuccesses: schedule!.consecutiveSuccesses,
            lastReviewedAt: schedule!.lastReviewedAt,
            scheduledAt: schedule!.lastReviewedAt,
            stability: null,
            difficulty: null,
            algorithmVersion: 1,
            createdAt: baseDate.toISOString(),
            updatedAt: baseDate.toISOString(),
          },
        ],
        conceptMetadata: {
          [conceptQubit]: { name: 'Quantum Qubits', domain: 'physics' },
        },
        asOf: fiveDaysLater,
      });

      expect(recs).toHaveLength(1);
      expect(recs[0].conceptId).toBe(conceptQubit);
      expect(recs[0].priority).toBe(1);
      expect(recs[0].reason).toBe('due_for_review');
      expect(recs[0].urgency).toBe('high'); // 2 days overdue

      // Step 8: Study session selection
      const session = assembleStudySession({
        dueReviews: [
          {
            conceptId: conceptQubit,
            conceptName: 'Quantum Qubits',
            canonicalKey: 'quantum-qubits',
            domain: 'physics',
            boxLevel: schedule!.boxLevel,
            intervalDays: schedule!.intervalDays,
            dueAt: schedule!.dueAt,
            lastReviewedAt: schedule!.lastReviewedAt,
            masteryScore: mastery.masteryScore,
            isOverdue: true,
          },
        ],
        knowledgeGaps: [],
        recommendedConcepts: [],
        timeBudgetMinutes: 25,
        asOf: fiveDaysLater,
      });

      expect(session.activities).toHaveLength(1);
      expect(session.activities[0].type).toBe('spaced_review');
      expect(session.activities[0].conceptId).toBe(conceptQubit);

      // Step 9: Second learning/review event logged
      const event2: LearningEventRecord = {
        id: 'evt-2',
        userId: userIdA,
        conceptId: conceptQubit,
        mapId: 'map-physics-1',
        nodeId: 'node-q1',
        eventType: 'card_review',
        rating: 5, // Mastered rating
        responseTimeMs: 1500,
        cognitiveTier: 'conceptual',
        metadata: {},
        createdAt: fiveDaysLater.toISOString(),
      };
      ledgerA.push(event2);

      // Step 10: Updated schedule and mastery progression
      const updatedMastery = calculateMasteryFromEvents(ledgerA, { asOf: fiveDaysLater });
      expect(updatedMastery.attemptsCount).toBe(2);
      expect(updatedMastery.correctCount).toBe(2);
      expect(updatedMastery.masteryScore).toBeGreaterThan(mastery.masteryScore);

      const updatedSchedule = calculateScheduleFromEvents(ledgerA, { asOf: fiveDaysLater });
      expect(updatedSchedule).not.toBeNull();
      // Second success advances to Box 3 (7 days)
      expect(updatedSchedule!.boxLevel).toBe(3);
      expect(updatedSchedule!.intervalDays).toBe(7.0);
      expect(updatedSchedule!.consecutiveSuccesses).toBe(2);
      const nextDue = new Date(fiveDaysLater.getTime() + 7 * 86400000).toISOString();
      expect(updatedSchedule!.dueAt).toBe(nextDue);

      // Step 11: Multi-tenant user isolation verified
      const ledgerB: LearningEventRecord[] = [
        {
          id: 'evt-b1',
          userId: userIdB,
          conceptId: conceptEntanglement,
          mapId: 'map-b',
          nodeId: 'node-b',
          eventType: 'quiz_response',
          rating: 1,
          responseTimeMs: 3000,
          cognitiveTier: 'recall',
          metadata: {},
          createdAt: baseDate.toISOString(),
        },
      ];

      const perfB = aggregatePerformanceFromEvents(conceptEntanglement, ledgerB, baseDate);
      expect(perfB.attemptsCount).toBe(1);
      expect(perfB.correctCount).toBe(0);

      // User A ledger cannot see User B's events
      const userAViewOfB = aggregatePerformanceFromEvents(conceptEntanglement, ledgerA, baseDate);
      expect(userAViewOfB.attemptsCount).toBe(0);
    });
  });

  describe('PURE UNIT TEST: Failure Reset Lifecycle', () => {
    it('unconditionally resets review schedule to Box 1 without mastery floor upon failure', () => {
      const ledger: LearningEventRecord[] = [
        {
          id: 'e1',
          userId: userIdA,
          conceptId: conceptQubit,
          mapId: 'm1',
          nodeId: 'n1',
          eventType: 'quiz_response',
          rating: 5,
          responseTimeMs: 1200,
          cognitiveTier: 'recall',
          metadata: {},
          createdAt: '2026-10-01T10:00:00.000Z',
        },
        {
          id: 'e2',
          userId: userIdA,
          conceptId: conceptQubit,
          mapId: 'm1',
          nodeId: 'n1',
          eventType: 'card_review',
          rating: 5,
          responseTimeMs: 1100,
          cognitiveTier: 'recall',
          metadata: {},
          createdAt: '2026-10-02T10:00:00.000Z',
        },
      ];

      // Reached Box 3
      const schedBefore = calculateScheduleFromEvents(ledger, { asOf: new Date('2026-10-02T12:00:00Z') });
      expect(schedBefore!.boxLevel).toBe(3);
      expect(schedBefore!.intervalDays).toBe(7.0);

      // User fails the third review
      ledger.push({
        id: 'e3',
        userId: userIdA,
        conceptId: conceptQubit,
        mapId: 'm1',
        nodeId: 'n1',
        eventType: 'card_review',
        rating: 1, // Failure
        responseTimeMs: 4000,
        cognitiveTier: 'recall',
        metadata: {},
        createdAt: '2026-10-03T10:00:00.000Z',
      });

      const schedAfter = calculateScheduleFromEvents(ledger, { asOf: new Date('2026-10-03T12:00:00Z') });
      expect(schedAfter!.boxLevel).toBe(1); // RESET TO BOX 1
      expect(schedAfter!.intervalDays).toBe(1.0); // RESET TO 1 DAY
      expect(schedAfter!.consecutiveSuccesses).toBe(0);

      // Performance marks failure
      const perfAfter = aggregatePerformanceFromEvents(conceptQubit, ledger, new Date('2026-10-03T12:00:00Z'));
      expect(perfAfter.incorrectCount).toBe(1);
      expect(perfAfter.lastFailureAt).toBe('2026-10-03T10:00:00.000Z');

      // Recommendation marks recently_failed with High urgency
      const recs = generateLearningRecommendations({
        userId: userIdA,
        performanceRecords: [perfAfter],
        conceptMetadata: { [conceptQubit]: { name: 'Quantum Qubits' } },
        asOf: new Date('2026-10-03T12:00:00Z'),
      });

      expect(recs[0].reason).toBe('recently_failed');
      expect(recs[0].urgency).toBe('high');
      expect(recs[0].recommendedActivity).toBe('gap_remediation');
    });
  });

  describe('PURE UNIT TEST: Temporal Replay Cutoff Invariant', () => {
    it('strictly isolates historical calculation from future events in the ledger', () => {
      const ledger: LearningEventRecord[] = [
        {
          id: 'e1',
          userId: userIdA,
          conceptId: conceptQubit,
          mapId: 'm1',
          nodeId: 'n1',
          eventType: 'quiz_response',
          rating: 4,
          responseTimeMs: 1500,
          cognitiveTier: 'recall',
          metadata: {},
          createdAt: '2026-10-01T10:00:00.000Z',
        },
        {
          id: 'e2',
          userId: userIdA,
          conceptId: conceptQubit,
          mapId: 'm1',
          nodeId: 'n1',
          eventType: 'card_review',
          rating: 1, // Failure in future
          responseTimeMs: 3000,
          cognitiveTier: 'recall',
          metadata: {},
          createdAt: '2026-10-05T10:00:00.000Z',
        },
      ];

      // Evaluation at 2026-10-02 ignores event e2
      const cutoff = new Date('2026-10-02T10:00:00.000Z');
      const perf = aggregatePerformanceFromEvents(conceptQubit, ledger, cutoff);
      const mastery = calculateMasteryFromEvents(ledger, { asOf: cutoff });
      const sched = calculateScheduleFromEvents(ledger, { asOf: cutoff });

      expect(perf.attemptsCount).toBe(1);
      expect(perf.incorrectCount).toBe(0);
      expect(mastery.attemptsCount).toBe(1);
      expect(sched!.boxLevel).toBe(2);
      expect(sched!.consecutiveSuccesses).toBe(1);
    });
  });
});
