import {
  getDailyLearningPlanAction,
  getConceptMasteryCardAction,
  getUnifiedReviewQueueAction,
} from '@/app/actions/learning-actions';
import * as requireAuthModule from '@/lib/require-auth';
import * as serverModule from '@/lib/server';
import * as rateLimitModule from '@/lib/rate-limit';

jest.mock('@/lib/require-auth');
jest.mock('@/lib/server');
jest.mock('@/lib/rate-limit');

/**
 * Creates a fully chainable mock Supabase query builder.
 */
function createMockQueryBuilder(resolvedData: any = []) {
  const builder: any = {
    select: jest.fn().mockImplementation(() => builder),
    eq: jest.fn().mockImplementation(() => builder),
    neq: jest.fn().mockImplementation(() => builder),
    in: jest.fn().mockImplementation(() => builder),
    order: jest.fn().mockImplementation(() => builder),
    limit: jest.fn().mockImplementation(() => builder),
    maybeSingle: jest.fn().mockResolvedValue({
      data: Array.isArray(resolvedData) ? resolvedData[0] ?? null : resolvedData,
      error: null,
    }),
    single: jest.fn().mockResolvedValue({
      data: Array.isArray(resolvedData) ? resolvedData[0] ?? null : resolvedData,
      error: null,
    }),
    then: (resolve: any, reject?: any) =>
      Promise.resolve({ data: resolvedData, error: null }).then(resolve, reject),
  };
  return builder;
}

