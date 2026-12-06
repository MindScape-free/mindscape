'use client';

import { useState, useEffect, useCallback } from 'react';
import { getDailyLearningPlanAction, DailyLearningPlanActionResult } from '@/app/actions/learning-actions';

export interface UseLearningPlanOptions {
  timeBudgetMinutes?: number;
  limit?: number;
  autoFetch?: boolean;
}

export function useLearningPlan(options: UseLearningPlanOptions = {}) {
  const { timeBudgetMinutes = 25, limit = 10, autoFetch = true } = options;

  const [data, setData] = useState<DailyLearningPlanActionResult['data'] | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(autoFetch);
  const [error, setError] = useState<string | null>(null);

  const fetchPlan = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getDailyLearningPlanAction({ timeBudgetMinutes, limit });
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.error || 'Failed to load your learning plan.');
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred while loading your learning plan.');
    } finally {
      setIsLoading(false);
    }
  }, [timeBudgetMinutes, limit]);

  useEffect(() => {
    if (autoFetch) {
      fetchPlan();
    }
  }, [fetchPlan, autoFetch]);

  return {
    plan: data,
    recommendations: data?.recommendations || [],
    totalEstimatedMinutes: data?.totalEstimatedMinutes || 0,
    timeBudgetMinutes: data?.timeBudgetMinutes || timeBudgetMinutes,
    asOf: data?.asOf || null,
    isLoading,
    error,
    refresh: fetchPlan,
  };
}
