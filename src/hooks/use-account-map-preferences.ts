'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_MAP_PREFERENCES, loadAccountMapPreferences, type Preferences } from '@/lib/map-preferences';

export function useAccountMapPreferences(client: SupabaseClient | null, userId?: string, enabled = true) {
    const [loaded, setLoaded] = useState<{ userId: string; preferences: Preferences }>();
    useEffect(() => {
        if (!enabled || !userId || !client) return;
        let active = true;
        void loadAccountMapPreferences(client, userId).then(preferences => {
            if (active) setLoaded(previous => previous?.userId === userId
                && previous.preferences.defaultMapView === preferences.defaultMapView
                && previous.preferences.defaultDepth === preferences.defaultDepth
                && previous.preferences.defaultAIPersona === preferences.defaultAIPersona
                && previous.preferences.defaultMapAgentId === preferences.defaultMapAgentId
                && previous.preferences.defaultMapAgentName === preferences.defaultMapAgentName
                && previous.preferences.preferredLanguage === preferences.preferredLanguage ? previous : { userId, preferences });
        }).catch(() => { if (active) setLoaded(previous => previous?.userId === userId ? undefined : previous); });
        return () => { active = false; };
    }, [client, enabled, userId]);

    return enabled && loaded?.userId === userId && loaded ? loaded.preferences : DEFAULT_MAP_PREFERENCES;
}
