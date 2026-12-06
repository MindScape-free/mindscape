import {
  validateLearningEventInput,
  recordLearningEvent,
  recordBatchLearningEvents,
  getLearningEventsForUser,
  logQuizAttemptEvents,
  LearningEventInput,
} from '@/lib/learning-events';
import { Quiz } from '@/ai/schemas/quiz-schema';

describe('Phase 4 — Learning Events (learning_events)', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = 'c1111111-1111-4111-8111-111111111111';
  const mockMapId = '22222222-2222-4222-8222-222222222222';
  const mockNodeId = '33333333-3333-4333-8333-333333333333';

  // ── 1. Validation & Schema Contracts ───────────────────────────────────────
  describe('validateLearningEventInput()', () => {
    it('accepts valid learning event inputs', () => {
      const valid: LearningEventInput = {
        userId: mockUserId,
        conceptId: mockConceptId,
        mapId: mockMapId,
        nodeId: mockNodeId,
        eventType: 'quiz_attempt',
        rating: 3,
        responseTimeMs: 450,
        cognitiveTier: 'remember',
        metadata: { questionId: 'q-1', option: 'A' },
      };

      const result = validateLearningEventInput(valid);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('accepts minimal required inputs without optional fields', () => {
      const minimal: LearningEventInput = {
        userId: mockUserId,
        eventType: 'recall_attempt',
        rating: 1,
      };

      const result = validateLearningEventInput(minimal);
      expect(result.valid).toBe(true);
    });

    it('rejects missing or blank userId', () => {
      expect(validateLearningEventInput({ eventType: 'quiz_attempt', rating: 3 }).valid).toBe(false);
      expect(validateLearningEventInput({ userId: '  ', eventType: 'quiz_attempt', rating: 3 }).valid).toBe(false);
    });

    it('rejects missing or blank eventType', () => {
      expect(validateLearningEventInput({ userId: mockUserId, eventType: '', rating: 3 }).valid).toBe(false);
      expect(validateLearningEventInput({ userId: mockUserId, eventType: '   ', rating: 3 }).valid).toBe(false);
    });

    it('rejects ratings outside 1..5 range or non-integers', () => {
      expect(validateLearningEventInput({ userId: mockUserId, eventType: 'quiz_attempt', rating: 0 }).valid).toBe(false);
      expect(validateLearningEventInput({ userId: mockUserId, eventType: 'quiz_attempt', rating: 6 }).valid).toBe(false);
      expect(validateLearningEventInput({ userId: mockUserId, eventType: 'quiz_attempt', rating: 2.5 }).valid).toBe(false);
    });

    it('rejects non-UUIDv4 identifiers for conceptId, mapId, and nodeId', () => {
      expect(
        validateLearningEventInput({
          userId: mockUserId,
          eventType: 'quiz_attempt',
          rating: 3,
          nodeId: 'legacy-node-id',
        }).valid
      ).toBe(false);

      expect(
        validateLearningEventInput({
          userId: mockUserId,
          eventType: 'quiz_attempt',
          rating: 3,
          conceptId: 'not-a-uuid',
        }).valid
      ).toBe(false);

      expect(
        validateLearningEventInput({
          userId: mockUserId,
          eventType: 'quiz_attempt',
          rating: 3,
          mapId: '12345',
        }).valid
      ).toBe(false);
    });

    it('rejects negative responseTimeMs', () => {
      expect(
        validateLearningEventInput({
          userId: mockUserId,
          eventType: 'quiz_attempt',
          rating: 3,
          responseTimeMs: -100,
        }).valid
      ).toBe(false);
    });
  });

  // ── 2. Immutability & Append-Only Contract ─────────────────────────────────
  describe('Append-Only Immutability Invariants', () => {
    it('does not export any mutation or deletion functions', () => {
      const moduleExports = require('@/lib/learning-events');
      expect(moduleExports.updateLearningEvent).toBeUndefined();
      expect(moduleExports.deleteLearningEvent).toBeUndefined();
      expect(moduleExports.updateEvent).toBeUndefined();
      expect(moduleExports.deleteEvent).toBeUndefined();
    });

    it('appends an immutable event record to the database', async () => {
      const mockSingle = jest.fn().mockResolvedValue({
        data: {
          id: 'e1111111-1111-4111-8111-111111111111',
          user_id: mockUserId,
          concept_id: mockConceptId,
          map_id: mockMapId,
          node_id: mockNodeId,
          event_type: 'quiz_attempt',
          rating: 3,
          response_time_ms: 1200,
          cognitive_tier: 'remember',
          metadata: { questionId: 'q-101' },
          created_at: '2026-09-13T12:00:00.000Z',
        },
        error: null,
      });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: mockSingle,
            }),
          }),
        }),
      };

      const record = await recordLearningEvent(mockSupabase as any, {
        userId: mockUserId,
        conceptId: mockConceptId,
        mapId: mockMapId,
        nodeId: mockNodeId,
        eventType: 'quiz_attempt',
        rating: 3,
        responseTimeMs: 1200,
        cognitiveTier: 'remember',
        metadata: { questionId: 'q-101' },
      });

      expect(record).not.toBeNull();
      expect(record?.id).toBe('e1111111-1111-4111-8111-111111111111');
      expect(record?.rating).toBe(3);
      expect(record?.eventType).toBe('quiz_attempt');
      expect(record?.conceptId).toBe(mockConceptId);
      expect(record?.createdAt).toBe('2026-09-13T12:00:00.000Z');
    });
  });

  // ── 3. Batch Telemetry Ingestion ──────────────────────────────────────────
  describe('recordBatchLearningEvents()', () => {
    it('returns empty array when given no inputs', async () => {
      const mockSupabase = { from: jest.fn() };
      const res = await recordBatchLearningEvents(mockSupabase as any, []);
      expect(res).toEqual([]);
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it('rejects the entire batch if any event fails validation', async () => {
      const mockSupabase = { from: jest.fn() };
      const events: LearningEventInput[] = [
        { userId: mockUserId, eventType: 'quiz_attempt', rating: 3 },
        { userId: mockUserId, eventType: 'quiz_attempt', rating: 99 }, // Invalid rating
      ];

      await expect(recordBatchLearningEvents(mockSupabase as any, events)).rejects.toThrow(
        /Invalid learning event at index 1/
      );
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it('inserts all valid events in a single database roundtrip', async () => {
      const mockRows = [
        {
          id: 'e1',
          user_id: mockUserId,
          concept_id: null,
          map_id: mockMapId,
          node_id: null,
          event_type: 'quiz_attempt',
          rating: 3,
          response_time_ms: null,
          cognitive_tier: 'remember',
          metadata: { qId: 1 },
          created_at: '2026-09-13T12:00:00.000Z',
        },
        {
          id: 'e2',
          user_id: mockUserId,
          concept_id: null,
          map_id: mockMapId,
          node_id: null,
          event_type: 'quiz_attempt',
          rating: 1,
          response_time_ms: null,
          cognitive_tier: 'remember',
          metadata: { qId: 2 },
          created_at: '2026-09-13T12:00:01.000Z',
        },
      ];

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockResolvedValue({ data: mockRows, error: null }),
          }),
        }),
      };

      const results = await recordBatchLearningEvents(mockSupabase as any, [
        { userId: mockUserId, mapId: mockMapId, eventType: 'quiz_attempt', rating: 3, metadata: { qId: 1 } },
        { userId: mockUserId, mapId: mockMapId, eventType: 'quiz_attempt', rating: 1, metadata: { qId: 2 } },
      ]);

      expect(results).toHaveLength(2);
      expect(results[0].rating).toBe(3);
      expect(results[1].rating).toBe(1);
    });
  });

  // ── 4. Quiz Telemetry & Concept Linking ────────────────────────────────────
  describe('logQuizAttemptEvents()', () => {
    const sampleQuiz: Quiz = {
      topic: 'Algorithms',
      difficulty: 'medium',
      questions: [
        {
          id: 'q-1',
          question: 'What is the time complexity of QuickSort average case?',
          options: [
            { id: 'A', text: 'O(n)' },
            { id: 'B', text: 'O(n log n)' },
            { id: 'C', text: 'O(n^2)' },
            { id: 'D', text: 'O(1)' },
          ],
          correctOptionId: 'B',
          conceptTag: 'Quick Sort',
          explanation: 'Average case is O(n log n).',
        },
        {
          id: 'q-2',
          question: 'What is the worst case of BubbleSort?',
          options: [
            { id: 'A', text: 'O(n log n)' },
            { id: 'B', text: 'O(n^2)' },
            { id: 'C', text: 'O(n)' },
            { id: 'D', text: 'O(2^n)' },
          ],
          correctOptionId: 'B',
          conceptTag: 'Bubble Sort',
          explanation: 'Worst case is quadratic.',
        },
      ],
    };

    it('maps quiz question attempts to atomic factual events with concept linking', async () => {
      let recordedPayloads: any[] = [];

      const mockSupabase = {
        from: jest.fn((table: string) => {
          if (table === 'concepts') {
            return {
              select: jest.fn().mockReturnValue({
                in: jest.fn().mockResolvedValue({
                  data: [
                    { id: mockConceptId, canonical_key: 'quick-sort' },
                  ],
                  error: null,
                }),
                eq: jest.fn().mockReturnValue({
                  in: jest.fn().mockResolvedValue({
                    data: [
                      { id: mockConceptId, canonical_key: 'quick-sort' },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'learning_events') {
            return {
              insert: jest.fn((payloads: any[]) => {
                recordedPayloads = payloads;
                return {
                  select: jest.fn().mockResolvedValue({
                    data: payloads.map((p, idx) => ({ ...p, id: `evt-${idx}`, created_at: new Date().toISOString() })),
                    error: null,
                  }),
                };
              }),
            };
          }
          return {};
        }),
      };

      const userAnswers = {
        'q-1': 'B', // Correct!
        'q-2': 'A', // Incorrect!
      };

      await logQuizAttemptEvents(
        mockSupabase as any,
        mockUserId,
        mockMapId,
        sampleQuiz,
        userAnswers,
        1500
      );

      expect(recordedPayloads).toHaveLength(2);

      // Question 1: Correct -> rating 3, concept linked
      expect(recordedPayloads[0].user_id).toBe(mockUserId);
      expect(recordedPayloads[0].map_id).toBe(mockMapId);
      expect(recordedPayloads[0].concept_id).toBe(mockConceptId);
      expect(recordedPayloads[0].rating).toBe(3);
      expect(recordedPayloads[0].metadata.isCorrect).toBe(true);
      expect(recordedPayloads[0].metadata.questionId).toBe('q-1');

      // Question 2: Incorrect -> rating 1, concept null (not found in concepts)
      expect(recordedPayloads[1].user_id).toBe(mockUserId);
      expect(recordedPayloads[1].map_id).toBe(mockMapId);
      expect(recordedPayloads[1].concept_id).toBeNull();
      expect(recordedPayloads[1].rating).toBe(1);
      expect(recordedPayloads[1].metadata.isCorrect).toBe(false);
      expect(recordedPayloads[1].metadata.conceptTag).toBe('Bubble Sort');
    });

    it('never throws or breaks caller if telemetry recording fails', async () => {
      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockRejectedValue(new Error('Network offline')),
            eq: jest.fn().mockReturnValue({
              in: jest.fn().mockRejectedValue(new Error('Network offline')),
            }),
          }),
        }),
      };

      // Must resolve cleanly without uncaught exception
      await expect(
        logQuizAttemptEvents(mockSupabase as any, mockUserId, mockMapId, sampleQuiz, { 'q-1': 'B' })
      ).resolves.toBeUndefined();
    });
  });

  // ── 5. Telemetry Querying ──────────────────────────────────────────────────
  describe('getLearningEventsForUser()', () => {
    it('queries learning events ordered by created_at desc', async () => {
      const mockEvents = [
        {
          id: 'e1',
          user_id: mockUserId,
          concept_id: mockConceptId,
          map_id: mockMapId,
          node_id: null,
          event_type: 'quiz_attempt',
          rating: 3,
          response_time_ms: 500,
          cognitive_tier: 'remember',
          metadata: {},
          created_at: '2026-09-13T12:05:00.000Z',
        },
      ];

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              order: jest.fn().mockResolvedValue({ data: mockEvents, error: null }),
            }),
          }),
        }),
      };

      const events = await getLearningEventsForUser(mockSupabase as any, mockUserId);
      expect(events).toHaveLength(1);
      expect(events[0].id).toBe('e1');
      expect(events[0].rating).toBe(3);
    });
  });
});
