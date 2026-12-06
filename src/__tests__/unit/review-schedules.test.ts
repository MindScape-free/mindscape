import {
  calculateScheduleFromEvents,
  projectReviewSchedule,
  rebuildUserReviewSchedules,
  getReviewQueue,
  LEITNER_BOX_INTERVALS,
  ALGORITHM_VERSION,
} from '@/lib/review-engine';
import { LearningEventRecord } from '@/lib/learning-events';

describe('Phase 7 — Spaced Retrieval Schedule (review_schedules)', () => {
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

  // ── 1. Determinism & Clock Invariant ───────────────────────────────────────
  describe('Mathematical Determinism & Clock Invariant', () => {
    it('requires a valid asOf Date object and rejects implicit clock reliance', () => {
      expect(() => calculateScheduleFromEvents([], {} as any)).toThrow(
        /requires a valid asOf Date/
      );
      expect(() => calculateScheduleFromEvents([], { asOf: new Date('invalid') })).toThrow(
        /requires a valid asOf Date/
      );
    });

    it('returns null for zero-event concepts (no phantom schedule rows)', () => {
      const result = calculateScheduleFromEvents([], { asOf: baseDate });
      expect(result).toBeNull();
    });

    it('produces 100% identical output for the same (events, asOf, algorithmVersion)', () => {
      const events = [
        makeEvent('e1', 3, 'quiz_attempt', 5),
        makeEvent('e2', 3, 'quiz_attempt', 2),
      ];

      const res1 = calculateScheduleFromEvents(events, { asOf: baseDate });
      const res2 = calculateScheduleFromEvents(events, { asOf: baseDate });

      expect(res1).not.toBeNull();
      expect(res1).toEqual(res2);
      expect(res1?.boxLevel).toBe(3); // 1 -> 2 -> 3
      expect(res1?.intervalDays).toBe(7.0);
    });
  });

  // ── 2. First-Event Initialization & Leitner Progression ────────────────────
  describe('First-Event Initialization & Progression', () => {
    it('initializes schedule on first successful event (Box 1 -> Box 2: 3 days)', () => {
      const firstSuccess = makeEvent('e1', 3, 'quiz_attempt', 1);
      const res = calculateScheduleFromEvents([firstSuccess], { asOf: baseDate });

      expect(res).not.toBeNull();
      expect(res?.boxLevel).toBe(2);
      expect(res?.intervalDays).toBe(3.0);
      expect(res?.consecutiveSuccesses).toBe(1);

      const expectedDue = new Date(new Date(firstSuccess.createdAt).getTime() + 3.0 * 86400000).toISOString();
      expect(res?.dueAt).toBe(expectedDue);
    });

    it('initializes schedule on first failed event (Box 1: 1 day)', () => {
      const firstFailure = makeEvent('e1', 1, 'quiz_attempt', 1);
      const res = calculateScheduleFromEvents([firstFailure], { asOf: baseDate });

      expect(res).not.toBeNull();
      expect(res?.boxLevel).toBe(1);
      expect(res?.intervalDays).toBe(1.0);
      expect(res?.consecutiveSuccesses).toBe(0);

      const expectedDue = new Date(new Date(firstFailure.createdAt).getTime() + 1.0 * 86400000).toISOString();
      expect(res?.dueAt).toBe(expectedDue);
    });

    it('advances through Leitner boxes sequentially on consecutive successes (Box 1 -> 2 -> 3 -> 4 -> 5)', () => {
      const events = [
        makeEvent('e1', 3, 'quiz_attempt', 20), // Box 1 -> 2 (3d)
        makeEvent('e2', 4, 'recall_attempt', 15), // Box 2 -> 3 (7d)
        makeEvent('e3', 3, 'quiz_attempt', 10), // Box 3 -> 4 (21d)
        makeEvent('e4', 5, 'recall_attempt', 2),  // Box 4 -> 5 (60d)
      ];

      const res = calculateScheduleFromEvents(events, { asOf: baseDate });
      expect(res?.boxLevel).toBe(5);
      expect(res?.intervalDays).toBe(60.0);
      expect(res?.consecutiveSuccesses).toBe(4);
    });

    it('caps box level at Box 5 on further successes', () => {
      const events = [
        makeEvent('e1', 3, 'quiz_attempt', 30),
        makeEvent('e2', 3, 'quiz_attempt', 25),
        makeEvent('e3', 3, 'quiz_attempt', 20),
        makeEvent('e4', 3, 'quiz_attempt', 15),
        makeEvent('e5', 3, 'quiz_attempt', 10),
        makeEvent('e6', 3, 'quiz_attempt', 2),
      ];

      const res = calculateScheduleFromEvents(events, { asOf: baseDate });
      expect(res?.boxLevel).toBe(5);
      expect(res?.intervalDays).toBe(60.0);
      expect(res?.consecutiveSuccesses).toBe(6);
    });
  });

  // ── 3. Failure Reset & Mastery Modulation Ordering (Crucial Gate H Invariant)
  describe('Mastery Modulation Ordering & Failure Reset', () => {
    it('FAILURE ALWAYS resets to Box 1 / 1 day even when concept has high mastery', () => {
      // Invariant: User has previously mastered the concept (multiple successful attempts, high mastery),
      // but the latest event is a FAILURE (rating < 3).
      // Failure rule must WIN: box resets to 1 (1 day), mastery floor is NOT applied.
      const highMasteryThenFail = [
        makeEvent('e1', 3, 'quiz_attempt', 10),
        makeEvent('e2', 3, 'quiz_attempt', 8),
        makeEvent('e3', 3, 'quiz_attempt', 6),
        makeEvent('e4', 3, 'quiz_attempt', 4), // 4 consecutive successes
        makeEvent('e5', 1, 'quiz_attempt', 1), // Failure!
      ];

      const res = calculateScheduleFromEvents(highMasteryThenFail, { asOf: baseDate });

      expect(res).not.toBeNull();
      expect(res?.boxLevel).toBe(1);
      expect(res?.intervalDays).toBe(1.0);
      expect(res?.consecutiveSuccesses).toBe(0);

      const failTime = new Date(highMasteryThenFail[4].createdAt).getTime();
      const expectedDue = new Date(failTime + 1.0 * 86400000).toISOString();
      expect(res?.dueAt).toBe(expectedDue);
    });

    it('applies high-mastery floor (>= Box 2 / 3 days) ONLY after a SUCCESSFUL outcome', () => {
      // 3 successful attempts -> mastery score reaches 1.0 (>= 0.85)
      // Latest event is a success -> box level is advanced and honors >= Box 2 floor
      const successfulEvents = [
        makeEvent('e1', 3, 'quiz_attempt', 10),
        makeEvent('e2', 3, 'quiz_attempt', 5),
        makeEvent('e3', 3, 'quiz_attempt', 1),
      ];

      const res = calculateScheduleFromEvents(successfulEvents, { asOf: baseDate });
      expect(res?.masteryScore).toBeGreaterThanOrEqual(0.85);
      expect(res?.boxLevel).toBeGreaterThanOrEqual(2);
      expect(res?.intervalDays).toBeGreaterThanOrEqual(3.0);
    });
  });

  // ── 4. Temporal Consistency (asOf Boundary) ────────────────────────────────
  describe('Temporal Consistency (asOf Boundary)', () => {
    it('evaluates mastery and schedule strictly within events <= asOf', () => {
      const pastEvent1 = makeEvent('e1', 3, 'quiz_attempt', 10);
      const pastEvent2 = makeEvent('e2', 3, 'quiz_attempt', 5);

      // Future event occurring after baseDate
      const futureTime = new Date(baseDate.getTime() + 86400000);
      const futureEvent: LearningEventRecord = {
        ...pastEvent1,
        id: 'e3_future',
        rating: 1, // failure in future
        createdAt: futureTime.toISOString(),
      };

      // When evaluated asOf baseDate, futureEvent must be ignored completely
      const res = calculateScheduleFromEvents([pastEvent1, pastEvent2, futureEvent], {
        asOf: baseDate,
      });

      expect(res).not.toBeNull();
      expect(res?.lastReviewedAt).toBe(pastEvent2.createdAt);
      expect(res?.boxLevel).toBe(3); // e1 -> 2, e2 -> 3
      expect(res?.consecutiveSuccesses).toBe(2);
    });

    it('excludes events with NULL conceptId from review schedules', () => {
      const nullConceptEvent = makeEvent('e1', 3, 'quiz_attempt', 5, null);
      const validEvent = makeEvent('e2', 3, 'quiz_attempt', 2, mockConceptId);

      const res = calculateScheduleFromEvents([nullConceptEvent, validEvent], {
        asOf: baseDate,
      });

      expect(res).not.toBeNull();
      expect(res?.lastReviewedAt).toBe(validEvent.createdAt);
      expect(res?.boxLevel).toBe(2); // Only 1 valid event: Box 1 -> 2
      expect(res?.consecutiveSuccesses).toBe(1);
    });
  });

  // ── 5. Same-Timestamp Simultaneous Events ──────────────────────────────────
  describe('Same-Timestamp Events Handling', () => {
    it('aggregates multiple events sharing the exact same timestamp chronologically', () => {
      const identicalTime = baseDate.toISOString();
      const events: LearningEventRecord[] = [
        {
          id: 'e1',
          userId: mockUserId,
          conceptId: mockConceptId,
          mapId: null,
          nodeId: null,
          eventType: 'quiz_attempt',
          rating: 3, // success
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
          rating: 3, // success
          responseTimeMs: 1200,
          cognitiveTier: 'understand',
          metadata: {},
          createdAt: identicalTime,
        },
      ];

      const res = calculateScheduleFromEvents(events, { asOf: baseDate });

      expect(res).not.toBeNull();
      // Both events processed: Box 1 -> 2 -> 3
      expect(res?.boxLevel).toBe(3);
      expect(res?.consecutiveSuccesses).toBe(2);
      expect(res?.lastReviewedAt).toBe(identicalTime);
      expect(res?.intervalDays).toBe(7.0);
    });
  });

  // ── 6. RPC Wrappers & Error Handling ──────────────────────────────────────
  describe('RPC Client Functions', () => {
    it('calls project_review_schedule RPC with correct parameters', async () => {
      const mockRow = {
        id: 'rs1',
        user_id: mockUserId,
        concept_id: mockConceptId,
        box_level: 2,
        interval_days: 3.0,
        due_at: baseDate.toISOString(),
        consecutive_successes: 1,
        last_reviewed_at: baseDate.toISOString(),
        scheduled_at: baseDate.toISOString(),
        stability: null,
        difficulty: null,
        algorithm_version: 1,
        created_at: baseDate.toISOString(),
        updated_at: baseDate.toISOString(),
      };

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
      };

      const record = await projectReviewSchedule(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        baseDate
      );

      expect(mockSupabase.rpc).toHaveBeenCalledWith('project_review_schedule', {
        p_user_id: mockUserId,
        p_concept_id: mockConceptId,
        p_as_of: baseDate.toISOString(),
      });

      expect(record).not.toBeNull();
      expect(record?.boxLevel).toBe(2);
      expect(record?.intervalDays).toBe(3.0);
    });

    it('calls rebuild_all_review_schedules RPC and returns rebuilt/deleted counts', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: [{ rebuilt_count: 8, deleted_stale_count: 3 }],
          error: null,
        }),
      };

      const result = await rebuildUserReviewSchedules(mockSupabase as any, mockUserId, baseDate);

      expect(mockSupabase.rpc).toHaveBeenCalledWith('rebuild_all_review_schedules', {
        p_user_id: mockUserId,
        p_as_of: baseDate.toISOString(),
      });

      expect(result.rebuiltCount).toBe(8);
      expect(result.deletedStaleCount).toBe(3);
    });

    it('handles RPC errors gracefully and returns null without throwing in projectReviewSchedule', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: new Error('Network timeout'),
        }),
      };

      const record = await projectReviewSchedule(mockSupabase as any, mockUserId, mockConceptId);
      expect(record).toBeNull();
    });

    it('calls get_user_review_queue RPC and returns mapped queue items', async () => {
      const mockQueueRows = [
        {
          concept_id: mockConceptId,
          concept_name: 'Merge Sort',
          canonical_key: 'merge_sort',
          domain: 'Computer Science',
          box_level: 1,
          interval_days: 1.0,
          due_at: baseDate.toISOString(),
          last_reviewed_at: baseDate.toISOString(),
          mastery_score: 0.45,
          is_overdue: true,
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: mockQueueRows, error: null }),
      };

      const queue = await getReviewQueue(mockSupabase as any, mockUserId, {
        asOf: baseDate,
        limit: 10,
      });

      expect(mockSupabase.rpc).toHaveBeenCalledWith('get_user_review_queue', {
        p_user_id: mockUserId,
        p_as_of: baseDate.toISOString(),
        p_limit: 10,
      });

      expect(queue).toHaveLength(1);
      expect(queue[0].conceptName).toBe('Merge Sort');
      expect(queue[0].isOverdue).toBe(true);
      expect(queue[0].masteryScore).toBe(0.45);
    });
  });
});
