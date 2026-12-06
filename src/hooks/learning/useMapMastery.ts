'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  getMapMasteryOverlayAction,
  MapNodeMasteryItem,
} from '@/app/actions/learning-actions';

export function useMapMastery(mapId: string | null | undefined, autoFetch = true) {
  const [data, setData] = useState<Record<string, MapNodeMasteryItem>>({});
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(mapId && autoFetch));
  const [error, setError] = useState<string | null>(null);

  const fetchOverlay = useCallback(async () => {
    if (!mapId) {
      setData({});
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await getMapMasteryOverlayAction(mapId);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError(res.error || 'Failed to load map mastery indicators.');
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred while loading map mastery.');
    } finally {
      setIsLoading(false);
    }
  }, [mapId]);

  useEffect(() => {
    if (autoFetch && mapId) {
      fetchOverlay();
    }
  }, [fetchOverlay, autoFetch, mapId]);

  return {
    nodeMasteryMap: data,
    isLoading,
    error,
    refresh: fetchOverlay,
  };
}
