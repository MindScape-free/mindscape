import {
  completeCardReview,
  CompleteCardReviewResult,
} from '@/lib/review-engine';

/**
 * Phase 13 — Complete Card Review (Contract C16)
 *
 * 7-Case Security / Concurrency Matrix — Unit (Wrapper) Tests
 *
 * Tests the TypeScript client wrapper against the R6 specification:
 * 1. Happy path: due concept is reviewed, event recorded, projections updated
 * 2. Ineligible (not yet due): RPC throws ineligible exception
 * 3. Already applied: 60-second retry absorption returns alreadyApplied = true
 * 4. Ineligible (no schedule): RPC throws ineligible exception
 * 5. Input validation: invalid rating rejected client-side
 * 6. Input validation: missing userId/conceptId rejected client-side
 * 7. Concurrent duplicate: second attempt returns alreadyApplied = true or ineligible
 */
describe('Phase 13 — Complete Card Review (Contract C16) — Unit Tests', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = 'c1111111-1111-4111-8111-111111111111';

  // ── Case 1: Happy Path — Due concept reviewed successfully ─────────────
  describe('Case 1: Happy Path — Recorded', () => {
    it('records a card_review event and returns updated mastery and box when concept is due', async () => {
      const rpcResponse = [
        {
          event_id: 'e1111111-1111-4111-8111-111111111111',
          already_applied: false,
          resulting_mastery: 0.85,
          new_box_level: 3,
          event_created_at: '2026-09-19T12:00:00.000Z',
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: rpcResponse, error: null }),
      };

      const result = await completeCardReview(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        4
      );

      // Verify RPC was called with exact R6 contract parameters (no response_time_ms)
      expect(mockSupabase.rpc).toHaveBeenCalledWith('complete_card_review', {
        p_user_id: mockUserId,
        p_concept_id: mockConceptId,
        p_rating: 4,
      });

      // Verify response mapping
      expect(result.eventId).toBe('e1111111-1111-4111-8111-111111111111');
      expect(result.alreadyApplied).toBe(false);
      expect(result.resultingMasteryScore).toBe(0.85);
      expect(result.newBoxLevel).toBe(3);
      expect(result.eventCreatedAt).toBe('2026-09-19T12:00:00.000Z');
    });

    it('accepts rating=1 (failure) and returns recorded with box reset to 1', async () => {
      const rpcResponse = [
        {
          event_id: 'e2222222-2222-4222-8222-222222222222',
          already_applied: false,
          resulting_mastery: 0.2,
          new_box_level: 1,
          event_created_at: '2026-09-19T12:00:00.000Z',
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: rpcResponse, error: null }),
      };

      const result = await completeCardReview(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        1
      );

      expect(result.alreadyApplied).toBe(false);
      expect(result.newBoxLevel).toBe(1);
      expect(result.resultingMasteryScore).toBe(0.2);
    });

    it('does not send response_time_ms (removed per R6 contract)', async () => {
      const rpcResponse = [
        {
          event_id: 'e3333333-3333-4333-8333-333333333333',
          already_applied: false,
          resulting_mastery: 0.5,
          new_box_level: 2,
          event_created_at: '2026-09-19T12:00:00.000Z',
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: rpcResponse, error: null }),
      };

      await completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3);

      // R6 contract: exactly 3 parameters, no response_time_ms
      const calledWith = mockSupabase.rpc.mock.calls[0][1];
      expect(calledWith).toEqual({
        p_user_id: mockUserId,
        p_concept_id: mockConceptId,
        p_rating: 3,
      });
      expect(calledWith).not.toHaveProperty('p_response_time_ms');
    });
  });

  // ── Case 2: Ineligible — Concept not yet due ───────────────────────────
  describe('Case 2: Ineligible — Not Yet Due', () => {
    it('throws error when concept review is not yet due', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'ineligible: review is not yet due', code: 'P0001' },
        }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 4)
      ).rejects.toThrow(/ineligible: review is not yet due/i);
    });
  });

  // ── Case 3: Already Applied — 60-Second Retry Absorption ───────────────
  describe('Case 3: Already Applied — 60-Second Retry Absorption', () => {
    it('returns alreadyApplied = true when review is within 60s window', async () => {
      const rpcResponse = [
        {
          event_id: null,
          already_applied: true,
          resulting_mastery: 0.75,
          new_box_level: 2,
          event_created_at: '2026-09-19T11:59:45.000Z',
        },
      ];

      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: rpcResponse, error: null }),
      };

      const result = await completeCardReview(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        4
      );

      expect(result.alreadyApplied).toBe(true);
      expect(result.eventId).toBeNull();
      expect(result.resultingMasteryScore).toBe(0.75);
      expect(result.newBoxLevel).toBe(2);
    });
  });

  // ── Case 4: Ineligible — No Review Schedule ────────────────────────────
  describe('Case 4: Ineligible — No Review Schedule', () => {
    it('throws error when concept has no review schedule', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'ineligible: no review schedule exists for this concept', code: 'P0001' },
        }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow(/ineligible: no review schedule exists/i);
    });
  });

  // ── Case 5: Client-Side Validation — Invalid Rating ────────────────────
  describe('Case 5: Client-Side Validation — Invalid Rating', () => {
    const mockSupabase = { rpc: jest.fn() };

    it('throws on rating < 1', async () => {
      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 0)
      ).rejects.toThrow('rating must be an integer between 1 and 5');
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('throws on rating > 5', async () => {
      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 6)
      ).rejects.toThrow('rating must be an integer between 1 and 5');
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });

    it('throws on non-integer rating', async () => {
      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3.5)
      ).rejects.toThrow('rating must be an integer between 1 and 5');
      expect(mockSupabase.rpc).not.toHaveBeenCalled();
    });
  });

  // ── Case 6: Client-Side Validation — Missing Parameters ────────────────
  describe('Case 6: Client-Side Validation — Missing Parameters', () => {
    const mockSupabase = { rpc: jest.fn() };

    it('throws on empty userId', async () => {
      await expect(
        completeCardReview(mockSupabase as any, '', mockConceptId, 3)
      ).rejects.toThrow('completeCardReview requires a valid Supabase client, userId, and conceptId');
    });

    it('throws on empty conceptId', async () => {
      await expect(
        completeCardReview(mockSupabase as any, mockUserId, '', 3)
      ).rejects.toThrow('completeCardReview requires a valid Supabase client, userId, and conceptId');
    });

    it('throws on null supabase client', async () => {
      await expect(
        completeCardReview(null as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow('completeCardReview requires a valid Supabase client, userId, and conceptId');
    });

    it('throws when supabase.rpc is not a function', async () => {
      await expect(
        completeCardReview({} as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow('completeCardReview requires a valid Supabase client, userId, and conceptId');
    });
  });

  // ── Case 7: Concurrent Duplicate — Serialization Handling ─────────────
  describe('Case 7: Concurrent Duplicate — Absorption', () => {
    it('concurrent duplicate absorbed via alreadyApplied: true', async () => {
      const mockSupabase = {
        rpc: jest
          .fn()
          .mockResolvedValueOnce({
            data: [
              {
                event_id: 'e1111111-1111-4111-8111-111111111111',
                already_applied: false,
                resulting_mastery: 0.7,
                new_box_level: 2,
                event_created_at: '2026-09-19T12:00:00.000Z',
              },
            ],
            error: null,
          })
          .mockResolvedValueOnce({
            data: [
              {
                event_id: null,
                already_applied: true,
                resulting_mastery: 0.7,
                new_box_level: 2,
                event_created_at: '2026-09-19T12:00:00.000Z',
              },
            ],
            error: null,
          }),
      };

      const result1 = await completeCardReview(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        4
      );
      const result2 = await completeCardReview(
        mockSupabase as any,
        mockUserId,
        mockConceptId,
        4
      );

      expect(result1.alreadyApplied).toBe(false);
      expect(result1.eventId).toBe('e1111111-1111-4111-8111-111111111111');
      expect(result2.alreadyApplied).toBe(true);
      expect(result2.eventId).toBeNull();
      expect(result2.resultingMasteryScore).toBe(result1.resultingMasteryScore);
    });

    it('throws if schedule is no longer due post-lock outside retry window', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'ineligible: review is no longer due', code: 'P0001' },
        }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 4)
      ).rejects.toThrow(/ineligible: review is no longer due/i);
    });
  });

  // ── RPC Error Handling ──────────────────────────────────────────────────
  describe('RPC Error Handling', () => {
    it('throws when RPC returns an unauthorized error', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({
          data: null,
          error: {
            message: 'unauthorized: caller does not own the supplied user_id',
            code: 'P0001',
          },
        }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow('unauthorized: caller does not own the supplied user_id');
    });

    it('throws when RPC returns empty array', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow('[review-engine] complete_card_review returned no rows');
    });

    it('throws when RPC returns null data without error', async () => {
      const mockSupabase = {
        rpc: jest.fn().mockResolvedValue({ data: null, error: null }),
      };

      await expect(
        completeCardReview(mockSupabase as any, mockUserId, mockConceptId, 3)
      ).rejects.toThrow('[review-engine] complete_card_review returned no rows');
    });
  });

  // ── Type Completeness ──────────────────────────────────────────────────
  describe('Type Completeness', () => {
    it('CompleteCardReviewResult correctly maps all RETURNS TABLE columns', () => {
      const result: CompleteCardReviewResult = {
        eventId: 'e1111111-1111-4111-8111-111111111111',
        alreadyApplied: false,
        resultingMasteryScore: 0.85,
        newBoxLevel: 3,
        eventCreatedAt: '2026-09-19T12:00:00.000Z',
      };

      expect(result.eventId).toBeDefined();
      expect(typeof result.alreadyApplied).toBe('boolean');
      expect(typeof result.resultingMasteryScore).toBe('number');
      expect(typeof result.newBoxLevel).toBe('number');
      expect(typeof result.eventCreatedAt).toBe('string');
    });
  });
});
