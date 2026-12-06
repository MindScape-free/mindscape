import {
  calculateMasteryFromEvents,
  explainMasteryFromEvents,
  projectConceptMastery,
  rebuildUserMastery,
  getUserMastery,
  DEFAULT_HALF_LIFE_DAYS,
  DEFAULT_LAMBDA,
  ALGORITHM_VERSION,
} from '@/lib/mastery-engine';
import { LearningEventRecord } from '@/lib/learning-events';

describe('Phase 6 — User Mastery Projection (user_mastery)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = 'c1111111-1111-4111-8111-111111111111';
  const baseDate = new Date('2026-09-13T12:00:00.000Z');

  function makeEvent(
    id: string,
    rating: number,
    eventType: string,
    daysAgo: number,
    conceptId: string | null = mockConceptId
  ): LearningEventRecord {
    const eventTime = new Date(baseDate.getTime() - daysAgo * 86400000);
    return {
      id,
      userId: mockUserId,
      conceptId,
      mapId: null,
      nodeId: null,
      eventType,
      rating,
      responseTimeMs: 1000,
      cognitiveTier: 'remember',
      metadata: {},
      createdAt: eventTime.toISOString(),
    };
  }

  // ── 1. Pure Determinism & Clock Invariant ──────────────────────────────────
  describe('Mathematical Determinism & Parameterization', () => {
    it('requires a valid asOf Date object and rejects implicit clock reliance', () => {
      expect(() => calculateMasteryFromEvents([], {} as any)).toThrow(
        /requires a valid asOf Date/
      );
      expect(() => calculateMasteryFromEvents([], { asOf: new Date('invalid') })).toThrow(
        /requires a valid asOf Date/
      );
    });

    it('returns zero mastery for an empty event stream', () => {
      const result = calculateMasteryFromEvents([], { asOf: baseDate });
      expect(result).toEqual({
        masteryScore: 0.0,
        attemptsCount: 0,
        correctCount: 0,
        lastAttemptAt: null,
        lastRating: null,
        algorithmVersion: ALGORITHM_VERSION,
      });
    });

    it('produces 100% identical output for the same (events, asOf, algorithmVersion)', () => {
      const events = [
        makeEvent('e1', 3, 'quiz_attempt', 5),
        makeEvent('e2', 3, 'quiz_attempt', 2),
        makeEvent('e3', 3, 'quiz_attempt', 0),
      ];

      const res1 = calculateMasteryFromEvents(events, { asOf: baseDate });
      const res2 = calculateMasteryFromEvents(events, { asOf: baseDate });

      expect(res1).toEqual(res2);
      expect(res1.masteryScore).toBe(1.0);
      expect(res1.attemptsCount).toBe(3);
    });

    it('honors the 30-day half-life decay parameter', () => {
      expect(DEFAULT_HALF_LIFE_DAYS).toBe(30.0);
      expect(DEFAULT_LAMBDA).toBeCloseTo(0.0231049, 5);

      // Single attempt 30 days ago: weight should decay by half (weight = 0.5)
      // Since it's 1 attempt, volume damping is 1/3
      const event30DaysAgo = makeEvent('e1', 3, 'quiz_attempt', 30);
      const res = calculateMasteryFromEvents([event30DaysAgo], { asOf: baseDate });

      // Raw score = 1.0 (quiz rating 3 -> 1.0), damping = 1/3 = 0.3333
      expect(res.masteryScore).toBeCloseTo(0.3333, 3);
      expect(res.attemptsCount).toBe(1);
    });
  });

  // ── 2. Semantic Rating Policy & Cold-Start Damping ─────────────────────────
  describe('Semantic Rating Policy', () => {
    it('treats quiz_attempt ratings >= 3 as 1.0 and < 3 as 0.0', () => {
      // 3 correct attempts: unattenuated 1.0
      const correctEvents = [
        makeEvent('e1', 3, 'quiz_attempt', 2),
        makeEvent('e2', 3, 'quiz_attempt', 1),
        makeEvent('e3', 3, 'quiz_attempt', 0),
      ];
      const correctRes = calculateMasteryFromEvents(correctEvents, { asOf: baseDate });
      expect(correctRes.masteryScore).toBe(1.0);
      expect(correctRes.correctCount).toBe(3);

      // 3 incorrect attempts (rating 1): 0.0
      const failEvents = [
        makeEvent('e1', 1, 'quiz_attempt', 2),
        makeEvent('e2', 1, 'quiz_attempt', 1),
        makeEvent('e3', 1, 'quiz_attempt', 0),
      ];
      const failRes = calculateMasteryFromEvents(failEvents, { asOf: baseDate });
      expect(failRes.masteryScore).toBe(0.0);
      expect(failRes.correctCount).toBe(0);
    });

    it('maps graded recall ratings according to the 5-point scale', () => {
      // 3 attempts with rating 4 (0.85): final mastery = 0.85
      const gradedEvents = [
        makeEvent('e1', 4, 'recall_attempt', 2),
        makeEvent('e2', 4, 'recall_attempt', 1),
        makeEvent('e3', 4, 'recall_attempt', 0),
      ];
      const res = calculateMasteryFromEvents(gradedEvents, { asOf: baseDate });
      expect(res.masteryScore).toBeCloseTo(0.85, 2);
    });

    it('applies cold-start volume damping (1/3 for 1 attempt, 2/3 for 2 attempts, 1.0 for 3+)', () => {
      const e1 = makeEvent('e1', 3, 'quiz_attempt', 0);
      const e2 = makeEvent('e2', 3, 'quiz_attempt', 0);
      const e3 = makeEvent('e3', 3, 'quiz_attempt', 0);

      // 1 attempt: 1.0 * (1/3) = 0.3333
      const res1 = calculateMasteryFromEvents([e1], { asOf: baseDate });
      expect(res1.masteryScore).toBeCloseTo(0.3333, 3);

      // 2 attempts: 1.0 * (2/3) = 0.6667
      const res2 = calculateMasteryFromEvents([e1, e2], { asOf: baseDate });
      expect(res2.masteryScore).toBeCloseTo(0.6667, 3);

      // 3 attempts: 1.0 * 1.0 = 1.0
      const res3 = calculateMasteryFromEvents([e1, e2, e3], { asOf: baseDate });
      expect(res3.masteryScore).toBe(1.0);
    });

    it('correctly aggregates multiple events sharing the exact same timestamp', () => {
      // Invariant: Projection correctness comes from replaying all eligible learning_events,
      // even when multiple events share the exact same timestamp.
      const identicalTime = baseDate.toISOString();
      const simultaneousEvents: LearningEventRecord[] = [
        {
          id: 'e1',
          userId: mockUserId,
          conceptId: mockConceptId,
          mapId: null,
          nodeId: null,
          eventType: 'quiz_attempt',
          rating: 3,
          responseTimeMs: 1000,
          cognitiveTier: 'remember',
          metadata: {},
          createdAt: identicalTime,
        },
        {
          id: 'e2',
          userId: mockUserId,
          conceptId: mockConceptId,
          mapId: null,
          nodeId: null,
          eventType: 'quiz_attempt',
          rating: 3,
          responseTimeMs: 1200,
          cognitiveTier: 'understand',
          metadata: {},
          createdAt: identicalTime,
        },
        {
          id: 'e3',
          userId: mockUserId,
          conceptId: mockConceptId,
          mapId: null,
          nodeId: null,
          eventType: 'quiz_attempt',
          rating: 1, // incorrect
          responseTimeMs: 1500,
          cognitiveTier: 'apply',
          metadata: {},
          createdAt: identicalTime,
        },
      ];

      const res = calculateMasteryFromEvents(simultaneousEvents, { asOf: baseDate });

      // All 3 events must be aggregated, not dropped or deduplicated by timestamp
      expect(res.attemptsCount).toBe(3);
      expect(res.correctCount).toBe(2);
      expect(res.lastAttemptAt).toBe(identicalTime);
      // Raw score = 2 correct (1.0 each) + 1 incorrect (0.0), identical weights = 2/3 = 0.6667
      // Damping = 3/3 = 1.0
      expect(res.masteryScore).toBeCloseTo(0.6667, 3);
    });
  });

  // ── 3. NULL concept_id Events Exclusion ───────────────────────────────────
  describe('NULL concept_id Events Exclusion', () => {
    it('strictly excludes events with NULL conceptId from concept mastery calculation', () => {
      const events = [
        makeEvent('e1', 3, 'quiz_attempt', 1, null), // NULL concept_id
        makeEvent('e2', 3, 'quiz_attempt', 0, mockConceptId), // Valid concept_id
      ];

      const res = calculateMasteryFromEvents(events, { asOf: baseDate });
      // Only e2 should be counted
      expect(res.attemptsCount).toBe(1);
      expect(res.masteryScore).toBeCloseTo(0.3333, 3); // 1 attempt damping
    });
  });

  // ── 4. Future Events Filter ───────────────────────────────────────────────
  describe('Temporal Boundary (asOf Filtering)', () => {
    it('ignores events created after the asOf evaluation timestamp', () => {
      const pastEvent = makeEvent('e1', 3, 'quiz_attempt', 1);
      // Future event created 1 day after baseDate
      const futureTime = new Date(baseDate.getTime() + 86400000);
      const futureEvent: LearningEventRecord = {
        ...pastEvent,
        id: 'e2',
        createdAt: futureTime.toISOString(),
      };

      const res = calculateMasteryFromEvents([pastEvent, futureEvent], { asOf: baseDate });
      expect(res.attemptsCount).toBe(1);
      expect(res.lastAttemptAt).toBe(pastEvent.createdAt);
    });
  });

  // ── 5. RPC & Projection Runtime ───────────────────────────────────────────
  describe('Projection Functions (projectConceptMastery & rebuildUserMastery)', () => {
    it('calls project_concept_mastery RPC with correct parameters', async () => {
      const mockRow = {
        id: 'm1',
        user_id: mockUserId,
        concept_id: mockConceptId,
        mastery_score: 0.85,
        attempts_count: 4,
        correct_count: 3,
        last_attempt_at: baseDate.toISOString(),
        last_rating: 3,
        algorithm_version: 1,
        created_at: baseDate.toISOString(),
        updated_at: baseDate.toISOString(),
      };

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
      };

      const record = await projectConceptMastery(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        baseDate
      );

      expect(mockSupabase.rpc).toHaveBeenCalledWith('project_concept_mastery', {
        p_user_id: mockUserId,
        p_concept_id: mockConceptId,
        p_as_of: baseDate.toISOString(),
      });

      expect(record).not.toBeNull();
      expect(record?.masteryScore).toBe(0.85);
      expect(record?.attemptsCount).toBe(4);
    });

    it('calls rebuild_all_user_mastery RPC and returns counts of rebuilt and deleted stale rows', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: [{ rebuilt_count: 5, deleted_stale_count: 2 }],
          error: null,
        }),
      };

      const result = await rebuildUserMastery(mockSupabase as any, mockUserId, baseDate);

      expect(mockSupabase.rpc).toHaveBeenCalledWith('rebuild_all_user_mastery', {
        p_user_id: mockUserId,
        p_as_of: baseDate.toISOString(),
      });

      expect(result.rebuiltCount).toBe(5);
      expect(result.deletedStaleCount).toBe(2);
    });

    it('handles RPC errors gracefully and returns null without throwing in projectConceptMastery', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: new Error('Network timeout'),
        }),
      };

      const record = await projectConceptMastery(mockSupabase as any, mockUserId, mockConceptId);
      expect(record).toBeNull();
    });
  });

  // ── 6. Query Function (getUserMastery) ─────────────────────────────────────
  describe('getUserMastery() Query', () => {
    it('queries user_mastery ordered by mastery_score desc', async () => {
      const mockRows = [
        {
          id: 'm1',
          user_id: mockUserId,
          concept_id: mockConceptId,
          mastery_score: 0.9,
          attempts_count: 5,
          correct_count: 5,
          last_attempt_at: baseDate.toISOString(),
          last_rating: 5,
          algorithm_version: 1,
          created_at: baseDate.toISOString(),
          updated_at: baseDate.toISOString(),
        },
      ];

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
            }),
          }),
        }),
      };

      const records = await getUserMastery(mockSupabase as any, mockUserId);
      expect(records).toHaveLength(1);
      expect(records[0].masteryScore).toBe(0.9);
      expect(records[0].attemptsCount).toBe(5);
    });
  });

  // ── 7. Mastery Explainability (explainMasteryFromEvents) ────────────────────
  describe('explainMasteryFromEvents() (Phase 3.4)', () => {
    it('explains unpracticed concept when no events exist', () => {
      const explanation = explainMasteryFromEvents([], { asOf: baseDate });

      expect(explanation.confidenceTier).toBe('unpracticed');
      expect(explanation.masteryScore).toBe(0.0);
      expect(explanation.attemptsCount).toBe(0);
      expect(explanation.daysSinceLastPractice).toBeNull();
      expect(explanation.explanationSummary).toContain('not yet been practiced');
    });

    it('identifies cold-start volume-damped mastery', () => {
      const events = [
        makeEvent('e1', 5, 'quiz_attempt', 0),
      ];

      const explanation = explainMasteryFromEvents(events, { asOf: baseDate });

      expect(explanation.volumeDamped).toBe(true);
      expect(explanation.attemptsCount).toBe(1);
      expect(explanation.retentionHealth).toBe('fresh');
      expect(explanation.explanationSummary).toContain('volume-damped until 3 attempts');
    });

    it('identifies mature mastered concept with full explanation', () => {
      const events = [
        makeEvent('e1', 5, 'quiz_attempt', 3),
        makeEvent('e2', 4, 'quiz_attempt', 2),
        makeEvent('e3', 5, 'quiz_attempt', 1),
      ];

      const explanation = explainMasteryFromEvents(events, { asOf: baseDate });

      expect(explanation.volumeDamped).toBe(false);
      expect(explanation.attemptsCount).toBe(3);
      expect(explanation.correctCount).toBe(3);
      expect(explanation.accuracyRate).toBe(1.0);
      expect(explanation.confidenceTier).toBe('mastered');
      expect(explanation.retentionHealth).toBe('fresh');
      expect(explanation.explanationSummary).toContain('MASTERED mastery');
    });
  });
});
