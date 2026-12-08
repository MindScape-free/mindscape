'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  getUnifiedReviewQueueAction,
  completeCardReviewAction,
  verifyReviewSubmissionAction,
} from '@/app/actions/learning-actions';
import { ReviewQueueItem, CompleteCardReviewResult } from '@/lib/review-engine';

const MAP_KNOWLEDGE_INDEXED_EVENT = 'mindscape:map-knowledge-indexed';
const REVIEW_QUEUE_COOLDOWN_MS = 2000;

export interface UseReviewQueueOptions {
  limit?: number;
  autoFetch?: boolean;
  mapId?: string | null;
  scopeToMap?: boolean;
}

function isTrackableMapId(mapId?: string | null): mapId is string {
  return Boolean(
    mapId &&
      typeof mapId === 'string' &&
      mapId !== 'pending' &&
      !mapId.startsWith('share_') &&
      !mapId.startsWith('public_')
  );
}

export function useReviewQueue(options: UseReviewQueueOptions = {}) {
  const { limit = 20, autoFetch = true, mapId = null, scopeToMap = false } = options;
  const hasScopedMap = !scopeToMap || isTrackableMapId(mapId);

  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [dueNow, setDueNow] = useState<ReviewQueueItem[]>([]);
  const [upcoming, setUpcoming] = useState<ReviewQueueItem[]>([]);
  const [totalSchedulesCount, setTotalSchedulesCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(autoFetch && hasScopedMap);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof getUnifiedReviewQueueAction>;
  } | null>(null);
  const lastFetchedRef = useRef<{ key: string; at: number } | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const applyQueueData = useCallback((items: ReviewQueueItem[], totalCount?: number) => {
    const now = Date.now();
    setQueue(items);
    setDueNow(items.filter((item) => new Date(item.dueAt).getTime() <= now));
    setUpcoming(items.filter((item) => new Date(item.dueAt).getTime() > now));
    if (typeof totalCount === 'number') {
      setTotalSchedulesCount(totalCount);
    }
  }, []);

  const fetchQueue = useCallback(
    async (fetchOptions?: { force?: boolean; isCancelled?: () => boolean }) => {
      const force = fetchOptions?.force ?? false;
      const isCancelled = fetchOptions?.isCancelled ?? (() => !isMountedRef.current);

      if (scopeToMap && !isTrackableMapId(mapId)) {
        if (!isCancelled()) {
          applyQueueData([], 0);
          setIsLoading(false);
        }
        return;
      }

      const scopedMapId = scopeToMap ? (mapId as string) : undefined;
      const key = `${limit}:${scopedMapId ?? '__all__'}`;

      if (
        !force &&
        lastFetchedRef.current?.key === key &&
        Date.now() - lastFetchedRef.current.at < REVIEW_QUEUE_COOLDOWN_MS
      ) {
        if (!isCancelled()) {
          setIsLoading(false);
        }
        return;
      }

      let requestPromise: ReturnType<typeof getUnifiedReviewQueueAction>;
      if (!force && inFlightRef.current?.key === key) {
        requestPromise = inFlightRef.current.promise;
      } else {
        if (!isCancelled()) {
          setIsLoading(true);
          setError(null);
        }
        requestPromise = getUnifiedReviewQueueAction(limit, scopedMapId);
        inFlightRef.current = { key, promise: requestPromise };
      }

      try {
        const res = await requestPromise;
        if (inFlightRef.current?.promise === requestPromise) {
          inFlightRef.current = null;
          lastFetchedRef.current = { key, at: Date.now() };
        }
        if (isCancelled()) return;
        if (res.success && res.data) {
          applyQueueData(res.data, res.totalSchedulesCount);
        } else {
          setError(res.error || 'Failed to load review queue.');
        }
      } catch (err: any) {
        if (inFlightRef.current?.promise === requestPromise) {
          inFlightRef.current = null;
        }
        if (isCancelled()) return;
        setError(err?.message || 'An unexpected error occurred while loading the review queue.');
      } finally {
        if (!isCancelled()) {
          setIsLoading(false);
        }
      }
    },
    [limit, mapId, scopeToMap, applyQueueData]
  );

  useEffect(() => {
    let ignore = false;
    if (autoFetch && hasScopedMap) {
      void fetchQueue({ isCancelled: () => ignore || !isMountedRef.current });
    }
    return () => {
      ignore = true;
    };
  }, [autoFetch, hasScopedMap, fetchQueue]);

  useEffect(() => {
    if (!autoFetch || !scopeToMap || !isTrackableMapId(mapId) || typeof window === 'undefined') {
      return;
    }
    const handleIndexed = (event: Event) => {
      const customEvent = event as CustomEvent<{ mapId?: string }>;
      if (customEvent.detail?.mapId === mapId) {
        void fetchQueue();
      }
    };
    window.addEventListener(MAP_KNOWLEDGE_INDEXED_EVENT, handleIndexed);
    return () => {
      window.removeEventListener(MAP_KNOWLEDGE_INDEXED_EVENT, handleIndexed);
    };
  }, [autoFetch, scopeToMap, mapId, fetchQueue]);

  const submitReview = useCallback(
    async (
      conceptId: string,
      rating: number,
      responseTimeMs?: number
    ): Promise<CompleteCardReviewResult | null> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const res = await completeCardReviewAction(conceptId, rating, responseTimeMs);
        if (res.success && res.data) {
          // Re-fetch queue to reflect new due schedule
          await fetchQueue({ force: true });
          return res.data;
        } else {
          setError(res.error || 'Failed to submit review.');
          return null;
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to submit review.');
        return null;
      } finally {
        setIsSubmitting(false);
      }
    },
    [fetchQueue]
  );

  const refresh = useCallback(() => fetchQueue({ force: true }), [fetchQueue]);

  const effectiveQueue = hasScopedMap ? queue : [];
  const effectiveDueNow = hasScopedMap ? dueNow : [];
  const effectiveUpcoming = hasScopedMap ? upcoming : [];
  const effectiveTotalSchedulesCount = hasScopedMap ? totalSchedulesCount : 0;
  const effectiveIsLoading = hasScopedMap ? isLoading : false;

  const hasNoSchedules = useMemo(() => {
    return !effectiveIsLoading && effectiveTotalSchedulesCount === 0;
  }, [effectiveIsLoading, effectiveTotalSchedulesCount]);

  const isAllCaughtUp = useMemo(() => {
    return (
      !effectiveIsLoading &&
      effectiveTotalSchedulesCount > 0 &&
      effectiveDueNow.length === 0
    );
  }, [effectiveIsLoading, effectiveTotalSchedulesCount, effectiveDueNow.length]);

  return {
    queue: effectiveQueue,
    dueNow: effectiveDueNow,
    upcoming: effectiveUpcoming,
    totalSchedulesCount: effectiveTotalSchedulesCount,
    hasNoSchedules,
    isAllCaughtUp,
    isLoading: effectiveIsLoading,
    isSubmitting,
    error,
    submitReview,
    verifySubmission: verifyReviewSubmissionAction,
    refresh,
  };
}
