
import { useSearchParams, useRouter } from 'next/navigation';
import { useCallback, useMemo } from 'react';

/**
 * Custom hook to manage URL search parameters and navigation logic for the mind map page.
 */
export function useMindMapRouter() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const params = useMemo(() => {
        // Sanitize depth: normalize legacy 'quick'/'balanced'/'detailed' values
        // (written by old builds) to the current 'low'/'medium'/'deep' vocabulary
        const rawDepth = searchParams.get('depth');
        const depthMap: Record<string, 'low' | 'medium' | 'deep'> = {
            quick: 'low', balanced: 'medium', detailed: 'deep',
            low: 'low', medium: 'medium', deep: 'deep',
        };
        const depth: 'low' | 'medium' | 'deep' = depthMap[rawDepth ?? ''] ?? 'low';

        return {
            topic: searchParams.get('topic'),
            topic1: searchParams.get('topic1'),
            topic2: searchParams.get('topic2'),
            sessionId: searchParams.get('sessionId'),
            mapId: searchParams.get('mapId'),
            sharedMapId: searchParams.get('sharedMapId'),
            publicMapId: searchParams.get('publicMapId'),
            studioId: searchParams.get('studioId'),
            compareHistoryId: searchParams.get('compareHistoryId'),
            guestMapId: searchParams.get('guestMapId'),
            challenge: searchParams.get('challenge'),
            lang: searchParams.get('lang') || 'en',
            depth,
            persona: searchParams.get('persona') || 'teacher',
            mapAgentId: searchParams.get('mapAgentId'),
            mapAgentName: searchParams.get('mapAgentName'),
            parent: searchParams.get('parent'),
            isSelfReference: searchParams.get('selfReference') === 'true',
            isRegenerating: !!searchParams.get('_r'),
            useSearch: searchParams.get('useSearch') || 'false',
            mode: searchParams.get('mode'),
            ownerId: searchParams.get('ownerId'),
            isGhost: searchParams.get('ghost') === 'true',
        };
    }, [searchParams]);

    const navigateToMap = useCallback((id: string, topic?: string, nestedSwitch = false) => {
        const newParams = new URLSearchParams(searchParams.toString());
        if (nestedSwitch) {
            for (const key of ['publicMapId', 'sharedMapId', 'studioId', 'compareHistoryId', 'guestMapId', 'ownerId', 'ghost', 'selfReference', 'topic1', 'topic2', 'sessionId', 'parent', 'mapAgentId', 'mapAgentName']) newParams.delete(key);
        }
        newParams.set('mapId', id);
        if (topic) newParams.delete('topic'); // Use ID as primary
        newParams.delete('_r');
        router.replace(`${window.location.pathname}?${newParams.toString()}`, { scroll: false });
    }, [router, searchParams]);

    const regenerate = useCallback(() => {
        const newParams = new URLSearchParams(searchParams.toString());
        newParams.set('_r', Date.now().toString());
        router.replace(`/canvas?${newParams.toString()}`);
    }, [router, searchParams]);

    const clearRegenFlag = useCallback(() => {
        if (searchParams.has('_r')) {
            const newParams = new URLSearchParams(searchParams.toString());
            newParams.delete('_r');
            const search = newParams.toString();
            router.replace(`${window.location.pathname}${search ? '?' + search : ''}`, { scroll: false });
        }
    }, [router, searchParams]);

    const retryWithoutWebSources = useCallback(() => {
        const newParams = new URLSearchParams(searchParams.toString());
        newParams.delete('useSearch');
        router.replace('/canvas?' + newParams.toString(), { scroll: false });
    }, [router, searchParams]);

    const getParamKey = useCallback(() => {
        return JSON.stringify({
            topic: params.topic,
            topic1: params.topic1,
            topic2: params.topic2,
            sessionId: params.sessionId,
            compareHistoryId: params.compareHistoryId,
            guestMapId: params.guestMapId,
            mapId: params.mapId,
            sharedMapId: params.sharedMapId,
            publicMapId: params.publicMapId,
            lang: params.lang,
            depth: params.depth,
            persona: params.persona,
            mapAgentId: params.mapAgentId,
            isSelfReference: params.isSelfReference,
            isRegenerating: params.isRegenerating,
            ownerId: params.ownerId,
            useSearch: params.useSearch,
        });
    }, [params]);

    return {
        params,
        navigateToMap,
        regenerate,
        clearRegenFlag,
        retryWithoutWebSources,
        getParamKey,
        router
    };
}
