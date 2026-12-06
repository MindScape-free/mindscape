'use client';

import { useState, useEffect, useCallback } from 'react';
import { getConceptMasteryCardAction, ConceptMasteryCardData } from '@/app/actions/learning-actions';

export function useConceptMastery(conceptId: string | null | undefined, autoFetch = true) {
  const [data, setData] = useState<ConceptMasteryCardData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(conceptId && autoFetch));
  const [error, setError] = useState<string | null>(null);

  const fetchMastery = useCallback(async () => {
    if (!conceptId) {
      setData(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await getConceptMasteryCardAction(conceptId);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.error || 'Failed to load concept mastery.');
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred while loading mastery.');
    } finally {
      setIsLoading(false);
    }
  }, [conceptId]);

  useEffect(() => {
    if (autoFetch && conceptId) {
      fetchMastery();
    }
  }, [fetchMastery, autoFetch, conceptId]);

  return {
    masteryCard: data,
    isLoading,
    error,
    refresh: fetchMastery,
  };
}
