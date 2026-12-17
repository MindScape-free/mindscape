import useSWR from 'swr';
import { useCallback, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import { DEFAULT_MAP_ANALYTICS } from '@/types/admin';
import { sortByTimestamp } from '@/lib/timestamp-utils';

const API_BASE = '/api/admin/unified';

class DashboardRequestError extends Error {
  constructor(readonly status: number) {
    super(status === 403 ? 'Your admin session could not be verified.' : 'Could not load the admin dashboard.');
  }
}

async function fetchDashboard(token: string): Promise<UnifiedFullResponse> {
  const response = await fetch(STABLE_URL, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new DashboardRequestError(response.status);
  return response.json();
}

/** Shape returned by the new unified endpoint with scope=full */
interface UnifiedFullResponse {
  platform: {
    total_users: number;
    total_maps: number;
    total_maps_ever: number;
    total_chats: number;
    total_nodes: number;
    total_nodes_active?: number;
    total_images: number;
    total_events: number;
    new_users_24h: number;
    new_maps_24h: number;
    active_users_24h: number;
    active_users_7d: number;
    new_users_7d: number;
    new_maps_7d: number;
    health_score: number;
    engagement_rate: number;
    top_persona: string;
    top_source_type: string;
    avg_maps_per_user: number;
    avg_nodes_per_map: number;
    daily_snapshot: { date: string; new_events: number; new_maps: number; active_users: number }[];
    updated_at: string;
  };
  profiles: any[];
  testProfiles?: any[];
  events: any[];
  metrics: {
    mapAnalytics: typeof DEFAULT_MAP_ANALYTICS;
    topUsers: any[];
    latestUsers: any[];
  };
  bundles: {
    feedback: any[];
    aiCalls: any[];
  };
  meta: {
    cached: boolean;
    source: string;
    totalProfiles: number;
    excludedTestAccounts?: number;
    totalEvents: number;
  };
}

const STABLE_URL = `${API_BASE}?scope=full`;

export function useAdminDashboard() {
  const { user, session, isAdmin } = useAuth();
  const token = session?.access_token;
  const canLoad = Boolean(isAdmin && token && user?.id === session?.user?.id);
  const key = canLoad && user?.id ? [STABLE_URL, user.id] : null;
  const { data: cached, error, isLoading, isValidating, mutate } = useSWR<UnifiedFullResponse, Error>(
    key,
    () => fetchDashboard(token!),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 30000,
      errorRetryCount: 1,
      shouldRetryOnError: error => !(error instanceof DashboardRequestError) || error.status >= 500,
    },
  );

  const data = canLoad ? cached : undefined;
  const bundle = useMemo(() => ({
    users: sortByTimestamp(data?.profiles ?? [], user => user.createdAt, 'desc'),
    logs: data?.events ?? [],
    feedback: data?.bundles?.feedback ?? [],
    aiCalls: data?.bundles?.aiCalls ?? [],
  }), [data]);

  const refreshBundle = useCallback(async (_forceFullRefresh = false) => {
    if (canLoad) await mutate();
  }, [canLoad, mutate]);

  return { data, isLoading, isValidating, bundle, error, refreshBundle };
}
