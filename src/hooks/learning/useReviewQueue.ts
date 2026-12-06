'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  getUnifiedReviewQueueAction,
  completeCardReviewAction,
  verifyReviewSubmissionAction,
} from '@/app/actions/learning-actions';
import { ReviewQueueItem, CompleteCardReviewResult } from '@/lib/review-engine';

export interface UseReviewQueueOptions {
  limit?: number;
  autoFetch?: boolean;
}

export function useReviewQueue(options: UseReviewQueueOptions = {}) {
  const { limit = 20, autoFetch = true } = options;

  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [dueNow, setDueNow] = useState<ReviewQueueItem[]>([]);
  const [upcoming, setUpcoming] = useState<ReviewQueueItem[]>([]);
  const [totalSchedulesCount, setTotalSchedulesCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(autoFetch);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const applyQueueData = useCallback((items: ReviewQueueItem[], totalCount?: number) => {
    const now = Date.now();
    setQueue(items);
    setDueNow(items.filter((item) => new Date(item.dueAt).getTime() <= now));
    setUpcoming(items.filter((item) => new Date(item.dueAt).getTime() > now));
    if (typeof totalCount === 'number') {
      setTotalSchedulesCount(totalCount);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getUnifiedReviewQueueAction(limit);
      if (res.success && res.data) {
        applyQueueData(res.data, res.totalSchedulesCount);
      } else {
        setError(res.error || 'Failed to load review queue.');
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred while loading the review queue.');
    } finally {
      setIsLoading(false);
    }
  }, [limit, applyQueueData]);

  useEffect(() => {
    let ignore = false;
    if (autoFetch) {
      getUnifiedReviewQueueAction(limit)
        .then((res) => {
          if (ignore) return;
          if (res.success && res.data) {
            applyQueueData(res.data, res.totalSchedulesCount);
          } else {
            setError(res.error || 'Failed to load review queue.');
          }
          setIsLoading(false);
        })
        .catch((err: any) => {
          if (ignore) return;
          setError(err?.message || 'Failed to load review queue.');
          setIsLoading(false);
        });
    }
    return () => {
      ignore = true;
    };
  }, [limit, autoFetch, applyQueueData]);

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
          await fetchQueue();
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

  const hasNoSchedules = useMemo(() => {
    return !isLoading && totalSchedulesCount === 0;
  }, [isLoading, totalSchedulesCount]);

  const isAllCaughtUp = useMemo(() => {
    return !isLoading && totalSchedulesCount > 0 && queue.length === 0;
  }, [isLoading, totalSchedulesCount, queue.length]);

  return {
    queue,
    dueNow,
    upcoming,
    totalSchedulesCount,
    hasNoSchedules,
    isAllCaughtUp,
    isLoading,
    isSubmitting,
    error,
    submitReview,
    verifySubmission: verifyReviewSubmissionAction,
    refresh: fetchQueue,
  };
}