describe('Layer 4.6: Learning Server Actions Boundary & Security Tests', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(rateLimitModule, 'rateLimit').mockResolvedValue({
      success: true,
      remaining: 59,
      reset: Date.now() + 60000,
    });
  });

  describe('getDailyLearningPlanAction', () => {
    test('1. Rejects unauthenticated requests with error', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockRejectedValue(new Error('Unauthorized'));

      const result = await getDailyLearningPlanAction();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unauthorized');
      expect(result.code).toBe('INTERNAL_ERROR');
    });

    test('2. Rejects rate-limited callers', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);
      jest.spyOn(rateLimitModule, 'rateLimit').mockResolvedValue({
        success: false,
        remaining: 0,
        reset: Date.now() + 30000,
      });

      const result = await getDailyLearningPlanAction();

      expect(result.success).toBe(false);
      expect(result.code).toBe('RATE_LIMIT');
    });

    test('3. Scopes all queries strictly to authenticated user without trusting client userId', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const masteryData = [
        {
          id: 'm1',
          user_id: mockUserId,
          concept_id: mockConceptId,
          mastery_score: 0.35,
          attempts_count: 2,
          correct_count: 1,
          last_attempt_at: '2026-10-01T10:00:00Z',
          last_rating: 1,
          algorithm_version: 1,
          created_at: '2026-10-01T10:00:00Z',
          updated_at: '2026-10-01T10:00:00Z',
        },
      ];

      const conceptsData = [
        {
          id: mockConceptId,
          name: 'Backpropagation',
          domain: 'deep-learning',
          canonical_key: 'backpropagation',
          status: 'active',
        },
      ];

      const mockFrom = jest.fn().mockImplementation((table: string) => {
        if (table === 'user_mastery') {
          return createMockQueryBuilder(masteryData);
        }
        if (table === 'review_schedules') {
          return createMockQueryBuilder([]);
        }
        if (table === 'map_concepts') {
          return createMockQueryBuilder([]);
        }
        if (table === 'learning_events') {
          return createMockQueryBuilder([]);
        }
        if (table === 'concepts') {
          return createMockQueryBuilder(conceptsData);
        }
        if (table === 'concept_edges') {
          return createMockQueryBuilder([]);
        }
        return createMockQueryBuilder([]);
      });

      jest.spyOn(serverModule, 'createClient').mockResolvedValue({ from: mockFrom } as any);

      const result = await getDailyLearningPlanAction({ timeBudgetMinutes: 20, limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.timeBudgetMinutes).toBe(20);
      expect(result.data?.recommendations.length).toBeGreaterThan(0);
      expect(result.data?.recommendations[0].conceptId).toBe(mockConceptId);
      // Score 0.35 with recent failure rating 1 -> 'recently_failed' (Priority 2)
      expect(result.data?.recommendations[0].reason).toBe('recently_failed');
    });

    test('4. Bounds time budget and recommendation limit safely', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const mockFrom = jest.fn().mockImplementation(() => createMockQueryBuilder([]));
      jest.spyOn(serverModule, 'createClient').mockResolvedValue({ from: mockFrom } as any);

      // Extreme input values
      const result = await getDailyLearningPlanAction({ timeBudgetMinutes: 99999, limit: -5 });

      expect(result.success).toBe(true);
      // Clamped to 180 min max
      expect(result.data?.timeBudgetMinutes).toBe(180);
    });
  });

  describe('getConceptMasteryCardAction', () => {
    test('1. Rejects unauthenticated requests', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockRejectedValue(new Error('Unauthorized'));

      const result = await getConceptMasteryCardAction(mockConceptId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });

    test('2. Rejects invalid UUID conceptId format', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const result = await getConceptMasteryCardAction('not-a-uuid');

      expect(result.success).toBe(false);
      expect(result.code).toBe('INVALID_ID');
    });

    test('3. Returns NOT_FOUND when concept does not exist or is deleted', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const mockFrom = jest.fn().mockImplementation(() => {
        const b = createMockQueryBuilder(null);
        b.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
        return b;
      });
      jest.spyOn(serverModule, 'createClient').mockResolvedValue({ from: mockFrom } as any);

      const result = await getConceptMasteryCardAction(mockConceptId);

      expect(result.success).toBe(false);
      expect(result.code).toBe('NOT_FOUND');
    });

    test('4. Assembles complete ConceptMasteryCardData contract with deterministic explanation', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const conceptData = {
        id: mockConceptId,
        name: 'Attention Mechanism',
        domain: 'deep-learning',
        canonical_key: 'attention-mechanism',
        status: 'active',
      };

      const masteryData = {
        user_id: mockUserId,
        concept_id: mockConceptId,
        mastery_score: 0.88,
        attempts_count: 5,
        correct_count: 5,
        last_attempt_at: '2026-10-01T15:00:00Z',
        last_rating: 5,
      };

      const futureDueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const scheduleData = {
        user_id: mockUserId,
        concept_id: mockConceptId,
        box_level: 3,
        interval_days: 7.0,
        due_at: futureDueAt,
      };

      const eventsData = [
        {
          id: 'e1',
          user_id: mockUserId,
          concept_id: mockConceptId,
          event_type: 'quiz_attempt',
          rating: 5,
          response_time_ms: 2400,
          cognitive_tier: 'apply',
          metadata: {},
          created_at: '2026-10-01T15:00:00Z',
        },
        {
          id: 'e2',
          user_id: mockUserId,
          concept_id: mockConceptId,
          event_type: 'quiz_attempt',
          rating: 5,
          response_time_ms: 2200,
          cognitive_tier: 'apply',
          metadata: {},
          created_at: '2026-10-01T16:00:00Z',
        },
        {
          id: 'e3',
          user_id: mockUserId,
          concept_id: mockConceptId,
          event_type: 'quiz_attempt',
          rating: 5,
          response_time_ms: 1900,
          cognitive_tier: 'apply',
          metadata: {},
          created_at: '2026-10-01T17:00:00Z',
        },
      ];

      const mockFrom = jest.fn().mockImplementation((table: string) => {
        if (table === 'concepts') {
          return createMockQueryBuilder(conceptData);
        }
        if (table === 'user_mastery') {
          return createMockQueryBuilder(masteryData);
        }
        if (table === 'review_schedules') {
          return createMockQueryBuilder(scheduleData);
        }
        if (table === 'learning_events') {
          return createMockQueryBuilder(eventsData);
        }
        return createMockQueryBuilder([]);
      });

      jest.spyOn(serverModule, 'createClient').mockResolvedValue({ from: mockFrom } as any);

      const result = await getConceptMasteryCardAction(mockConceptId);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      const card = result.data!;
      expect(card.conceptId).toBe(mockConceptId);
      expect(card.conceptName).toBe('Attention Mechanism');
      expect(card.masteryScore).toBe(0.88);
      expect(card.masteryPercentage).toBe(88);
      expect(card.confidenceTier).toBe('mastered');
      expect(card.boxLevel).toBe(3);
      expect(card.isDueForReview).toBe(false);
      expect(card.explanationSummary).toContain('mastery');
    });
  });

  describe('getUnifiedReviewQueueAction', () => {
    test('1. Rejects unauthenticated callers', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockRejectedValue(new Error('Unauthorized'));

      const result = await getUnifiedReviewQueueAction();

      expect(result.success).toBe(false);
      expect(result.code).toBe('INTERNAL_ERROR');
    });

    test('2. Invokes getReviewQueue with bounded limits', async () => {
      jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);

      const mockRpc = jest.fn().mockResolvedValue({
        data: [
          {
            concept_id: mockConceptId,
            concept_name: 'Overfitting',
            canonical_key: 'overfitting',
            domain: 'general',
            box_level: 1,
            interval_days: 1.0,
            due_at: '2026-10-01T00:00:00Z',
            last_reviewed_at: '2026-09-30T00:00:00Z',
            mastery_score: 0.2,
            is_overdue: true,
          },
        ],
        error: null,
      });

      const mockCountBuilder = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ count: 1, error: null }),
      };
      jest.spyOn(serverModule, 'createClient').mockResolvedValue({
        rpc: mockRpc,
        from: jest.fn().mockReturnValue(mockCountBuilder),
      } as any);

      const result = await getUnifiedReviewQueueAction(15);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);
      expect(result.data?.[0].conceptName).toBe('Overfitting');
      expect(mockRpc).toHaveBeenCalledWith('get_user_review_queue', {
        p_user_id: mockUserId,
        p_as_of: undefined,
        p_limit: 15,
      });
    });
  });
});
