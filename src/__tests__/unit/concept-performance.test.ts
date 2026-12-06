import {
  aggregatePerformanceFromEvents,
  getUserConceptPerformance,
  ConceptPerformanceRecord,
} from '@/lib/concept-performance';
import { LearningEventRecord } from '@/lib/learning-events';

describe('Phase 2 — Concept Performance Aggregation', () => {
  const conceptId = '550e8400-e29b-41d4-a716-446655440000';
  const userIdA = 'user-aaa-111';
  const userIdB = 'user-bbb-222';

  const makeEvent = (
    overrides: Partial<LearningEventRecord> = {}
  ): LearningEventRecord => ({
    id: 'evt-' + Math.random().toString(36).slice(2, 9),
    userId: userIdA,
    conceptId,
    mapId: 'map-111',
    nodeId: 'node-111',
    eventType: 'quiz_response',
    rating: 4,
    responseTimeMs: 2500,
    cognitiveTier: 'conceptual',
    metadata: {},
    createdAt: new Date('2026-10-02T10:00:00Z').toISOString(),
    ...overrides,
  });

  describe('aggregatePerformanceFromEvents (Pure Engine)', () => {
    it('returns zeroed record when there are no events', () => {
      const result = aggregatePerformanceFromEvents(conceptId, []);

      expect(result).toEqual({
        conceptId,
        attemptsCount: 0,
        correctCount: 0,
        incorrectCount: 0,
        accuracyRate: 0.0,
        avgRating: 0.0,
        latestRating: null,
        avgResponseTimeMs: 0.0,
        lastAttemptAt: null,
        lastSuccessAt: null,
        lastFailureAt: null,
        cognitiveTierDistribution: {},
      });
    });

    it('aggregates a single correct event (rating >= 3)', () => {
      const ev = makeEvent({
        rating: 4,
        responseTimeMs: 3000,
        cognitiveTier: 'recall',
        createdAt: '2026-10-02T10:00:00Z',
      });

      const result = aggregatePerformanceFromEvents(conceptId, [ev]);

      expect(result.attemptsCount).toBe(1);
      expect(result.correctCount).toBe(1);
      expect(result.incorrectCount).toBe(0);
      expect(result.accuracyRate).toBe(1.0);
      expect(result.avgRating).toBe(4.0);
      expect(result.latestRating).toBe(4);
      expect(result.avgResponseTimeMs).toBe(3000);
      expect(result.lastAttemptAt).toBe(ev.createdAt);
      expect(result.lastSuccessAt).toBe(ev.createdAt);
      expect(result.lastFailureAt).toBeNull();
      expect(result.cognitiveTierDistribution).toEqual({ recall: 1 });
    });

    it('aggregates a single incorrect event (rating < 3)', () => {
      const ev = makeEvent({
        rating: 2,
        responseTimeMs: 1500,
        cognitiveTier: 'application',
        createdAt: '2026-10-02T11:00:00Z',
      });

      const result = aggregatePerformanceFromEvents(conceptId, [ev]);

      expect(result.attemptsCount).toBe(1);
      expect(result.correctCount).toBe(0);
      expect(result.incorrectCount).toBe(1);
      expect(result.accuracyRate).toBe(0.0);
      expect(result.avgRating).toBe(2.0);
      expect(result.latestRating).toBe(2);
      expect(result.avgResponseTimeMs).toBe(1500);
      expect(result.lastAttemptAt).toBe(ev.createdAt);
      expect(result.lastSuccessAt).toBeNull();
      expect(result.lastFailureAt).toBe(ev.createdAt);
      expect(result.cognitiveTierDistribution).toEqual({ application: 1 });
    });

    it('aggregates mixed events across different maps, nodes, and tiers', () => {
      const events: LearningEventRecord[] = [
        makeEvent({
          mapId: 'map-1',
          nodeId: 'node-A',
          rating: 1, // failure
          responseTimeMs: 4000,
          cognitiveTier: 'recall',
          createdAt: '2026-10-02T08:00:00Z',
        }),
        makeEvent({
          mapId: 'map-2',
          nodeId: 'node-B',
          rating: 5, // success
          responseTimeMs: 2000,
          cognitiveTier: 'conceptual',
          createdAt: '2026-10-02T09:00:00Z',
        }),
        makeEvent({
          mapId: 'map-3',
          nodeId: 'node-C',
          rating: 3, // success
          responseTimeMs: 3000,
          cognitiveTier: 'recall',
          createdAt: '2026-10-02T10:00:00Z',
        }),
      ];

      const result = aggregatePerformanceFromEvents(conceptId, events);

      expect(result.attemptsCount).toBe(3);
      expect(result.correctCount).toBe(2);
      expect(result.incorrectCount).toBe(1);
      expect(result.accuracyRate).toBe(0.6667);
      expect(result.avgRating).toBe(3.0); // (1+5+3)/3 = 3.0
      expect(result.latestRating).toBe(3);
      expect(result.avgResponseTimeMs).toBe(3000); // (4000+2000+3000)/3 = 3000
      expect(result.lastAttemptAt).toBe('2026-10-02T10:00:00Z');
      expect(result.lastSuccessAt).toBe('2026-10-02T10:00:00Z');
      expect(result.lastFailureAt).toBe('2026-10-02T08:00:00Z');
      expect(result.cognitiveTierDistribution).toEqual({
        recall: 2,
        conceptual: 1,
      });
    });

    it('strictly respects the asOf temporal boundary', () => {
      const events: LearningEventRecord[] = [
        makeEvent({
          rating: 5,
          createdAt: '2026-10-02T08:00:00Z',
        }),
        makeEvent({
          rating: 1,
          createdAt: '2026-10-02T12:00:00Z', // After asOf
        }),
      ];

      const asOf = new Date('2026-10-02T10:00:00Z');
      const result = aggregatePerformanceFromEvents(conceptId, events, asOf);

      expect(result.attemptsCount).toBe(1);
      expect(result.correctCount).toBe(1);
      expect(result.lastAttemptAt).toBe('2026-10-02T08:00:00Z');
    });

    it('filters out events for different concepts', () => {
      const otherConceptId = '770e8400-e29b-41d4-a716-446655440002';
      const events: LearningEventRecord[] = [
        makeEvent({ conceptId, rating: 5 }),
        makeEvent({ conceptId: otherConceptId, rating: 1 }),
      ];

      const result = aggregatePerformanceFromEvents(conceptId, events);

      expect(result.attemptsCount).toBe(1);
      expect(result.correctCount).toBe(1);
      expect(result.incorrectCount).toBe(0);
    });
  });

  describe('getUserConceptPerformance (Database RPC Client)', () => {
    const mockRpc = jest.fn();
    const mockSupabase = { rpc: mockRpc } as any;

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('calls get_user_concept_performance RPC and maps result', async () => {
      mockRpc.mockResolvedValueOnce({
        data: [
          {
            concept_id: conceptId,
            user_id: userIdA,
            attempts_count: 5,
            correct_count: 4,
            incorrect_count: 1,
            accuracy_rate: 0.8,
            avg_rating: 4.2,
            latest_rating: 5,
            avg_response_time_ms: 2200,
            last_attempt_at: '2026-10-02T12:00:00Z',
            last_success_at: '2026-10-02T12:00:00Z',
            last_failure_at: '2026-10-01T09:00:00Z',
            cognitive_tier_distribution: { conceptual: 3, recall: 2 },
          },
        ],
        error: null,
      });

      const perf = await getUserConceptPerformance(mockSupabase, conceptId);

      expect(mockRpc).toHaveBeenCalledWith('get_user_concept_performance', expect.objectContaining({
        p_concept_id: conceptId,
      }));

      expect(perf).not.toBeNull();
      expect(perf!.attemptsCount).toBe(5);
      expect(perf!.correctCount).toBe(4);
      expect(perf!.accuracyRate).toBe(0.8);
      expect(perf!.latestRating).toBe(5);
      expect(perf!.cognitiveTierDistribution).toEqual({ conceptual: 3, recall: 2 });
    });

    it('returns null when RPC returns empty array', async () => {
      mockRpc.mockResolvedValueOnce({ data: [], error: null });

      const perf = await getUserConceptPerformance(mockSupabase, conceptId);
      expect(perf).toBeNull();
    });

    it('throws error when RPC returns an error', async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { message: 'DB connection error' },
      });

      await expect(getUserConceptPerformance(mockSupabase, conceptId)).rejects.toThrow(
        'DB connection error'
      );
    });
  });
});
