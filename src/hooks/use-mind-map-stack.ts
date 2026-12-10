import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { MindMapData } from '@/types/mind-map';
import { isUUIDv4, normalizeMindMapNodeIds } from '@/lib/node-identity';
import { canvasMapKey } from '@/lib/canvas-save-guard';

export type MindMapStatus = 'idle' | 'generating' | 'syncing' | 'error';

export interface ExpansionAdapter {
    generate: (topic: string, parentTopic?: string, branchDepth?: 'low' | 'medium' | 'deep') => Promise<{ data: MindMapData | null; error: string | null }>;
}

export interface PersistenceAdapter {
    persist: (map: MindMapData, id?: string, isSilent?: boolean) => Promise<string | undefined>;
}

export function useMindMapStack(options: {
    initialData?: MindMapData[];
    expansionAdapter: ExpansionAdapter;
    persistenceAdapter: PersistenceAdapter;
}) {
    const [stack, setStack] = useState<MindMapData[]>(options.initialData || []);
    const [activeIndex, setActiveIndex] = useState(0);
    const [pendingActiveId, setPendingActiveId] = useState<string>();
    const [status, setStatus] = useState<MindMapStatus>('idle');
    const [error, setError] = useState<string | null>(null);
    const [generatingNodeId, setGeneratingNodeId] = useState<string | null>(null);
    const [generatingTopic, setGeneratingTopic] = useState<string | null>(null);
    const [generationScope, setGenerationScope] = useState<'foreground' | 'background' | null>(null);

    const currentMap = useMemo(() => stack[activeIndex], [stack, activeIndex]);
    const currentMapRef = useRef(currentMap);
    const optionsRef = useRef(options);
    const isPushingRef = useRef(false);
    useEffect(() => { currentMapRef.current = currentMap; }, [currentMap]);
    useEffect(() => { optionsRef.current = options; });

    if (pendingActiveId) {
        const index = stack.findIndex(map => map.id === pendingActiveId);
        if (index >= 0) setActiveIndex(index);
        setPendingActiveId(undefined);
    }

    const navigate = useCallback((index: number) => {
        if (index >= 0 && index < stack.length) {
            setActiveIndex(index);
        }
    }, [stack.length]);

    const update = useCallback((updatedData: Partial<MindMapData>) => {
        setStack(prev => {
            const newStack = [...prev];
            if (newStack[activeIndex]) {
                newStack[activeIndex] = { ...newStack[activeIndex], ...updatedData } as MindMapData;
                // We probably shouldn't auto-persist here to avoid infinite loops, 
                // leave it to manual sync or debounced persist in the consuming component for now.
            }
            return newStack;
        });
    }, [activeIndex]);

    const replace = useCallback((map: MindMapData) => {
        setStack(prev => {
            const newStack = [...prev];
            newStack[activeIndex] = map;
            return newStack;
        });
    }, [activeIndex]);

    const push = useCallback(async (topic: string, nodeId: string, navOptions: { mode: 'foreground' | 'background', branchDepth?: 'low' | 'medium' | 'deep', explicitParentMapId?: string } = { mode: 'background' }) => {
        if (status !== 'idle' || isPushingRef.current) return;
        isPushingRef.current = true;

        const mapSnapshot = currentMapRef.current;
        const parentKey = canvasMapKey(mapSnapshot);
        const { persistenceAdapter, expansionAdapter } = optionsRef.current;
        let actualParentId = mapSnapshot?.id;

        setStatus('generating');
        setGenerationScope(navOptions.mode);
        setGeneratingNodeId(nodeId);
        setGeneratingTopic(topic);
        setError(null);

        try {
            if (!mapSnapshot || (navOptions.explicitParentMapId && navOptions.explicitParentMapId !== actualParentId)) {
                throw new Error('Open the parent map before creating a sub-map.');
            }
            if (!actualParentId) {
                actualParentId = await persistenceAdapter.persist(mapSnapshot, undefined, true);
                if (!actualParentId) throw new Error('The parent map could not be saved. No sub-map was created.');
                const savedParentId = actualParentId;
                setStack(prev => prev.map(map => !map.id && (parentKey ? canvasMapKey(map) === parentKey : map === mapSnapshot)
                    ? { ...map, id: savedParentId }
                    : map));
            }

            const parentTopic = mapSnapshot.topic;
            const result = await expansionAdapter.generate(topic, parentTopic, navOptions.branchDepth);

            if (result.error) {
                throw new Error(result.error);
            }

            if (!result.data) throw new Error('No sub-map was returned. Please try again.');
            const generated = result.data;
            const mapWithDefaults: MindMapData = generated.mode !== 'compare' ? {
                ...generated,
                subTopics: generated.subTopics.map(st => ({
                    ...st,
                    categories: st.categories.map(c => ({
                        ...c,
                        subCategories: c.subCategories.map(sc => ({ ...sc, isExpanded: sc.isExpanded ?? false })),
                    })),
                })),
            } : generated;

            const { data: newMap } = normalizeMindMapNodeIds({
                ...mapWithDefaults,
                id: undefined,
                canvasDraftId: undefined,
                isPublic: false,
                isSubMap: true,
                parentMapId: actualParentId,
                sourceNodeId: isUUIDv4(nodeId) ? nodeId : undefined,
                nodeTreeVersion: undefined,
            });

            const newId = await persistenceAdapter.persist(newMap, undefined, true);
            if (!newId) throw new Error('The sub-map could not be saved. Please try again.');
            // The child's parent ID is the source of truth; don't embed a second copy.
            setStack(prev => prev.some(map => map.id === newId) ? prev : [...prev, { ...newMap, id: newId }]);

            const activeMap = currentMapRef.current;
            const shouldOpen = navOptions.mode === 'foreground' && (
                activeMap === mapSnapshot || canvasMapKey(activeMap) === (parentKey ?? actualParentId)
            );
            if (shouldOpen) setPendingActiveId(newId);
            return { newId, parentId: actualParentId, shouldOpen };
        } catch (err: any) {
            setError(err.message || 'Generation failed');
            throw err;
        } finally {
            isPushingRef.current = false;
            setStatus('idle');
            setGenerationScope(null);
            setGeneratingNodeId(null);
            setGeneratingTopic(null);
        }
    }, [status]);

    const pop = useCallback(() => {
        if (activeIndex > 0) {
            setActiveIndex(activeIndex - 1);
        }
    }, [activeIndex]);

    const sync = useCallback(async (isSilent = false) => {
        const mapToSync = currentMapRef.current;
        if (!mapToSync) return;
        setStatus('syncing');
        try {
            await optionsRef.current.persistenceAdapter.persist(mapToSync, mapToSync.id, isSilent);
        } catch (err: any) {
            setError(err.message || 'Sync failed');
            throw err;
        } finally {
            setStatus('idle');
        }
    }, []);

    return {
        stack,
        activeIndex,
        currentMap,
        status,
        error,
        generatingNodeId,
        generatingTopic,
        generationScope,
        push,
        pop,
        navigate,
        update,
        replace,
        sync,
        setStack, // Escape hatch for initial load from page
        setActiveIndex, // Direct access to setter for complex sync
    };
}
