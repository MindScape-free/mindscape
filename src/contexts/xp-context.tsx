'use client';

import React, { createContext, useContext, useCallback, useMemo, useRef } from 'react';
import { useUser } from '@/lib/auth-context';
import { awardPointsAction } from '@/app/actions/award-points';
import { PointEventType } from '@/types/points';
import { AwardResult } from '@/lib/points-engine';
import { getSupabaseClient } from '@/lib/supabase-db';
import { syncActiveProfile } from '@/lib/tracker';

interface XPContextType {
  awardXP: (eventType: PointEventType, metadata?: Record<string, any>) => Promise<AwardResult | null>;
}

const XPContext = createContext<XPContextType | undefined>(undefined);

export function XPProvider({ children }: { children: React.ReactNode }) {
  const { user } = useUser();

  const processedUserRef = useRef<string | null>(null);
  const processingRef = useRef(false); // Guard against React StrictMode double-fire

  const awardXP = useCallback(async (
    eventType: PointEventType,
    metadata?: Record<string, any>
  ): Promise<AwardResult | null> => {
    if (!user) return null;

    const { data, error } = await awardPointsAction(user.id, eventType, metadata);
    if (error || !data || !data.awarded) return data;

    return data;
  }, [user]);

  // Keep daily visit rewards and profile activity separate from sign-in telemetry.
  // Uses processingRef to guard against React StrictMode double-invocation
  React.useEffect(() => {
    // Guard: prevent double-fire in StrictMode (React 18+ calls effects twice)
    if (processingRef.current) return;
    processingRef.current = true;

    if (user && processedUserRef.current !== user.id) {
      processedUserRef.current = user.id;
      // Award daily login points
      awardXP('DAILY_LOGIN').catch((err) => console.error("[XP] Failed:", err));
      
      // Track activity in users table (streaks, etc.)
      const supabase = getSupabaseClient();
      syncActiveProfile(supabase, user.id, {
        displayName: user.displayName,
        email: user.email,
        photoURL: user.photoURL
      }).catch(err => console.error('[XPContext] syncActiveProfile failed:', err));
    }

    return () => { processingRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, awardXP]);
  // Deps: `user?.id` covers identity changes. `awardXP` is memoized.
  // `supabase` is created fresh via getSupabaseClient() — not a stale closure.
  // The `user` object itself is intentionally excluded: only `user.id` triggers refresh.

  const value = useMemo(() => ({ awardXP }), [awardXP]);

  return (
    <XPContext.Provider value={value}>
      {children}
    </XPContext.Provider>
  );
}

export function useXP() {
  const ctx = useContext(XPContext);
  if (!ctx) throw new Error('useXP must be used within XPProvider');
  return ctx;
}
