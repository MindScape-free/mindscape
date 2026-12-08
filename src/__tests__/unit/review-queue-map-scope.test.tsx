import { render, screen, waitFor } from '@testing-library/react';
import { getUnifiedReviewQueueAction } from '@/app/actions/learning-actions';
import { useReviewQueue } from '@/hooks/learning/useReviewQueue';
import * as requireAuthModule from '@/lib/require-auth';
import * as serverModule from '@/lib/server';
import * as rateLimitModule from '@/lib/rate-limit';

jest.mock('@/lib/require-auth');
jest.mock('@/lib/server');
jest.mock('@/lib/rate-limit');

function createMockQueryBuilder(resolvedData: any = []) {
  const builder: any = {
    select: jest.fn().mockImplementation(() => builder),
    eq: jest.fn().mockImplementation(() => builder),
    neq: jest.fn().mockImplementation(() => builder),
    in: jest.fn().mockImplementation(() => builder),
    order: jest.fn().mockImplementation(() => builder),
    limit: jest.fn().mockImplementation(() => builder),
    then: (resolve: any, reject?: any) =>
      Promise.resolve({ data: resolvedData, error: null }).then(resolve, reject),
  };
  return builder;
}

describe('Active-map scoped Review Due queue', () => {
  const mockUserId = '11111111-1111-4111-8111-111111111111';
  const mockConceptId = '22222222-2222-4222-8222-222222222222';
  const mockMapId = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(requireAuthModule, 'requireAuth').mockResolvedValue(mockUserId);
    jest.spyOn(rateLimitModule, 'rateLimit').mockResolvedValue({
      success: true,
      remaining: 59,
      reset: Date.now() + 60000,
    });
  });

  it('returns empty queue without querying global RPC when mapId is pending or public', async () => {
    const mockRpc = jest.fn();
    jest.spyOn(serverModule, 'createClient').mockResolvedValue({ rpc: mockRpc } as any);

    const pendingRes = await getUnifiedReviewQueueAction(20, 'pending');
    expect(pendingRes).toEqual({ success: true, data: [], totalSchedulesCount: 0 });

    const publicRes = await getUnifiedReviewQueueAction(20, 'public_abc');
    expect(publicRes).toEqual({ success: true, data: [], totalSchedulesCount: 0 });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns empty queue when active map has no indexed concepts in map_concepts', async () => {
    const mockRpc = jest.fn();
    const emptyMapConcepts = createMockQueryBuilder([]);
    const mockFrom = jest.fn(() => emptyMapConcepts);

    jest.spyOn(serverModule, 'createClient').mockResolvedValue({ from: mockFrom, rpc: mockRpc } as any);

    const res = await getUnifiedReviewQueueAction(20, mockMapId);
    expect(res).toEqual({ success: true, data: [], totalSchedulesCount: 0 });
    expect(mockFrom).toHaveBeenCalledWith('map_concepts');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('returns only due and scheduled concepts linked to the active mapId', async () => {
    const mockRpc = jest.fn();
    const mapConceptsBuilder = createMockQueryBuilder([
      {
        id: 'mc-1',
        user_id: mockUserId,
        map_id: mockMapId,
        node_id: 'node-1',
        concept_id: mockConceptId,
        relationship_type: 'covers',
        created_at: '2026-12-01T00:00:00Z',
        concepts: { name: 'Kryptonite' },
      },
    ]);

    const reviewSchedulesCountBuilder: any = {
      select: jest.fn().mockImplementation(() => reviewSchedulesCountBuilder),
      eq: jest.fn().mockImplementation(() => reviewSchedulesCountBuilder),
      in: jest.fn().mockImplementation(() => reviewSchedulesCountBuilder),
      then: (resolve: any, reject?: any) =>
        Promise.resolve({ count: 1, error: null }).then(resolve, reject),
    };

    const reviewSchedulesDataBuilder = createMockQueryBuilder([
      {
        concept_id: mockConceptId,
        box_level: 1,
        interval_days: 1,
        due_at: '2026-10-01T00:00:00Z',
        last_reviewed_at: '2026-09-30T00:00:00Z',
      },
    ]);

    const conceptsBuilder = createMockQueryBuilder([
      {
        id: mockConceptId,
        name: 'Kryptonite',
        canonical_key: 'comics:kryptonite',
        domain: 'comics',
        status: 'active',
      },
    ]);

    const masteryBuilder = createMockQueryBuilder([
      {
        concept_id: mockConceptId,
        mastery_score: 0.4,
      },
    ]);

    let scheduleCallCount = 0;
    const mockFrom = jest.fn((table: string) => {
      if (table === 'map_concepts') return mapConceptsBuilder;
      if (table === 'review_schedules') {
        scheduleCallCount += 1;
        return scheduleCallCount === 1
          ? reviewSchedulesCountBuilder
          : reviewSchedulesDataBuilder;
      }
      if (table === 'concepts') return conceptsBuilder;
      if (table === 'user_mastery') return masteryBuilder;
      return createMockQueryBuilder([]);
    });

    jest
      .spyOn(serverModule, 'createClient')
      .mockResolvedValue({ from: mockFrom, rpc: mockRpc } as any);

    const res = await getUnifiedReviewQueueAction(20, mockMapId);
    expect(res.success).toBe(true);
    expect(res.totalSchedulesCount).toBe(1);
    expect(res.data).toHaveLength(1);
    expect(res.data?.[0]).toMatchObject({
      conceptId: mockConceptId,
      conceptName: 'Kryptonite',
      masteryScore: 0.4,
      isOverdue: true,
    });
    expect(reviewSchedulesCountBuilder.in).toHaveBeenCalledWith('concept_id', [mockConceptId]);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('useReviewQueue returns 0 due cards when scopeToMap is true and mapId is not saved yet', async () => {
    const mockRpc = jest.fn();
    jest.spyOn(serverModule, 'createClient').mockResolvedValue({ rpc: mockRpc } as any);

    function Harness({ mapId }: { mapId: string | null }) {
      const state = useReviewQueue({ autoFetch: true, scopeToMap: true, mapId });
      return (
        <div>
          <span data-testid="due">{state.dueNow.length}</span>
          <span data-testid="no-sched">{String(state.hasNoSchedules)}</span>
        </div>
      );
    }

    render(<Harness mapId={null} />);

    await waitFor(() => {
      expect(screen.getByTestId('due')).toHaveTextContent('0');
      expect(screen.getByTestId('no-sched')).toHaveTextContent('true');
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('useReviewQueue deduplicates immediate map-knowledge-indexed events after initial scoped fetch', async () => {
    const mockFrom = jest.fn(() => createMockQueryBuilder([]));
    const supabaseMock = {
      from: mockFrom,
      rpc: jest.fn(),
    };
    jest.spyOn(serverModule, 'createClient').mockResolvedValue(supabaseMock as any);

    function Harness({ activeMapId }: { activeMapId: string }) {
      const state = useReviewQueue({ autoFetch: true, scopeToMap: true, mapId: activeMapId });
      return <span data-testid="loading">{String(state.isLoading)}</span>;
    }

    render(<Harness activeMapId={mockMapId} />);

    // Dispatch immediate indexed event while initial fetch is in-flight
    window.dispatchEvent(
      new CustomEvent('mindscape:map-knowledge-indexed', { detail: { mapId: mockMapId } })
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    // Dispatch again right after completion (within cooldown)
    window.dispatchEvent(
      new CustomEvent('mindscape:map-knowledge-indexed', { detail: { mapId: mockMapId } })
    );

    await waitFor(() => {
      expect(mockFrom).toHaveBeenCalledTimes(1);
    });
  });
});
