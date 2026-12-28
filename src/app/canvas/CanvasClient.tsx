
'use client';

import { collectDatabasePages } from '@/lib/database-pages';
import { canvasHierarchyKey } from '@/lib/canvas-hierarchy-key';

import Link from 'next/link';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { MindMap } from '@/components/mind-map';
import { FirstMapFeedback } from '@/components/feedback/FirstMapFeedback';
import type { FirstMapContext } from '@/lib/first-map-feedback';
import { MindMapData, NestedExpansionItem, MindMapWithId } from '@/types/mind-map';
import { COMPARISON_RETIRED_MESSAGE } from '@/lib/retired-compare';
import { getCanvasLoadError, savedMapReadFailure } from '@/lib/canvas-load-error';
import { shareMindMapAction } from '@/app/actions/share';
import type { ChatLaunchMessage } from '@/types/chat';
import { FAQSection } from '@/components/faq-section';
import { CANVAS_FAQS } from '@/data/faq';
import { NeuralLoader } from '@/components/loading/neural-loader';
import { canvasLoadingTitle, canvasSourcePreview, type CanvasSourcePreview } from '@/lib/canvas-source-preview';
import { useLiveCanvasFollow } from '@/hooks/use-live-canvas-follow';
import { ErrorBoundary } from '@/components/error-boundary';
import { safeGetItem, safeSetItem } from '@/lib/storage';
import { resolveActiveProviderApiKey, resolveActiveProviderTextModel } from '@/lib/ai-provider-helpers';
import { applyMindMapProposal } from '@/lib/mind-map-proposals';
import dynamic from 'next/dynamic';

import { DeferredChatPanel } from '@/components/chat/deferred-chat-panel';

import { SearchReferencesPanel } from '@/components/canvas/SearchReferencesPanel';

const SourceFileModal = dynamic(() => import('@/components/canvas/SourceFileModal').then(module => module.SourceFileModal), { ssr: false });

import { Button } from '@/components/ui/button';
import {
  Scale, RefreshCw, Sparkles, ZapOff, List, UserRound, Zap as ZapIcon, Globe, Palette, Brain, FileText, Image as ImageIcon, Video, Key
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  TooltipProvider,
} from '@/components/ui/tooltip';

import { useUser } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase-db';
import {
  generateMindMapAction,
  mapToMindMapData,
} from '@/app/actions';
import { requestMapGeneration } from '@/lib/map-generation-client';
import { describeMapGenerationSource } from '@/lib/map-generation-progress';
import type {
  MapGenerationLogEvent,
  MapGenerationPartial,
  MapGenerationStage,
} from '@/lib/map-generation-progress';
import { isUUIDv4, normalizeMindMapNodeIds } from '@/lib/node-identity';
import { commitMindMapNodeEdit, previewMindMapNodeEdit } from '@/app/actions/node-edits';
import { NodeEditDialog, type OpenNodeEdit, type PendingNodeEdit } from '@/components/mind-map/node-edit-controls';
import { canOfferNodeEdit, getLegacyNodeSelection, type NodeEditPreview } from '@/lib/node-edits';
import type { NodeRegeneration } from '@/components/mind-map/node-regeneration';
import { mapMindMapRow, mapPublicMindMapRow } from '@/lib/map-mappers';
// shareMindMapAction removed - using client-side sharing
import { cn, depthFromServer } from '@/lib/utils';
import { loadComparisonHistory } from '@/lib/comparison-history';
import { mindscapeMap } from '@/lib/mindscape-data';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';
import { useMindMapStack } from '@/hooks/use-mind-map-stack';
import { useCanvasMapSwitch } from '@/hooks/use-canvas-map-switch';
import { MapSwitchIndicator } from '@/components/mind-map/map-switch-indicator';
import { useAIConfig } from '@/contexts/ai-config-context';
import { useMindMapRouter } from '@/hooks/use-mind-map-router';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { canvasMapKey, createCanvasSaveGuard, updateCanvasMapByKey, type CanvasSaveConfirmation } from '@/lib/canvas-save-guard';
import { useMindMapPinnedMessages } from '@/hooks/use-mind-map-pinned-messages';
import { useCanvasSourceFiles } from '@/hooks/use-canvas-source-files';
import { useCanvasChatState } from '@/hooks/use-canvas-chat-state';
import { useCanvasDialogs } from '@/hooks/use-canvas-dialogs';
import { Profiler } from '@/components/debug/profiler';
import { useActivity } from '@/contexts/activity-context';
import { resolveDepthWithConfidence, analyzeTopicComplexity } from '@/lib/depth-analysis';
import { trackGenerationStart, trackGenerationComplete, trackGenerationFailed, type AIGenerationMeta } from '@/lib/tracker';
import { useMapTracking } from '@/hooks/use-tracking';

const EMPTY_ARRAY: any[] = [];

function normalizeLoadedPublicRow(row: any): MindMapData {
  const mapped = mapPublicMindMapRow(row) || {};
  const content = (row?.content || {}) as Record<string, any>;
  return {
    ...content,
    ...mapped,
    id: row.id,
    isPublic: true,
    originalAuthorId: mapped.originalAuthorId ?? row.original_author_id ?? null,
    authorName: mapped.authorName ?? row.author_name ?? 'MindScaper',
    publicCategories: mapped.publicCategories ?? row.public_categories ?? [],
    thumbnailUrl: mapped.thumbnailUrl ?? content.thumbnailUrl ?? null,
    shortTitle: mapped.shortTitle ?? content.shortTitle ?? row.topic,
    depth: mapped.depth ?? content.depth ?? 'medium',
    authorAvatar: mapped.authorAvatar ?? content.authorAvatar ?? '',
  } as unknown as MindMapData;
}

// Keep the hierarchy projection aligned with the actual database schema.
const HIERARCHY_COLUMNS = 'id,topic,created_at,content,parent_map_id';

function readHierarchyIcon(content: unknown) {
  return content && typeof content === 'object' && 'icon' in content && typeof content.icon === 'string'
    ? content.icon : undefined;
}

function normalizeLoadedMindMapRow(row: any): MindMapData {
  const mapped = mapMindMapRow(row) || {};
  const content = (row?.content || {}) as Record<string, any>;
  return {
    ...content,
    ...mapped,
    id: row.id,
    isPublic: Boolean(row.is_public ?? mapped.isPublic),
    userId: mapped.userId ?? row.user_id,
    parentMapId: row.parent_map_id ?? content.parentMapId ?? undefined,
    isSubMap: Boolean(row.is_sub_map || row.parent_map_id || content.parentMapId),
    thumbnailUrl: mapped.thumbnailUrl ?? row.thumbnail_url ?? content.thumbnailUrl ?? null,
    shortTitle: mapped.shortTitle ?? content.shortTitle ?? row.topic,
    depth: mapped.depth ?? row.depth ?? 'medium',
  } as unknown as MindMapData;
}

function MindMapPageContent() {
  const { params, navigateToMap, clearRegenFlag, getParamKey, router } = useMindMapRouter();
  const { toast } = useToast();
  const { user, isUserLoading } = useUser();
  const supabase = getSupabaseClient();
  const { config, refreshBalance } = useAIConfig();

  const [feedbackMap, setFeedbackMap] = useState<{ id: string; userId: string; context: FirstMapContext; cycle: number }>();
  const [mode, setMode] = useState<string | null>(null);
  const [dirtyMapKeys, setDirtyMapKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [nodeEdit, setNodeEdit] = useState<PendingNodeEdit>();
  const nodeEditBusy = useRef(false);
  const [regeneratingBranch, setRegeneratingBranch] = useState<(NodeRegeneration & { mapId: string })>();
  const blockedRegenerationMaps = useRef<ReadonlySet<string>>(new Set());
  const [saveGuards] = useState(() => new Map<string, ReturnType<typeof createCanvasSaveGuard>>());
  const getSaveGuard = useCallback((key: string) => {
    let guard = saveGuards.get(key);
    if (!guard) {
      guard = createCanvasSaveGuard();
      saveGuards.set(key, guard);
    }
    return guard;
  }, [saveGuards]);
  const dirtySnapshots = useRef(new Map<string, { map: MindMapData; ownerId?: string }>());
  const warnedDraftStorage = useRef(new Set<string>());
  const draftStorageKeys = useRef(new Map<string, string>());
  const draftRecoveries = useRef(new Map<string, (id: string) => void>());
  const markCanvasEdited = useCallback((map: MindMapData | undefined) => {
    const key = canvasMapKey(map);
    if (!key || !map) return;
    getSaveGuard(key).markEdited();
    dirtySnapshots.current.set(key, { map, ownerId: user?.id });
    const storageKey = draftStorageKeys.current.get(key);
    if (storageKey && user?.id) {
      let stored = false;
      try { stored = safeSetItem(storageKey, { ownerId: user.id, draft: map, savedAt: Date.now() }, 0).success; } catch { /* in-memory saving must continue */ }
      if (!stored && !warnedDraftStorage.current.has(key)) {
        warnedDraftStorage.current.add(key);
        toast({ title: 'Browser draft backup unavailable', description: 'Keep this Canvas open until the map is saved. You can retry saving without generating it again.' });
      }
    }
    setDirtyMapKeys(keys => new Set(keys).add(key));
  }, [getSaveGuard, user, toast]);
  const autosaves = useRef(new Map<string, {
    confirmation: CanvasSaveConfirmation;
    ownerId?: string;
    timer?: ReturnType<typeof setTimeout>;
    inFlight?: boolean;
  }>());
  // Universal Nested Maps Dialog state
  const [mapHierarchy, setMapHierarchy] = useState<{
    rootMap: { id: string; topic: string; icon?: string } | null;
    allSubMaps: NestedExpansionItem[];
  }>({ rootMap: null, allSubMaps: [] });
  const [hierarchyLoading, setHierarchyLoading] = useState(false);
  const [failedHierarchyMapId, setFailedHierarchyMapId] = useState<string>();
  const hierarchyRequest = useRef(0);
  const hierarchyAbort = useRef<AbortController | undefined>(undefined);
  const invalidateHierarchyRequest = useCallback(() => {
    hierarchyRequest.current++;
    hierarchyAbort.current?.abort();
  }, []);
  const nestedDeleteLock = useRef(false);
  const [deletedNestedMapId, setDeletedNestedMapId] = useState<string>();


  const { setStatus: setGlobalStatus, setActiveTaskName } = useActivity();
  const handleSavedMapRef = useRef<(data: MindMapData, key: string, replaceSnapshot: boolean) => void>(() => {});
  const quizDeepenRef = useRef<((w: { tag: string; score: number }[], t: string) => void) | null>(null);
  const zoomToNodeRef = useRef<((nodeName: string) => void) | null>(null);
  const [resonanceNodes, setResonanceNodes] = useState<string[]>([]);
  const resonanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stable callback: ChatPanel's stream-completion effect depends on this prop,
  // so an inline arrow (new identity every render) would re-trigger it in a loop.
  const handleLatestChatResponse = useCallback((answer: string) => {
    const regex = /\[\[(.*?)\]\]/g;
    const matches: string[] = [];
    let match;
    while ((match = regex.exec(answer)) !== null) {
      matches.push(match[1]);
    }

    if (resonanceTimerRef.current) {
      clearTimeout(resonanceTimerRef.current);
      resonanceTimerRef.current = null;
    }
    if (matches.length === 0) return;

    setResonanceNodes(matches);
    resonanceTimerRef.current = setTimeout(() => {
      setResonanceNodes([]);
      resonanceTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (resonanceTimerRef.current) {
        clearTimeout(resonanceTimerRef.current);
        resonanceTimerRef.current = null;
      }
    };
  }, []);

  const persistenceOptions = useMemo(() => ({
    generateNewCover: true,
    onRemoteUpdate: (data: MindMapData, key: string, replaceSnapshot: boolean) => handleSavedMapRef.current(data, key, replaceSnapshot),
  }), []);

  const { aiPersona, updatePersona: handlePersonaChange, subscribeToMap, saveMap: handleSaveMap } = useMindMapPersistence(persistenceOptions);
  const captureCanvasSave = useCallback((key: string) => getSaveGuard(key).capture(() => {
    dirtySnapshots.current.delete(key);
    setDirtyMapKeys(keys => {
      if (!keys.has(key)) return keys;
      const remaining = new Set(keys);
      remaining.delete(key);
      return remaining;
    });
  }), [getSaveGuard]);
  const saveCanvasRevision = useCallback((map: MindMapData, silent: boolean, captured?: CanvasSaveConfirmation) => {
    const key = canvasMapKey(map);
    if (!key) return Promise.resolve(undefined);
    const confirmation = captured ?? captureCanvasSave(key);
    clearTimeout(autosaves.current.get(key)?.timer);
    const job = { confirmation, ownerId: user?.id, inFlight: true };
    autosaves.current.set(key, job);
    return handleSaveMap(map, map.id, silent, confirmation).then(savedId => {
      if (savedId && confirmation.isCurrent()) {
        draftRecoveries.current.get(key)?.(savedId);
        draftRecoveries.current.delete(key);
        draftStorageKeys.current.delete(key);
        warnedDraftStorage.current.delete(key);
      }
      return savedId;
    }).finally(() => { job.inFlight = false; });
  }, [captureCanvasSave, handleSaveMap, user?.id]);

  // 1. ADAPTERS
  const expansionAdapter = useMemo(() => ({
    generate: async (topic: string, parentTopic?: string, branchDepth?: 'low' | 'medium' | 'deep') => {
      const aiOptions = {
        provider: config.provider,
        apiKey: resolveActiveProviderApiKey(config),
        model: resolveActiveProviderTextModel(config),
        userId: user?.id,
      };
      const result = await generateMindMapAction({
        topic,
        parentTopic,
        targetLang: params.lang,
        persona: params.persona || aiPersona,
        depth: depthFromServer(branchDepth || params.depth),
        useSearch: params.useSearch === 'true',
      }, aiOptions);

      refreshBalance();

      return result;
    }
  }), [params.persona, aiPersona, params.lang, params.depth, params.useSearch, config, user?.id, refreshBalance]);
  // 2. HOOK INITIALIZATION
  const {
    stack: mindMaps,
    activeIndex: activeMindMapIndex,
    currentMap: mindMap,
    status: hookStatus,
    generatingNodeId,
    generatingTopic,
    push: expandNode,
    navigate: setActiveMindMapIndex,
    update: handleUpdateCurrentMap,

    setStack: setMindMaps,
    setActiveIndex: setActiveMindMapIndexState,
    replace: handleReplaceCurrentMap,
    generationScope
  } = useMindMapStack({
    expansionAdapter,
    persistenceAdapter: {
      persist: (map, id, silent) => handleSaveMap({
        ...map,
        sourceFileContent: sourceFileContent ?? map.sourceFileContent,
        sourceFileType: sourceFileType ?? map.sourceFileType,
        originalPdfFileContent: originalPdfFileContent ?? map.originalPdfFileContent,
      }, id, silent, undefined, true),
    }
  });

  const mapTracker = useMapTracking({
    mapId: mindMap?.id || params.mapId || 'pending',
    userId: user?.id,
    title: mindMap?.topic || params.topic || undefined,
    isPublic: Boolean(mindMap?.isPublic || params.publicMapId || params.mapId?.startsWith('public_')),
  });

  // Refs to track mindMap for stable callbacks (declared before any callback/effect reads them)
  const mindMapRef = useRef(mindMap);
  const { notice: mapSwitchNotice, begin: beginMapSwitch, isCurrent: isCurrentMapSwitch, cancel: cancelMapSwitch } = useCanvasMapSwitch(mindMap?.id, mindMap?.topic);
  const hasUnsavedChanges = dirtyMapKeys.has(canvasMapKey(mindMap) ?? '');
  useEffect(() => {
    mindMapRef.current = mindMap;
  }, [mindMap]);

  // Sync active map/URL persona with persistence
  useEffect(() => {
    const nextPersona = mindMap?.aiPersona || params.mapAgentName || (!params.mapAgentId ? params.persona : undefined);
    if (nextPersona && nextPersona.toLowerCase() !== aiPersona.toLowerCase()) {
      handlePersonaChange(nextPersona);
    }
  }, [mindMap?.aiPersona, params.mapAgentName, params.persona, params.mapAgentId, handlePersonaChange, aiPersona]);

  useEffect(() => {
    handleSavedMapRef.current = (data, key, replaceSnapshot) =>
      setMindMaps(stack => updateCanvasMapByKey(stack, key, data, replaceSnapshot));
  }, [setMindMaps]);

  // PINNED MESSAGES
  const handlePinsUpdate = useCallback((updatedPins: any[]) => {
    handleUpdateCurrentMap({ pinnedMessages: updatedPins });
  }, [handleUpdateCurrentMap]);

  const { pinnedMessages, addPinnedMessage, removePinnedMessage } = useMindMapPinnedMessages({
    mindMapId: mindMap?.id,
    pinnedMessages: mindMap?.pinnedMessages || [],
    onPinsUpdate: handlePinsUpdate,
  });

  const pinnedMessagesCount = mindMap?.pinnedMessages?.length || 0;

  // Local state for initial fetch/regenerate only
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [localGeneratingNodeId, setLocalGeneratingNodeId] = useState<string | null>(null);

  const {
    sourceFileContent, sourceFileType, originalPdfFileContent,
    sourceFile2Content, sourceFile2Type, originalPdf2FileContent,
    hasSourceFile, isSourceContextLoading, sourceContextError, retrySourceContext,
  } = useCanvasSourceFiles(mindMap, supabase, user?.id);
  const activeMapKey = canvasMapKey(mindMap);
  const [sourceModalKey, setSourceModalKey] = useState<string>();
  const isSourceFileModalOpen = Boolean(activeMapKey && sourceModalKey === activeMapKey);
  const chatSourceContent = sourceFileContent || sourceFile2Content;
  const restoredSourceType = sourceFileContent ? sourceFileType : sourceFile2Type;
  const chatSourceType = restoredSourceType === 'image' || restoredSourceType === 'pdf' ? restoredSourceType : 'text';
  const hasFileContext = !sourceContextError && Boolean(chatSourceContent || mindMap?.pdfContext);

  // Chat state
  const {
    isChatOpen, chatInitialMessage, chatInitialView, chatMode, chatTopic, useFileAwareContext,
    handleToggleFileAware, handleOpenPinnedMessages,
    setIsChatOpen, setChatInitialMessage, setChatInitialView, setChatMode, setChatTopic, setUseFileAwareContext,
  } = useCanvasChatState(activeMapKey, hasFileContext);

  // Dialog state
  const {
    isRegenDialogOpen, tempPersona, tempDepth, dynamicItemRange,
    setTempPersona, setTempDepth, setDynamicItemRange, setIsRegenDialogOpen,
  } = useCanvasDialogs();

  const isLoading = (hookStatus === 'generating' && generationScope === 'foreground') || isInitialLoading;
  const activeGeneratingNodeId = generatingNodeId || localGeneratingNodeId;

  const setIsLoading = setIsInitialLoading;
  const [savedMapPreview, setSavedMapPreview] = useState<{ requestKey: string; title: string; map?: MindMapData }>();
  const [generationInput, setGenerationInput] = useState<{ sessionId: string; preview: CanvasSourcePreview }>();
  const [generationStage, setGenerationStage] = useState<MapGenerationStage>('opening');
  const [generationEvents, setGenerationEvents] = useState<MapGenerationLogEvent[]>([]);
  const [generationPartial, setGenerationPartial] = useState<MapGenerationPartial | null>(null);
  const [completedStages, setCompletedStages] = useState<MapGenerationStage[]>([]);
  const generationAbortRef = useRef<AbortController | null>(null);
  const handleStopGeneration = useCallback(() => {
    generationAbortRef.current?.abort();
    generationAbortRef.current = null;
    lastFetchedParamsRef.current = '';
    setGenerationEvents([]);
    setGenerationPartial(null);
    setCompletedStages([]);
    setIsInitialLoading(false);
    setInitialError(null);
    router.push('/');
  }, [router, setIsInitialLoading, setInitialError]);
  const setError = setInitialError;
  const setGeneratingNodeId = setLocalGeneratingNodeId;
  const error = initialError;

  const isSaved = !!mindMap?.id;

  const ownerId = mindMap?.originalAuthorId || mindMap?.userId;
  const isOwner = Boolean(user && ownerId && ownerId === user.id);
  const isSharedView = Boolean(params.sharedMapId || params.mapId?.startsWith('share_'));
  const isPublicUrl = Boolean(params.publicMapId || params.mapId?.startsWith('public_'));
  const isReadOnlyPublicView = Boolean(
    mindMap && (
      isSharedView ||
      (mindMap.isPublic && !isOwner) ||
      (isPublicUrl && !isOwner)
    )
  );

  // Real-time sync listener (Phase 3.3)
  useEffect(() => {
    const activeMap = mindMapRef.current;
    if (!activeMap?.id || hookStatus !== 'idle' || isReadOnlyPublicView || hasUnsavedChanges) return;
    const unsubscribe = subscribeToMap(activeMap.id, activeMap, hookStatus === 'idle');
    return () => unsubscribe();
  }, [mindMap?.id, hookStatus, subscribeToMap, isReadOnlyPublicView, hasUnsavedChanges]);

  // Sync to Global Activity Context
  useEffect(() => {
    setGlobalStatus(hookStatus);
  }, [hookStatus, setGlobalStatus]);

  useEffect(() => {
    if (generatingTopic) {
      setActiveTaskName(generatingTopic);
    } else {
      setActiveTaskName(null);
    }
  }, [generatingTopic, setActiveTaskName]);

  // No manual persona change needed here - handled by hook

  /* Safe auto-save with race condition lock */
  const lastFetchedParamsRef = useRef<string>('');
  const isGeneratingRef = useRef(false);
  const [loadAttemptIsSaved, setLoadAttemptIsSaved] = useState(false);

  // Refs to avoid effect dependencies
  const mindMapsRef = useRef(mindMaps);
  useEffect(() => { mindMapsRef.current = mindMaps; }, [mindMaps]);

  // Guard against double-counting a public map view: the fetch path bumps the
  // counter for publicMapId loads, and the community-maps effect below bumps it
  // again when the loaded map isPublic. Track the id already counted so each
  // open increments exactly once.
  const viewCountedMapIdRef = useRef<string | null>(null);

  useEffect(() => {
    const fetchMindMapData = async () => {
      if (isUserLoading) return;
      if (isGeneratingRef.current) return;

      const currentParamsKey = getParamKey();
      const startingLocation = window.location.search;

      // If we already have this map in our state, just switch to it
      const cleanPublicParam = params.publicMapId?.replace(/^public_/, '');
      const cleanMapParam = params.mapId?.replace(/^public_/, '');
      const existingMapIndex = mindMaps.findIndex((m: any) => {
        if (cleanPublicParam && m.id === cleanPublicParam) return true;
        if (params.mapId && (m.id === params.mapId || m.id === cleanMapParam)) return true;
        if (params.isSelfReference && m.id === 'mindscape') return true;
        return false;
      });

      if (existingMapIndex !== -1 && !params.isRegenerating) {
        if (activeMindMapIndex !== existingMapIndex) {
          setActiveMindMapIndexState(existingMapIndex);
        }
        setIsLoading(false);
        return;
      }

      if (lastFetchedParamsRef.current === currentParamsKey) return;
      lastFetchedParamsRef.current = currentParamsKey;

      setLoadAttemptIsSaved(Boolean(params.mapId || params.sharedMapId || params.publicMapId || params.compareHistoryId) && !params.isRegenerating);
      setSavedMapPreview(undefined);
      setGenerationStage('opening');
      setGenerationEvents([]);
      setGenerationPartial(null);
      setCompletedStages([]);
      setIsLoading(true);
      setError(null);
      generationAbortRef.current?.abort();
      const abortController = new AbortController();
      generationAbortRef.current = abortController;
      const pushStage = (next: MapGenerationStage) => {
        if (lastFetchedParamsRef.current !== currentParamsKey) return;
        setGenerationStage(prev => {
          if (prev !== next) {
            setCompletedStages(list => (list.includes(prev) ? list : [...list, prev]));
          }
          return next;
        });
      };
      const generate = <K extends Parameters<typeof requestMapGeneration>[0]>(kind: K, input: Parameters<typeof requestMapGeneration<K>>[1], options?: Parameters<typeof requestMapGeneration<K>>[2], savedAgentId?: string) =>
        requestMapGeneration(
          kind,
          input,
          options,
          pushStage,
          abortController.signal,
          event => {
            if (lastFetchedParamsRef.current === currentParamsKey) {
              setGenerationEvents(prev => [...prev.slice(-49), event]);
            }
          },
          partial => {
            if (lastFetchedParamsRef.current === currentParamsKey) {
              setGenerationPartial(partial);
            }
          },
          savedAgentId || params.mapAgentId || undefined,
        );

      let result: { data: MindMapData | null; error: string | null } = { data: null, error: null };
      let currentMode = 'standard';

      let pendingSourceFileContent: string | null = null;
      let pendingSourceFileType: string | null = null;
      let pendingOriginalPdfContent: string | null = null;

      const trackingId = params.sessionId || 'pending';

      const trackCompletion = (mapId: string, nodeCount: number, sourceType: string, mode: string) => {
        trackGenerationComplete(trackingId, {
          sourceType: (sourceType || 'text') as AIGenerationMeta['sourceType'],
          mode: (mode || 'single') as AIGenerationMeta['mode'],
          depth: (params.depth || 'low') as AIGenerationMeta['depth'],
          persona: params.persona || aiPersona,
          userId: user?.id
        }, {
          nodeCount,
          mapId: mapId
        });
      };

      const trackFailure = (errorType: string, message: string, sourceType: string, mode: string) => {
        trackGenerationFailed(trackingId, {
          sourceType: (sourceType || 'text') as AIGenerationMeta['sourceType'],
          mode: (mode || 'single') as AIGenerationMeta['mode'],
          depth: (params.depth || 'low') as AIGenerationMeta['depth'],
          persona: params.persona || aiPersona,
          userId: user?.id
        }, {
          type: errorType,
          message: message
        });
      };

      let sessionContent: any = null;
      const recoveryStorageKey = params.sessionId ? `canvas-recovery:session:${params.sessionId}` : `canvas-recovery:${user?.id ?? "guest"}:${currentParamsKey}`;
      let restoringDraft = false;

      isGeneratingRef.current = true;
      try {
        const recoverable = !params.mapId && !params.sharedMapId && !params.publicMapId && !params.isSelfReference && !params.compareHistoryId && !params.isRegenerating;
        const recovery = recoverable ? safeGetItem<{ ownerId: string; draft: MindMapData; savedAt: number }>(recoveryStorageKey) : null;
        if (recovery && recovery.ownerId !== user?.id && params.sessionId) {
          throw new Error('This draft belongs to another account. Sign in with the account that created it.');
        }
        if (recovery && recovery.ownerId === user?.id && Date.now() - recovery.savedAt >= 24 * 60 * 60 * 1000) {
          try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* storage unavailable */ }
          throw new Error('Your source session has expired. Please go back and try again.');
        }
        if (recovery && user?.id && recovery.ownerId === user.id && recovery.draft) {
          currentMode = recovery.draft.mode === 'multi' ? 'multi-source' : 'standard';
          result.data = recovery.draft;
          restoringDraft = true;
          if (params.sessionId) sessionContent = safeGetItem(`session-content-${params.sessionId}`);
        } else if (params.isSelfReference) {
          currentMode = 'self-reference';
          result.data = { ...mindscapeMap, id: 'mindscape' } as MindMapWithId;
        } else if (params.compareHistoryId) {
          currentMode = 'saved';
          const entry = loadComparisonHistory().find(item => item.id === params.compareHistoryId);
          result = entry?.data?.mode === 'compare'
            ? { data: { ...entry.data, id: undefined }, error: null }
            : { data: null, error: 'This comparison is not available in this browser.' };
        } else {
          const effectiveMapId = params.mapId || params.sharedMapId || params.publicMapId;

          if (params.isRegenerating && effectiveMapId) {
            currentMode = 'saved';
            const cleanRegenId = effectiveMapId.replace(/^public_/, '');
            let topicToRegen = params.topic || (mindMapsRef.current.find((m: any) => m.id === cleanRegenId)?.topic);
            let ownedMapRow: { topic?: string; is_public?: boolean; mode?: string; is_sub_map?: boolean; parent_map_id?: string | null; content?: { parentMapId?: string; sourceNodeId?: string; nodeTreeVersion?: string; mapAgentId?: string } } | null = null;
            if (user && !params.sharedMapId && !params.mapId?.startsWith('share_')) {
              const { data: mapRow } = await supabase
                .from('mindmaps')
                .select('topic, is_public, mode, is_sub_map, parent_map_id, content')
                .eq('id', cleanRegenId)
                .eq('user_id', user.id)
                .maybeSingle();
              ownedMapRow = mapRow;
              if (!topicToRegen) topicToRegen = mapRow?.topic ?? undefined;
            }

            if (ownedMapRow?.mode === 'compare' || mindMapsRef.current.some(map => map.id === cleanRegenId && map.mode === 'compare')) {
              throw new Error('Start a new comparison from Home to choose its two inputs. This saved map was not changed.');
            }
            if (!topicToRegen) throw new Error("Could not determine topic for regeneration.");
            setSavedMapPreview({ requestKey: currentParamsKey, title: ownedMapRow?.topic || topicToRegen });

            trackGenerationStart(trackingId, {
              sourceType: 'text',
              mode: 'single',
              depth: (params.depth || 'low') as AIGenerationMeta['depth'],
              persona: params.persona || aiPersona,
              userId: user?.id
            });
            result = await generate('topic', {
              topic: topicToRegen!,
              parentTopic: params.parent || undefined,
              targetLang: params.lang,
              persona: params.persona || aiPersona,
              depth: depthFromServer(params.depth),
              useSearch: params.useSearch === 'true',
            }, {
              provider: config.provider,
              apiKey: resolveActiveProviderApiKey(config),
              model: resolveActiveProviderTextModel(config),
              userId: user?.id,
            }, ownedMapRow?.content?.mapAgentId);

            if (result.data && ownedMapRow && user) {
              const mapWithOwnership = {
                ...result.data,
                id: cleanRegenId,
                userId: user.id,
                isPublic: Boolean(ownedMapRow.is_public),
                sourceNodeId: ownedMapRow.content?.sourceNodeId,
                nodeTreeVersion: ownedMapRow.content?.nodeTreeVersion,
                parentMapId: ownedMapRow.parent_map_id ?? ownedMapRow.content?.parentMapId ?? undefined,
                isSubMap: Boolean(ownedMapRow.parent_map_id || ownedMapRow.is_sub_map || ownedMapRow.content?.parentMapId),
              } as MindMapData;
              result.data = mapWithOwnership;
              setSavedMapPreview({ requestKey: currentParamsKey, title: mapWithOwnership.shortTitle || mapWithOwnership.topic, map: mapWithOwnership });
              setGenerationStage('saving');
              await handleSaveMap(mapWithOwnership, cleanRegenId);
            }
          } else if (effectiveMapId) {
            currentMode = 'saved';
            mapTracker.trackMapView(params.publicMapId ? 'shared' : 'direct');

            // Shared map
            if (params.sharedMapId || params.mapId?.startsWith('share_')) {
              const shareId = params.sharedMapId || params.mapId!;
              const { data: row, error: readError } = await supabase.rpc('get_shared_mindmap', { p_share_id: shareId }).maybeSingle();
              if (readError) result.error = savedMapReadFailure(readError);
              if (row) result.data = { ...(row as any), ...((row as any).content || {}), id: (row as any).id } as unknown as MindMapData;
            } else if (params.publicMapId || params.mapId?.startsWith('public_')) {
              const pubId = (params.publicMapId || params.mapId!).replace(/^public_/, '');
              const { data: row, error: readError } = await supabase.from('public_mindmaps').select('*').eq('id', pubId).maybeSingle();
              if (readError) result.error = savedMapReadFailure(readError);
              if (row) {
                const rawData = normalizeLoadedPublicRow(row);
                const { data: normalized } = normalizeMindMapNodeIds(rawData);
                result.data = normalized;
                // View counter is RLS-guarded (own-row UPDATE only): non-authors must
                // increment through the SECURITY DEFINER RPC. Only mark as counted on
                // success so a transient RPC failure lets the effect backstop the count.
                const { error: viewError } = await supabase.rpc('increment_public_map_views', { p_map_id: pubId });
                if (!viewError) viewCountedMapIdRef.current = pubId;
              }
            } else if ((user || params.ownerId) && params.mapId) {
              const targetUid = params.ownerId || user?.id;
              if (targetUid) {
                const { data: row, error: readError } = await supabase.from('mindmaps').select('*').eq('id', params.mapId).eq('user_id', targetUid).maybeSingle();
                if (readError) result.error = savedMapReadFailure(readError);
                if (row) {
                  const rawData = normalizeLoadedMindMapRow(row);
                  const { data: normalized } = normalizeMindMapNodeIds(rawData);
                  result.data = normalized;
                }
              }
            }
            // Fallback: try public_mindmaps (e.g. a bare mapId link to a published map).
            if (!result.data && !result.error && params.mapId && !params.mapId.startsWith('share_') && !params.sharedMapId && !params.publicMapId && !params.mapId.startsWith('public_')) {
              const cleanMapId = params.mapId.replace(/^public_/, '');
              const { data: row, error: readError } = await supabase.from('public_mindmaps').select('*').eq('id', cleanMapId).maybeSingle();
              if (readError) result.error = savedMapReadFailure(readError);
              if (row) {
                const rawData = normalizeLoadedPublicRow(row);
                const { data: normalized } = normalizeMindMapNodeIds(rawData);
                result.data = normalized;
                // Non-author viewers can't UPDATE the row directly under RLS — bump
                // the counter through the SECURITY DEFINER RPC here too. Mark counted
                // only on success so the effect can retry after a transient failure.
                const { error: viewError } = await supabase.rpc('increment_public_map_views', { p_map_id: cleanMapId });
                if (!viewError) viewCountedMapIdRef.current = cleanMapId;
              }
            }

            if (!result.data && !result.error) {
              result.error = "Mind map not found or you don't have permission to view it.";
            }
          } else if (params.topic1 || params.topic2) {
            result.error = COMPARISON_RETIRED_MESSAGE;
          } else if (params.topic) {
            if (!user) {
              router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
              return;
            }
            currentMode = 'standard';
            trackGenerationStart(trackingId, {
              sourceType: 'text',
              mode: 'single',
              depth: (params.depth || 'low') as AIGenerationMeta['depth'],
              persona: params.persona || aiPersona,
              userId: user?.id
            });
            result = await generate('topic', {
              topic: params.topic!,
              parentTopic: params.parent || undefined,
              targetLang: params.lang,
              persona: params.persona || aiPersona,
              depth: depthFromServer(params.depth),
              useSearch: params.useSearch === 'true',
            }, {
              provider: config.provider,
              apiKey: resolveActiveProviderApiKey(config),
              model: resolveActiveProviderTextModel(config),
              userId: user?.id,
            });
          }
 else if (params.sessionId) {
            const sourceOwner = safeGetItem<string>(`session-owner-${params.sessionId}`);
            if (sourceOwner && sourceOwner !== user?.id) throw new Error('This source session belongs to another account. Sign in with the account that created it.');
            if (user?.id) { try { safeSetItem(`session-owner-${params.sessionId}`, user.id); } catch { /* draft save can still be attempted */ } }
            const sessionType = safeGetItem<string>(`session-type-${params.sessionId}`);
            sessionContent = safeGetItem<{file?: string; text?: string; originalFile?: string; pdfDraft?: boolean}>(`session-content-${params.sessionId}`);

            // Bug #14: surface expired/missing session immediately instead of hanging loader
            if (!sessionContent || !sessionType) {
              setError('Your session has expired. Please go back and try again.');
              setIsLoading(false);
              return;
            }

            if (sessionContent) {
              setGenerationInput({ sessionId: params.sessionId, preview: canvasSourcePreview(sessionType, sessionContent) });
              let fileContent, additionalText, originalPdf;
              try {
                fileContent = sessionContent.file;
                additionalText = sessionContent.text;
                originalPdf = sessionContent.originalFile;
              } catch {
                fileContent = '';
                additionalText = '';
              }
              if (sessionContent.pdfDraft) {
                const { readPdfUpload } = await import('@/lib/pdf-upload-draft');
                originalPdf = await readPdfUpload(params.sessionId).catch(() => undefined);
                if (!originalPdf) throw new Error('The original PDF could not be restored. Upload it again from Home.');
              }

              if (sessionType) {
                pendingSourceFileType = sessionType;
              }
              if (fileContent) {
                pendingSourceFileContent = fileContent;
              }
              if (originalPdf) {
                pendingOriginalPdfContent = originalPdf;
              }

              if (!user) {
                router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
                return;
              }
              if (sessionType === 'image') {
                currentMode = 'vision-image';
                trackGenerationStart(trackingId, {
                  sourceType: 'image',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('image', {
                  imageDataUri: fileContent!,
                  context: additionalText,
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else if (sessionType === 'youtube') {
                currentMode = 'youtube';
                trackGenerationStart(trackingId, {
                  sourceType: 'youtube',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('youtube', {
                  url: fileContent!,
                  context: additionalText,
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else if (sessionType === 'pdf') {
                currentMode = 'vision-pdf';
                trackGenerationStart(trackingId, {
                  sourceType: 'pdf',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('pdf', {
                  text: fileContent!,
                  context: additionalText, // Include custom topic if provided
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else if (sessionType === 'text') {
                currentMode = 'vision-text';
                trackGenerationStart(trackingId, {
                  sourceType: 'text',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('text', {
                  text: fileContent!,
                  context: additionalText,
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else if (sessionType === 'website') {
                currentMode = 'website';
                trackGenerationStart(trackingId, {
                  sourceType: 'website',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('website', {
                  url: fileContent!,
                  context: additionalText,
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else if (sessionType === 'compare') {
                result.error = COMPARISON_RETIRED_MESSAGE;
              } else if (sessionType === 'multi') {
                currentMode = 'multi-source';
                trackGenerationStart(trackingId, {
                  sourceType: 'multi',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generate('text', {
                  // No user topic → leave blank so the flow names the map from the
                  // actual sources instead of a generic "Multi-Source Synthesis" label.
                  text: additionalText || params.topic || '',
                  context: fileContent!, 
                  targetLang: params.lang,
                  persona: params.persona || aiPersona,
                  depth: params.depth,
                  sessionId: params.sessionId || undefined,
                }, {
                  provider: config.provider,
                  apiKey: resolveActiveProviderApiKey(config),
                  model: resolveActiveProviderTextModel(config),
                  userId: user?.id,
                });
              } else {
                // Bug #14: unknown sessionType — don't leave loader hanging
                setError(`Unknown session type: "${sessionType}". Please go back and try again.`);
                setIsLoading(false);
                return;
              }
            }
          } else if (params.studioId) {
            const rawStudioData = sessionStorage.getItem(`studio-data-${params.studioId}`);
            if (rawStudioData) {
              try {
                const parsed = JSON.parse(rawStudioData);
                if (parsed.type === 'mindmap' || parsed.type === 'roadmap') {
                  if (parsed.data) {
                    result.data = await mapToMindMapData(parsed.data, (params.depth || 'low') as 'low' | 'medium' | 'deep') as MindMapWithId;
                    result.data.id = params.studioId;
                  }
                }
              } catch (e) {
                console.error('Failed to parse studio data', e);
                setError('Failed to load generated content.');
              }
            }
          } else {
            setIsLoading(false);
            return;
          }
        }

        setMode(currentMode);

        if (result.error) {
          trackFailure('GenerationError', result.error, pendingSourceFileType || 'text', currentMode);
          throw new Error(result.error);
        }
        if (!result.data) {
          trackFailure('NoData', 'No data returned', pendingSourceFileType || 'text', currentMode);
          throw new Error("No data returned from AI.");
        }

        // track completion for all modes that result in a new map
        if (!restoringDraft) trackCompletion(result.data.id || params.mapId || 'pending', result.data.nodeCount || 0, pendingSourceFileType || 'text', currentMode);


        if (result.data) {
          const parentMapId = (params as Record<string, unknown>).parentMapId as string | undefined;
          const isNewlyGenerated = !['saved', 'self-reference', 'studio'].includes(currentMode);
          if (isNewlyGenerated && !restoringDraft) {
            Object.assign(result.data, {
              id: undefined,
              canvasDraftId: crypto.randomUUID(),
              userId: user?.id,
              ...(currentMode === 'multi-source' ? { mode: 'multi' } : {}),
              sourceFileContent: pendingSourceFileContent ?? result.data.sourceFileContent,
              sourceFileType: pendingSourceFileType ?? result.data.sourceFileType ?? (params.topic && !parentMapId ? 'text' : undefined),
              sourceUrl: result.data.sourceUrl ??
                (pendingSourceFileType === 'youtube' || pendingSourceFileType === 'website' ? pendingSourceFileContent ?? undefined : undefined),
              originalPdfFileContent: pendingOriginalPdfContent ?? result.data.originalPdfFileContent,
              sourceFile2Content: (sessionContent as { file2?: string })?.file2 ?? result.data.sourceFile2Content,
              sourceFile2Type: (sessionContent as { file2Type?: string })?.file2Type ?? result.data.sourceFile2Type,
              parentMapId,
              isSubMap: Boolean(parentMapId),
            });
          }
          if (isNewlyGenerated && user) {
            // Keep the IDs used by the visible draft identical to the ones autosave writes.
            result.data = normalizeMindMapNodeIds(result.data).data;
          }
          if (!canvasMapKey(result.data)) result.data.canvasDraftId = crypto.randomUUID();
          const pdfSession = sessionContent?.pdfDraft && params.sessionId;
          const clearStagedPdf = () => {
            if (pdfSession) void import('@/lib/pdf-upload-draft').then(module => module.removePdfUpload(pdfSession)).catch(console.warn);
          };
          // Refresh balance after any successful AI generation
          refreshBalance();
          setMindMaps((prevMaps: any[]) => {
            if (params.isSelfReference) {
              const idIndex = prevMaps.findIndex(m => m.id === 'mindscape');
              if (idIndex !== -1) {
                const newMaps = [...prevMaps];
                newMaps[idIndex] = result.data!;
                setActiveMindMapIndexState(idIndex);
                return newMaps;
              }
            }

            const loadedMap = result.data!;
            const existingIndex = prevMaps.findIndex(m => loadedMap.id
              ? m.id === loadedMap.id
              : canvasMapKey(m) === canvasMapKey(loadedMap));
            if (existingIndex !== -1) {
              setActiveMindMapIndexState(existingIndex);
              return params.isRegenerating ? prevMaps.map((map, index) => index === existingIndex ? result.data! : map) : prevMaps;
            }
            const newMaps = [...prevMaps, result.data!];
            setActiveMindMapIndexState(newMaps.length - 1);
            return newMaps;
          });

          setIsLoading(false);

          if (isNewlyGenerated && user && result.data) {
            const draft = result.data;
            const draftKey = canvasMapKey(draft)!;
            draftStorageKeys.current.set(draftKey, recoveryStorageKey);
            markCanvasEdited(draft);
            draftRecoveries.current.set(draftKey, savedId => {
              try { sessionStorage.removeItem(recoveryStorageKey); } catch { /* storage unavailable */ }
              if (params.sessionId) {
                try {
                  sessionStorage.removeItem(`session-type-${params.sessionId}`);
                  sessionStorage.removeItem(`session-content-${params.sessionId}`);
                  sessionStorage.removeItem(`session-owner-${params.sessionId}`);
                } catch { /* storage unavailable */ }
              }
              clearStagedPdf();
              if (window.location.pathname === '/canvas' && window.location.search === startingLocation && canvasMapKey(mindMapRef.current) === draftKey) {
                navigateToMap(savedId, draft.topic || params.topic || undefined, true);
              }
            });
            void saveCanvasRevision(draft, false);
          }
        } else {
          setIsLoading(false);
        }
      } catch (e: any) {
        setError(e.message || 'An unknown error occurred.');
        setIsLoading(false);
      } finally {
        if (generationAbortRef.current === abortController) {
          generationAbortRef.current = null;
          setGenerationPartial(null);
        }
        isGeneratingRef.current = false;
        setGeneratingNodeId(null);
        clearRegenFlag();
      }
    };

    fetchMindMapData();
    // Dependencies are intentionally minimized: adding all referenced vars would
    // cause infinite re-render loops. The effect uses getParamKey as the primary
    // trigger and reads stable refs/closures for the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getParamKey, user, isUserLoading, handleSaveMap, saveCanvasRevision, markCanvasEdited, toast, params, config, aiPersona, setMindMaps, setActiveMindMapIndexState, activeMindMapIndex, navigateToMap, handleUpdateCurrentMap, setActiveMindMapIndex]);


  // Track views for community maps (covers maps that become public in the stack,
  // e.g. the author opening their own published map from the library).
  useEffect(() => {
    // Skip if the fetch path already counted this map (publicMapId / bare-mapId
    // loads) so a single open never double-increments. The ref holds the last
    // counted id, so a fresh URL load re-counts via the fetch path every open.
    const mapId = mindMap?.id;
    if (mapId && mindMap.isPublic && viewCountedMapIdRef.current !== mapId) {
      supabase
        .rpc('increment_public_map_views', { p_map_id: mapId })
        .then(({ error }) => {
          if (error) console.error('Failed to update views:', error);
          else viewCountedMapIdRef.current = mapId;
        });
    }
    // `supabase`, `viewCountedMapIdRef` intentionally omitted: stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mindMap?.id, mindMap?.isPublic]);


  const handleSaveMapFromHook = useCallback(async (silent = true) => {
    const map = mindMapRef.current;
    if (!map || params.isSelfReference || isReadOnlyPublicView) return;
    await saveCanvasRevision(map, silent);
  }, [saveCanvasRevision, params.isSelfReference, isReadOnlyPublicView]);

  // Each edited map keeps its debounce when the user switches Canvas views.
  useEffect(() => {
    const scheduled = autosaves.current;
    for (const [key, job] of scheduled) {
      if (user && user.id === job.ownerId && dirtyMapKeys.has(key)) continue;
      clearTimeout(job.timer);
      scheduled.delete(key);
    }
    if (!user) return;
    for (const map of mindMaps) {
      const key = canvasMapKey(map);
      if (!key || !dirtyMapKeys.has(key) || scheduled.get(key)?.confirmation.isCurrent() || (map.userId && map.userId !== user.id)) continue;
      const snapshot = dirtySnapshots.current.get(key);
      if (!snapshot || snapshot.ownerId !== user.id) continue;
      clearTimeout(scheduled.get(key)?.timer);
      const confirmation = captureCanvasSave(key);
      scheduled.set(key, { ownerId: user.id, confirmation, timer: setTimeout(() => {
        if (confirmation.isCurrent()) void saveCanvasRevision(snapshot.map, true, confirmation);
      }, 3000) });
    }
  }, [mindMaps, dirtyMapKeys, captureCanvasSave, saveCanvasRevision, user]);

  // Flush the latest accepted snapshots on in-app navigation, including edits
  // accepted before the debounce effect had a chance to schedule a timer.
  const flushUnsavedRef = useRef<() => void>(() => {});
  useEffect(() => {
    flushUnsavedRef.current = () => {
      for (const job of autosaves.current.values()) clearTimeout(job.timer);
      for (const [key, snapshot] of dirtySnapshots.current) {
        if (!user || snapshot.ownerId !== user.id || !getSaveGuard(key).isDirty()) continue;
        const job = autosaves.current.get(key);
        if (job?.inFlight && job.confirmation.isCurrent()) continue;
        void saveCanvasRevision(snapshot.map, true);
      }
    };
  }, [getSaveGuard, saveCanvasRevision, user]);
  useEffect(() => () => flushUnsavedRef.current(), []);

  useEffect(() => {
    // Warn on tab close if unsaved
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyMapKeys.size) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirtyMapKeys]);

  const canEditNodes = canOfferNodeEdit(mindMap, user?.id, Boolean(
    isReadOnlyPublicView || isPublicUrl || params.isSelfReference,
  ));

  const openNodeEdit: OpenNodeEdit = (nodeId, operation) => {
    if (!canEditNodes || !mindMap || mindMap.mode === 'compare') return;
    if (nodeEditBusy.current) {
      toast({ title: 'A node edit is already running', description: 'You can keep exploring while it finishes.' });
      return;
    }
    if (!mindMap.id || !isUUIDv4(mindMap.id) || hasUnsavedChanges || hookStatus !== 'idle') {
      toast({ title: 'Save the map first', description: 'Finish or save your current changes before editing a node.' });
      return;
    }
    const legacy = getLegacyNodeSelection(mindMap.subTopics ?? [], nodeId, mindMap.updatedAt);
    setNodeEdit({ mapId: mindMap.id, nodeId, operation, ...(legacy ? { legacy } : {}) });
  };

  const confirmNodeEdit = async (request: PendingNodeEdit, preview: NodeEditPreview, deleteLinked: boolean) => {
    if (!canEditNodes || request.mapId !== mindMapRef.current?.id || hasUnsavedChanges || nodeEditBusy.current) {
      return 'The current map is not ready to edit. Save or reopen it and try again.';
    }
    nodeEditBusy.current = true;
    const run = async () => {
      try {
        const result = await commitMindMapNodeEdit({
          ...request, token: preview.token, deleteLinked, language: params.lang,
          provider: config.provider, model: resolveActiveProviderTextModel(config),
        });
        if (result.error || !result.update) return result.error ?? 'Could not save this edit.';
        const deleted = new Set(result.deletedIds);
        const updated = { ...result.update, updatedAt: result.updatedAt };
        const active = mindMapRef.current;
        if (active?.id === request.mapId) {
          mindMapRef.current = { ...active, ...updated };
        }
        const withoutDeleted = mindMapsRef.current.filter(map => !map.id || !deleted.has(map.id));
        const activeWasDeleted = Boolean(active?.id && deleted.has(active.id));
        const destination = activeWasDeleted ? withoutDeleted.find(map => map.id === request.mapId) : active;
        const activeIndex = destination?.id ? withoutDeleted.findIndex(map => map.id === destination.id) : -1;
        setMindMaps(previous => previous.flatMap(map => {
          if (map.id && deleted.has(map.id)) return [];
          return [map.id === request.mapId ? { ...map, ...updated } : map];
        }));
        if (activeIndex >= 0) setActiveMindMapIndexState(activeIndex);
        if (activeWasDeleted && destination?.id) navigateToMap(destination.id, destination.topic);
        if (deleted.size) setMapHierarchy(previous => ({
          ...previous, allSubMaps: previous.allSubMaps.filter(map => !deleted.has(map.id)),
        }));
        if (request.operation !== 'delete') refreshBalance();
        toast({ title: request.operation === 'delete' ? 'Node deleted' : request.operation === 'regenerate' ? 'Node regenerated' : 'New nodes added' });
      } finally {
        nodeEditBusy.current = false;
      }
    };

    if (request.operation === 'delete') return run();
    if (request.operation === 'regenerate') {
      setRegeneratingBranch({ mapId: request.mapId, nodeId: request.nodeId, name: preview.name });
      blockedRegenerationMaps.current = new Set(deleteLinked ? preview.linked.map(map => map.id) : []);
    } else {
      toast({ title: 'Generating more nodes', description: `Adding new nodes under ${preview.name} in the background…` });
    }
    void run().then(error => {
      if (error) toast({ variant: 'destructive', title: request.operation === 'regenerate' ? 'Could not regenerate node' : 'Could not add nodes', description: error });
    }).catch(() => {
      toast({ variant: 'destructive', title: request.operation === 'regenerate' ? 'Could not confirm regeneration' : 'Could not confirm new nodes', description: 'Reopen the map before trying again.' });
    }).finally(() => {
      if (request.operation === 'regenerate') {
        blockedRegenerationMaps.current = new Set();
        setRegeneratingBranch(undefined);
      }
    });
    return undefined;
  };

  const hierarchyOwnerId = user?.id;
  const fetchMapHierarchy = useCallback(async (currentMapData: MindMapData) => {
    if (!hierarchyOwnerId || !currentMapData.id) return;
    const currentMapId = currentMapData.id;
    hierarchyAbort.current?.abort();
    const controller = new AbortController();
    hierarchyAbort.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const request = ++hierarchyRequest.current;
    await Promise.resolve();
    if (request !== hierarchyRequest.current) return;
    setHierarchyLoading(true);
    setFailedHierarchyMapId(undefined);
    try {

      // Include legacy relationships beyond the first database page.
      const allMaps = await collectDatabasePages((offset, size) => {
        if (request !== hierarchyRequest.current) return Promise.resolve({ data: [], error: null });
        return supabase.from('mindmaps').select(HIERARCHY_COLUMNS)
          .eq('user_id', hierarchyOwnerId).order('id').range(offset, offset + size - 1).abortSignal(signal);
      }, 100, signal);
      if (request !== hierarchyRequest.current) return;

      // Build a local lookup map for O(1) parent traversal
      const mapById = new Map(allMaps.map(m => [m.id, m]));

      // Walk up to find the root map (now O(1) per hop via mapById, no DB calls)
      let rootMapId = currentMapId;
      let currentId = currentMapId;
      let iterations = 0;
      let unresolvedParent = false;
      const ancestorIds = new Set<string>([currentMapId]);

      while (currentId && iterations < 10) {
        let nextParentId = null;

        // 1. Try upward pointer: does the current map declare a parent?
        const currentData = currentId === currentMapId ? currentMapData : mapById.get(currentId);
        if (currentData) {
          nextParentId = (currentData as Record<string, any>).parent_map_id as string || (currentData as Record<string, any>).content?.parentMapId as string || (currentData as Record<string, any>).parentMapId as string;
        }

        // 2. Fallback downward pointer: does ANY map in allMaps claim this map as a child?
        if (!nextParentId) {
          const parentMap = allMaps.find(m => {
            const content = m.content as Record<string, any>;
            return content?.nestedExpansions?.some((e: any) => e.id === currentId);
          });
          if (parentMap) {
            nextParentId = parentMap.id;
          }
        }

        if (nextParentId) {
          if (ancestorIds.has(nextParentId)) { unresolvedParent = true; break; }
          ancestorIds.add(nextParentId);
          let parent = mapById.get(nextParentId);
          if (!parent) {
            const { data: row, error: parentError } = await supabase
              .from('mindmaps')
              .select(HIERARCHY_COLUMNS)
              .eq('user_id', hierarchyOwnerId)
              .eq('id', nextParentId)
              .abortSignal(signal)
              .maybeSingle();
            if (parentError) throw parentError;
            if (row) {
              parent = row;
              mapById.set(row.id, row);
            }
          }
          if (request !== hierarchyRequest.current) return;
          if (parent) {
            rootMapId = nextParentId;
            currentId = nextParentId;
          } else {
            unresolvedParent = true;
            break; // Parent could not be loaded for this account.
          }
        } else {
          break; // This is the root
        }
        iterations++;
      }

      if (iterations >= 10) unresolvedParent = true;

      let rootMapData: { id: string; topic: string; icon?: string; createdAt?: string } | null = null;
      const rootParent = mapById.get(rootMapId);
      if (rootParent) {
        rootMapData = { id: rootMapId, topic: rootParent.topic || 'Untitled', icon: readHierarchyIcon(rootParent.content), createdAt: rootParent.created_at };
      } else if (rootMapId === currentMapId) {
        rootMapData = { id: currentMapId, topic: currentMapData.topic, icon: currentMapData.icon, createdAt: (currentMapData as unknown as Record<string, unknown>).created_at as string || currentMapData.createdAt as string };
      }

      // Build descendant tree in memory (no recursive DB queries)
      const allSubMaps: NestedExpansionItem[] = [];
      const visitedIds = new Set<string>([rootMapId]);

      const buildDescendants = (parentId: string, parentName: string, currentDepth: number) => {
        // Find all direct children from our local map dictionary using bi-directional checks
        const children = Array.from(mapById.values()).filter(m => {
          const declaredParent = m.parent_map_id || (m.content as Record<string, any>)?.parentMapId;
          if (declaredParent) return declaredParent === parentId;
          return (mapById.get(parentId)?.content as Record<string, any>)?.nestedExpansions?.some((e: any) => e.id === m.id);
        });
        for (const child of children) {
          if (visitedIds.has(child.id)) continue;
          visitedIds.add(child.id);
          const subMapData = normalizeLoadedMindMapRow({ ...child, parent_map_id: child.parent_map_id }) as MindMapWithId;
          allSubMaps.push({
            id: child.id,
            topic: child.topic,
            parentName,
            parentMapId: parentId,
            icon: readHierarchyIcon(child.content) || 'file-text',
            subCategories: [],
            createdAt: new Date(child.created_at).getTime(),
            depth: currentDepth,
            fullData: subMapData,
            status: 'completed',
          });
          buildDescendants(child.id, child.topic, currentDepth + 1);
        }
      };

      if (rootMapId) buildDescendants(rootMapId, rootMapData?.topic || 'Parent', 1);
      if (request === hierarchyRequest.current) setMapHierarchy({ rootMap: unresolvedParent ? null : rootMapData, allSubMaps });
    } catch (error) {
      if (request !== hierarchyRequest.current) return;
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      console.warn('Nested Maps lookup failed', typeof code === 'string' && code ? code : 'network or unknown error');
      setFailedHierarchyMapId(currentMapId);
    }
    finally { if (request === hierarchyRequest.current) setHierarchyLoading(false); }
    // `supabase` intentionally omitted: it is the stable getSupabaseClient() result
    // and adding it would cause unnecessary re-creation on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hierarchyOwnerId]);

  const hierarchyKey = !isReadOnlyPublicView && isUUIDv4(mindMap?.id) ? canvasHierarchyKey(mindMap) : '';
  useEffect(() => {
    if (!hierarchyKey) return;
    let active = true;
    Promise.resolve().then(() => {
      const current = mindMapRef.current;
      if (active && current?.id) void fetchMapHierarchy(current);
    });
    return () => { active = false; invalidateHierarchyRequest(); };
  }, [hierarchyKey, fetchMapHierarchy, invalidateHierarchyRequest]);

  const retryMapHierarchy = useCallback(() => {
    const current = mindMapRef.current;
    if (current?.id && !isReadOnlyPublicView) void fetchMapHierarchy(current);
  }, [fetchMapHierarchy, isReadOnlyPublicView]);


  const onMapUpdate = useCallback((updatedData: Partial<MindMapData> | ((prev: MindMapData) => Partial<MindMapData>)) => {
    const currentMap = mindMapRef.current;
    if (!currentMap) return;

    // Resolve functional updater
    const resolved = typeof updatedData === 'function' ? updatedData(currentMap) : updatedData;

    let hasActualChanges = false;
    for (const key in resolved) {
      const newVal = (resolved as unknown as Record<string, unknown>)[key];
      const oldVal = (currentMap as unknown as Record<string, unknown>)[key];
      if (newVal === undefined && oldVal === undefined) continue;

      const normalizeEmpty = (v: any) => (v ?? (Array.isArray(v) ? [] : (typeof v === 'object' && v !== null ? {} : undefined)));
      const newStr = JSON.stringify(normalizeEmpty(newVal));
      const oldStr = JSON.stringify(normalizeEmpty(oldVal));

      if (newStr !== oldStr) {
        hasActualChanges = true;
        break;
      }
    }

    if (hasActualChanges) {
      if (isReadOnlyPublicView) {
        handleUpdateCurrentMap(resolved);
        return;
      }

      const metadataOnlyKeys = new Set(['isPublic', 'publicCategories', 'isShared', 'thumbnailUrl']);
      const isMetadataOnlyUpdate = Object.keys(resolved).length > 0 &&
        Object.keys(resolved).every(k => metadataOnlyKeys.has(k));

      if (isMetadataOnlyUpdate) {
        handleUpdateCurrentMap(resolved);
        return;
      }

      // If subTopics changed (quiz deepening), update mindMapRef IMMEDIATELY
      // before scheduling the React state update. This prevents the supabase
      // real-time listener from overwriting new nodes with stale local data.
      if ('subTopics' in resolved) {
        const mergedMap = { ...currentMap, ...resolved } as MindMapData;
        // Update ref FIRST so the supabase listener has the correct data when it fires
        mindMapRef.current = mergedMap;
        handleReplaceCurrentMap(mergedMap);
        markCanvasEdited(mergedMap);
        // Save immediately - mindMapRef now has the correct data
        void saveCanvasRevision(mergedMap, true);
      } else {
        const mergedMap = { ...currentMap, ...resolved } as MindMapData;
        mindMapRef.current = mergedMap;
        handleUpdateCurrentMap(resolved);
        markCanvasEdited(mergedMap);
      }
    }
  }, [handleUpdateCurrentMap, handleReplaceCurrentMap, saveCanvasRevision, markCanvasEdited, isReadOnlyPublicView]);

  const onManualSave = useCallback(async () => {
    if (isReadOnlyPublicView) {
      if (mindMapRef.current?.isPublic && mindMapRef.current?.id) {
        if (!user) {
          toast({ variant: 'destructive', title: 'Sign In Required', description: 'Sign in to save your own copy of this map.' });
          return;
        }
        const { forkCommunityMapAction } = await import('@/app/actions/community');
        const cleanId = mindMapRef.current.id.replace(/^(public_|share_)/, '');
        const forkRes = await forkCommunityMapAction(cleanId);
        if (!forkRes.success || !forkRes.newMapId) {
          toast({ variant: 'destructive', title: 'Could not make a copy', description: forkRes.error || 'Please try again.' });
          return;
        }
        mapTracker.trackMapCloned(cleanId);
        toast({ title: 'Copy saved', description: 'A copy has been saved to your library.' });
        router.push(`/canvas?mapId=${forkRes.newMapId}`);
        return;
      }
      toast({ variant: 'destructive', title: 'Read-Only View', description: 'You cannot overwrite another user\'s map directly.' });
      return;
    }
    await handleSaveMapFromHook(false);
  }, [handleSaveMapFromHook, isReadOnlyPublicView, user, toast, mapTracker, router]);

  const promptGuestSignIn = useCallback((featureLabel: string) => {
    const redirect = typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`
      : '/canvas';
    toast({
      title: `Sign in to use ${featureLabel}`,
      description: 'This map is read-only while signed out. Sign in to chat with AI, explain nodes, and take quizzes.',
      action: (
        <ToastAction altText="Sign in" onClick={() => router.push(`/login?redirect=${encodeURIComponent(redirect)}`)}>
          Sign in
        </ToastAction>
      ),
    });
  }, [toast, router]);

  const handleExplainInChat = useCallback((message: ChatLaunchMessage) => {
    if (!user && !params.isSelfReference) {
      promptGuestSignIn('AI Chat');
      return;
    }
    setChatInitialMessage(message);
    setChatTopic(undefined);
    setChatMode('chat');
    setChatInitialView(undefined);
    setIsChatOpen(true);
  }, [user, params.isSelfReference, promptGuestSignIn, setChatInitialMessage, setChatTopic, setChatMode, setChatInitialView, setIsChatOpen]);

  const handleStartQuizForTopic = useCallback((topic?: string) => {
    if (!user && !params.isSelfReference) {
      promptGuestSignIn('Quizzes');
      return;
    }
    setChatTopic(topic);
    setChatInitialMessage(undefined);
    setChatInitialView(undefined);
    setChatMode('quiz');
    setIsChatOpen(true);
  }, [user, params.isSelfReference, promptGuestSignIn, setChatTopic, setChatInitialMessage, setChatInitialView, setChatMode, setIsChatOpen]);

  const handleViewSource = useCallback(() => {
    setSourceModalKey(activeMapKey);
  }, [activeMapKey]);

  const handleRegenerateClick = useCallback(async () => {
    // Ensure we match the Title Case values in our SelectItems
    const currentPersona = aiPersona || 'Teacher';
    const normalizedPersona = currentPersona.charAt(0).toUpperCase() + currentPersona.slice(1).toLowerCase();
    setTempPersona(normalizedPersona);
    const depth = params.depth || 'low';
    setTempDepth(depth as 'low' | 'medium' | 'deep');
    const depthSuggestion = await resolveDepthWithConfidence(params.topic || '');
    setDynamicItemRange({ min: depthSuggestion.suggestedItems.min, max: depthSuggestion.suggestedItems.max });
    setIsRegenDialogOpen(true);
  }, [aiPersona, params.depth, params.topic, setTempPersona, setTempDepth, setDynamicItemRange, setIsRegenDialogOpen]);

  const handleConfirmRegeneration = useCallback(() => {
    setIsRegenDialogOpen(false);

    const newParams = new URLSearchParams(window.location.search);
    const savedAgentId = mindMapRef.current?.mapAgentId || params.mapAgentId;
    if (savedAgentId) {
      newParams.set('mapAgentId', savedAgentId);
      newParams.delete('persona');
    } else {
      newParams.set('persona', tempPersona);
    }
    newParams.set('depth', tempDepth);
    newParams.set('_r', Date.now().toString());

    router.replace(`/canvas?${newParams.toString()}`);
  }, [router, params.mapAgentId, tempPersona, tempDepth, setIsRegenDialogOpen]);





  const handleOpenNestedMap = useCallback(async (mapData: MindMapData | null | undefined, expansionId: string) => {
    const id = mapData?.id || expansionId;
    const source = mindMapRef.current;
    if (id && id === source?.id) return;
    if (id && blockedRegenerationMaps.current.has(id)) {
      toast({ title: 'Sub-map update in progress', description: 'This sub-map is marked for removal if regeneration succeeds.' });
      return;
    }

    const inMemory = mindMapsRef.current.find(map => map.id === id);
    const entry = mapHierarchy.allSubMaps.find(item => item.id === id);
    const main = mapHierarchy.rootMap?.id === id ? mapHierarchy.rootMap : null;
    const destination = inMemory ?? mapData;
    const ticket = beginMapSwitch({
      id,
      topic: destination?.topic || entry?.topic || main?.topic,
      kind: entry || destination?.parentMapId || destination?.isSubMap ? 'Sub-map' : 'Main map',
      depth: entry?.depth,
    });
    try {
      let target = destination;
      if (!inMemory && id && user) {
        const { data: row, error: lookupError } = await supabase.from('mindmaps').select('*')
          .eq('id', id).eq('user_id', user.id).abortSignal(AbortSignal.timeout(12000)).maybeSingle();
        if (row) target = normalizeMindMapNodeIds(normalizeLoadedMindMapRow(row)).data;
        else if (!target) throw new Error(lookupError ? 'Could not load the selected map. Please try again.' : 'The selected map could not be found.');
      }
      if (!isCurrentMapSwitch(ticket)) return;
      if (source?.id !== mindMapRef.current?.id) { cancelMapSwitch(ticket); return; }
      if (!target) throw new Error('This map is not available.');

      const finalMap = { ...target, id: target.id || id };
      setMindMaps(prev => prev.some(map => map.id === finalMap.id) ? prev : [...prev, finalMap]);
      // Let the route select the map once. Changing the stack index first can briefly revisit the old URL.
      navigateToMap(finalMap.id, finalMap.topic, true);
    } catch (error) {
      if (!isCurrentMapSwitch(ticket)) return;
      cancelMapSwitch(ticket);
      toast({ variant: 'destructive', title: 'Could not open map', description: error instanceof Error ? error.message : 'Please try again.' });
    }
  }, [beginMapSwitch, cancelMapSwitch, isCurrentMapSwitch, mapHierarchy, navigateToMap, setMindMaps, supabase, toast, user]);

  // Keep the active entry in place until the route has switched away from a deleted map.
  useEffect(() => {
    if (!deletedNestedMapId || !mindMap?.id || mindMap.id === deletedNestedMapId) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const filtered = mindMaps.filter(map => map.id !== deletedNestedMapId);
      if (filtered.length !== mindMaps.length) {
        const index = filtered.findIndex(map => map.id === mindMap.id);
        if (index < 0) return;
        setMindMaps(filtered);
        setActiveMindMapIndexState(index);
      }
      setDeletedNestedMapId(undefined);
    });
    return () => { active = false; };
  }, [deletedNestedMapId, mindMap?.id, mindMaps, setMindMaps, setActiveMindMapIndexState]);

  const handleDeleteNestedMap = async (id: string) => {
    const root = mapHierarchy.rootMap;
    if (!id || !user || !root || id === root.id || isReadOnlyPublicView || nestedDeleteLock.current) {
      throw new Error("Could not verify that this sub-map is available to delete.");
    }
    const target = mapHierarchy.allSubMaps.find(map => map.id === id);
    if (!target?.parentMapId) throw new Error("Could not verify this sub-map. Reload Nested Maps before trying again.");
    nestedDeleteLock.current = true;
    try {
      // Never infer permission or leaf status from the visible/filtered diagram.
      const [targetResult, childrenResult, parentResult] = await Promise.all([
        supabase.from('mindmaps').select(HIERARCHY_COLUMNS).eq('id', id).eq('user_id', user.id).maybeSingle(),
        supabase.from('mindmaps').select('id').eq('user_id', user.id)
          .or('parent_map_id.eq.' + id + ',content->>parentMapId.eq.' + id).limit(1),
        supabase.from('mindmaps').select('content').eq('id', target.parentMapId).eq('user_id', user.id).maybeSingle(),
      ]);
      const row = targetResult.data;
      if (targetResult.error || childrenResult.error || parentResult.error || !row || !parentResult.data) {
        throw new Error('Could not verify this map and its parent. Nothing was deleted.');
      }
      const embedded = (content: unknown) => {
        const items = (content as { nestedExpansions?: Array<{ id?: string }> } | null)?.nestedExpansions;
        return Array.isArray(items) ? items : [];
      };
      if (childrenResult.data?.length || embedded(row.content).length ||
          mapHierarchy.allSubMaps.some(map => map.parentMapId === id) ||
          mindMapsRef.current.some(map => map.parentMapId === id)) {
        throw new Error("Delete this map’s sub-maps first.");
      }
      if (row.parent_map_id !== target.parentMapId || embedded(parentResult.data.content).some(item => item?.id === id)) {
        throw new Error('This older sub-map is still embedded in its parent. It was not deleted.');
      }
      let rootData: MindMapData | undefined;
      if (mindMapRef.current?.id === id) {
        const { data, error } = await supabase.from('mindmaps').select('*').eq('id', root.id).eq('user_id', user.id).maybeSingle();
        if (error || !data) throw new Error('Could not open the main map safely. Nothing was deleted.');
        rootData = normalizeMindMapNodeIds(normalizeLoadedMindMapRow(data)).data;
      }
      const { data: deleted, error } = await supabase.from('mindmaps').delete()
        .eq('user_id', user.id).eq('id', id).eq('parent_map_id', target.parentMapId).select('id').maybeSingle();
      if (error || deleted?.id !== id) throw new Error('The sub-map could not be deleted. Please try again.');
      setMapHierarchy(prev => ({ ...prev, allSubMaps: prev.allSubMaps.filter(map => map.id !== id) }));
      setDeletedNestedMapId(id);
      if (rootData && mindMapRef.current?.id === id) await handleOpenNestedMap(rootData, root.id);
      toast({ title: "Sub-map deleted" });
    } finally {
      nestedDeleteLock.current = false;
    }
  };

  const handleBreadcrumbSelect = useCallback((index: number) => {
    const target = mindMapsRef.current[index];
    if (target?.id) void handleOpenNestedMap(target, target.id);
    else if (target) setActiveMindMapIndex(index);
  }, [handleOpenNestedMap, setActiveMindMapIndex]);

  const handleGenerateAndOpenSubMap = useCallback(async (subTopic: string, nodeId?: string, _contextPath?: string, mode: 'foreground' | 'background' = 'background', branchDepth?: 'low' | 'medium' | 'deep', explicitParentMapId?: string) => {
    const parent = mindMapRef.current;
    if (!user || isReadOnlyPublicView || params.isSelfReference || !parent) {
      toast({ title: 'Save your own map first', description: 'Sign in and open a map you own to create a sub-map.' });
      return;
    }
    if (explicitParentMapId && explicitParentMapId !== parent.id) return;
    const matchesOrigin = (topic: string, origin?: string) => origin ? origin === nodeId : topic === subTopic;
    const localChild = parent.id ? mindMapsRef.current.find(map => map.parentMapId === parent.id && matchesOrigin(map.topic, map.sourceNodeId)) : undefined;
    const existing = [...(parent.nestedExpansions ?? []), ...mapHierarchy.allSubMaps.filter(item => parent.id && item.parentMapId === parent.id)]
      .find(item => (item.status === 'completed' || !item.status) && matchesOrigin(item.topic, item.fullData?.sourceNodeId));
    if (localChild?.id || existing) {
      if (mode === 'foreground') await handleOpenNestedMap(localChild ?? existing?.fullData, localChild?.id ?? existing!.id);
      else toast({ title: 'Sub-map already exists', description: 'You can open it from Nested Maps.' });
      return;
    }
    try {
      const result = await expandNode(subTopic, nodeId || subTopic, { mode, branchDepth, explicitParentMapId });
      if (!result) return;
      refreshBalance();

      // The child row carries the durable link. Don't autosave whichever map is now active.
      if (result.shouldOpen) {
        beginMapSwitch({ id: result.newId, topic: subTopic, kind: 'Sub-map' });
        navigateToMap(result.newId, subTopic, true);
      }
      else if (!parent.id && canvasMapKey(mindMapRef.current) === canvasMapKey(parent)) navigateToMap(result.parentId, parent.topic);
      else if (mindMapRef.current?.id === result.parentId) retryMapHierarchy();
      toast({ title: 'Sub-map saved', description: 'Find it under its parent in Nested Maps.' });
    } catch (error) {
      refreshBalance();
      toast({ variant: 'destructive', title: 'Could not create sub-map', description: error instanceof Error ? error.message : 'Please try again.' });
    }
  }, [user, isReadOnlyPublicView, params.isSelfReference, mapHierarchy.allSubMaps, expandNode, handleOpenNestedMap, navigateToMap, refreshBalance, toast, beginMapSwitch, retryMapHierarchy]);

  const handleShare = useCallback(async () => {
    if (!mindMap || isSharing) return;
    const rawId = mindMap.id;
    if (!rawId) {
      toast({ variant: "destructive", title: "Save Required", description: "Please save the map before sharing." });
      return;
    }

    setIsSharing(true);
    try {
      const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
      const cleanId = rawId.replace(/^(public_|share_)/, '');

      // A viewer can copy the link they already opened without trying to
      // create or replace the original owner's saved share.
      if (isSharedView) {
        const url = new URL('/canvas', baseUrl);
        url.searchParams.set(params.sharedMapId ? 'sharedMapId' : 'mapId', params.sharedMapId || params.mapId || rawId);
        if (params.lang && params.lang !== 'en') url.searchParams.set('lang', params.lang);
        return { url: url.href, description: 'Anyone with this link can view this mind map.' };
      }

      if (mindMap.isPublic) {
        const url = new URL('/canvas', baseUrl);
        url.searchParams.set('publicMapId', cleanId);
        if (params.lang && params.lang !== 'en') url.searchParams.set('lang', params.lang);
        return { url: url.href, description: 'Anyone with this link can view this public mind map.' };
      }

      // Sharing reads the confirmed saved row, so flush the visible edit
      // first when the Canvas still has unsaved changes.
      if (hasUnsavedChanges) {
        const savedId = await saveCanvasRevision(mindMap, true);
        if (!savedId) throw new Error('Save this map before sharing.');
      }

      const shareId = `share_${cleanId}`;
      const shareRes = await shareMindMapAction({
        id: shareId,
        originalMapId: cleanId,
      });

      if (!shareRes.success) throw new Error(shareRes.error || 'Failed to generate share link.');

      const url = new URL('/canvas', baseUrl);
      url.searchParams.set('mapId', shareId);
      if (params.lang && params.lang !== 'en') url.searchParams.set('lang', params.lang);
      return { url: url.href, description: 'Anyone with this link can view this mind map.' };
    } catch (err: any) {
      toast({ variant: "destructive", title: "Sharing Failed", description: err.message || "Failed to generate share link." });
    } finally { setIsSharing(false); }
  }, [mindMap, isSharing, setIsSharing, toast, params.lang, params.sharedMapId, params.mapId, isSharedView, hasUnsavedChanges, saveCanvasRevision]);

  const sessionInput = generationInput?.sessionId === params.sessionId ? generationInput?.preview : undefined;
  const savedTargetId = params.mapId || params.sharedMapId || params.publicMapId;
  const isOpeningSavedMap = Boolean(!params.isRegenerating && (savedTargetId || params.compareHistoryId));
  const savedPreview = savedMapPreview?.requestKey === getParamKey() ? savedMapPreview : undefined;
  const knownSavedMap = savedTargetId && mindMaps.find(map => map.id === savedTargetId || map.id === savedTargetId.replace(/^public_/, ''));
  const pm = generationPartial?.previewMap;
  const showPreview = Boolean(pm || isOpeningSavedMap || params.isRegenerating || params.topic || params.sessionId);
  const loadingTitle = canvasLoadingTitle({
    savedTitle: savedPreview?.title || (knownSavedMap ? knownSavedMap.shortTitle || knownSavedMap.topic : undefined),
    isSaved: Boolean(isOpeningSavedMap || savedTargetId),
    topic: params.topic,
    source: sessionInput,
    streamedTitle: pm?.shortTitle || pm?.topic || generationPartial?.shortTitle,
  });
  const loadingPersona = params.mapAgentName || params.persona || aiPersona;
  const streamingPreviewMap: MindMapData | null = isInitialLoading && showPreview ? {
    mode: 'single',
    topic: loadingTitle,
    icon: savedPreview?.map?.icon || pm?.icon || 'sparkles',
    depth: params.depth,
    aiPersona: loadingPersona,
    subTopics: (savedPreview?.map?.mode !== 'compare' ? savedPreview?.map?.subTopics : undefined) ?? pm?.subTopics ?? [],
  } : null;


  const liveCanvasRef = useLiveCanvasFollow(generationPartial?.previewMap, isLoading);

  if (isLoading) {
    const progress = (
      <NeuralLoader
        stage={generationStage}
        completedStages={completedStages}
        events={generationEvents}
        partial={generationPartial}
        compact={!streamingPreviewMap || Boolean(streamingPreviewMap.subTopics?.length)}
        topic={streamingPreviewMap && loadingTitle !== 'Opening saved map' ? loadingTitle : undefined}
        isOpeningSavedMap={isOpeningSavedMap}
        onStop={handleStopGeneration}
      />
    );
    return (
      <>
        {streamingPreviewMap ? (
          <div ref={liveCanvasRef} className="min-h-screen w-full px-3 pb-28 sm:px-8">
            <div className="mx-auto w-full max-w-6xl">
              <MindMap
                key="streaming-preview"
                data={streamingPreviewMap}
                isSaved={false}
                onSaveMap={() => {}}
                onExplainInChat={() => {}}
                onGenerateNewMap={() => {}}
                onStartQuiz={() => {}}
                generatingNode={null}
                selectedLanguage={params.lang}
                onAIPersonaChange={() => {}}
                aiPersona={loadingPersona}
                onRegenerate={() => {}}
                isRegenerating
                canRegenerate={false}
                status="generating"
                isStreamingPreview
                isOpeningSavedMap={isOpeningSavedMap}
              />
            </div>
          </div>
        ) : null}
        {progress}
      </>
    );
  }

  if (error) {
    const { title, description, canRetry, signIn, aiLab, sample } = getCanvasLoadError(error, {
      signedIn: Boolean(user),
      savedMap: loadAttemptIsSaved,
    });

    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 text-muted-foreground p-6 sm:p-8 max-w-2xl mx-auto text-center">
        <div className="w-16 h-16 rounded-2xl bg-destructive/15 border border-destructive/30 flex items-center justify-center">
          <ZapOff className="h-8 w-8 text-destructive" aria-hidden="true" />
        </div>
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            {title}
          </h1>
          <p className="text-muted-foreground leading-relaxed max-w-lg mx-auto text-sm sm:text-base">
            {description}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-2 w-full sm:w-auto">
          {canRetry && <Button onClick={() => window.location.reload()} size="lg" className="rounded-xl gap-2 font-semibold px-6">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try Again
          </Button>}
          {(signIn || aiLab) && (
            <Button asChild size="lg" variant="secondary" className="rounded-xl gap-2 font-semibold px-6">
              <Link prefetch={false} href={aiLab ? "/profile?tab=lab" : `/login?redirect=${encodeURIComponent(typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/canvas')}`}>
                <Key className="h-4 w-4" aria-hidden="true" /> {aiLab ? "Open AI Lab" : "Sign in"}
              </Link>
            </Button>
          )}
          {sample && (
            <Button variant="secondary" onClick={() => router.push(MINDSCAPE_TOUR_URL)} size="lg" className="rounded-xl font-semibold px-6">
              Explore MindScape in Canvas
            </Button>
          )}
          <Button variant="outline" onClick={() => router.push('/')} size="lg" className="rounded-xl gap-2 font-semibold px-6">
            Go Home
          </Button>
        </div>
      </div>
    );
  }

  if (!mindMap) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] gap-6 text-center px-4">
        <div className="p-4 rounded-2xl bg-primary/15 border border-primary/30 text-accent">
          <Sparkles className="h-10 w-10" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="text-2xl font-bold text-foreground font-orbitron tracking-tight">No Active Mind Map</h1>
          <p className="text-muted-foreground text-sm">You haven&apos;t opened or created a mind map yet. Enter a topic or upload a file on the home page to begin.</p>
        </div>
        <Button onClick={() => router.push('/')} size="lg" className="rounded-xl font-bold px-8 h-12">
          Create a Mind Map
        </Button>
      </div>
    );
  }

  const feedbackMapId = user && !isReadOnlyPublicView && mindMap.mode !== 'compare' ? mindMap.id : undefined;
  const activeFeedback = feedbackMap && feedbackMap.userId === user?.id && feedbackMap.id === feedbackMapId ? feedbackMap : undefined;
  const noteFeedbackContext = (context: FirstMapContext) => {
    if (!feedbackMapId || !user) return;
    const now = Date.now();
    setFeedbackMap(previous => {
      if (previous?.id === feedbackMapId && previous.userId === user.id && now - previous.cycle < 86_400_000) {
        return previous.context === context ? previous : { ...previous, context };
      }
      return { id: feedbackMapId, userId: user.id, context, cycle: now };
    });
  };

  return (
    <>
      <MapSwitchIndicator notice={mapSwitchNotice} />
      {nodeEdit?.mapId === mindMap.id && nodeEdit && <NodeEditDialog request={nodeEdit} previewEdit={previewMindMapNodeEdit} onConfirm={confirmNodeEdit} onClose={() => setNodeEdit(undefined)} />}
      {activeFeedback && <FirstMapFeedback key={activeFeedback.userId + ':' + activeFeedback.id + ':' + activeFeedback.cycle} mapId={activeFeedback.id} context={activeFeedback.context}
        paused={isChatOpen || isSourceFileModalOpen || isRegenDialogOpen || Boolean(mapSwitchNotice)} />}
      <h2 className="sr-only">{mindMap.topic} Mind Map</h2>
      {mindMap.generationSource && (
        <p className="mx-auto mb-2 w-fit max-w-[90%] break-words rounded-full border border-border bg-card px-3 py-1 text-center text-xs text-muted-foreground">
          {describeMapGenerationSource(mindMap.generationSource)}
        </p>
      )}
      {Array.isArray(mindMap.videoSourceCoverage) && mindMap.videoSourceCoverage.length > 0 && (
        <p className="mx-auto mb-2 w-fit max-w-[90%] rounded-full border border-border bg-card px-3 py-1 text-center text-xs text-muted-foreground">
          Video sources: {mindMap.videoSourceCoverage.join(' · ')}
        </p>
      )}
      <div className="flex flex-col items-center px-3 sm:px-8 pb-8">
        <div className={cn(
          "w-full mx-auto",
          mindMap.mode === 'compare' ? "max-w-[1600px]" : "max-w-6xl"
        )}>
          <Profiler id="MindMap" threshold={1}>
          <MindMap
            key={activeMindMapIndex}
            data={mindMap}
            isSaved={isSaved}
            hasUnsavedChanges={hasUnsavedChanges}
            onSaveMap={onManualSave}
            onExplainInChat={handleExplainInChat}
            onGenerateNewMap={handleGenerateAndOpenSubMap}
            onEditNode={canEditNodes ? openNodeEdit : undefined}
            nodeRegeneration={regeneratingBranch?.mapId === mindMap.id ? regeneratingBranch : undefined}
            onOpenNestedMap={handleOpenNestedMap}
            onStartQuiz={feedbackMapId ? topic => { noteFeedbackContext('quiz'); handleStartQuizForTopic(topic); } : handleStartQuizForTopic}
            onFirstMapExplore={feedbackMapId ? noteFeedbackContext : undefined}
            generatingNode={activeGeneratingNodeId}
            selectedLanguage={params.lang}
            onAIPersonaChange={handlePersonaChange}
            aiPersona={mindMap.aiPersona || aiPersona}
            onRegenerate={handleRegenerateClick}
            isRegenerating={isLoading}
            canRegenerate={mode !== 'self-reference' && mindMap?.mode !== 'compare' && !isReadOnlyPublicView}
            isReadOnlyPublicView={isReadOnlyPublicView}
            onMapPublished={mapTracker.trackMapPublished}
            onMapUnpublished={mapTracker.trackMapUnpublished}
            onMapCloned={mapTracker.trackMapCloned}
            nestedExpansions={mindMap?.nestedExpansions || EMPTY_ARRAY}
            mindMapStack={mindMaps}
            activeStackIndex={activeMindMapIndex}
            onStackSelect={handleBreadcrumbSelect}
            onUpdate={onMapUpdate}
            status={hookStatus}
            onDeleteNestedMap={user && mapHierarchy.rootMap ? handleDeleteNestedMap : undefined}
            onPracticeQuestionClick={handleExplainInChat}
            useFileAware={useFileAwareContext}
            onToggleFileAware={handleToggleFileAware}
            onViewSource={handleViewSource}
            hasSourceFile={hasSourceFile}
            hasFileContext={hasFileContext}
            rootMap={mapHierarchy.rootMap}
            allSubMaps={mapHierarchy.allSubMaps}
            hierarchyLoading={hierarchyLoading}
            onRetryHierarchy={mindMap?.id && failedHierarchyMapId === mindMap.id ? retryMapHierarchy : undefined}
            onShare={handleShare}
            isSharing={isSharing}
            onOpenPinnedMessages={handleOpenPinnedMessages}
            pinnedMessagesCount={pinnedMessagesCount}
            onQuizDeepenRef={quizDeepenRef}
            zoomToNodeRef={zoomToNodeRef}
            resonanceNodes={resonanceNodes}
          />
          </Profiler>

              {/* Search References Panel */}
          {mindMap.searchSources && mindMap.searchSources.length > 0 && (
            <SearchReferencesPanel
              sources={mindMap.searchSources}
              images={mindMap.searchImages}
              timestamp={mindMap.searchTimestamp}
            />
          )}
          <FAQSection title="Canvas FAQ" items={CANVAS_FAQS} showSearch={false} className="mb-16" />
        </div>
      </div>

      {/* Regeneration Configuration Dialog */}
      <Dialog open={isRegenDialogOpen} onOpenChange={setIsRegenDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-[2rem]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black text-white flex items-center gap-3 font-orbitron uppercase tracking-tighter">
              <RefreshCw className="h-6 w-6 text-purple-400" />
              Regenerate Mind Map
            </DialogTitle>
            <DialogDescription className="text-zinc-400 font-medium tracking-tight">
              Customize how you want the AI to rethink this topic.
              <span className="block mt-2 text-xs font-semibold text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5">
                ⚠️ Notice: Regenerating will replace existing node layouts and custom edits on this canvas.
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-6 py-6">
            {(mindMap?.mapAgentId || params.mapAgentId) ? (
              <p className="text-sm text-muted-foreground">Uses the saved map Agent and tries your connected provider first.</p>
            ) : <div className="space-y-3">
              <label htmlFor="regen-persona" className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1 font-orbitron">AI Persona</label>
              <Select value={tempPersona} onValueChange={setTempPersona}>
                <SelectTrigger id="regen-persona" aria-label="Select AI persona" className="w-full h-12 border border-border bg-background/80 text-xs font-bold uppercase tracking-wider text-foreground rounded-2xl px-4 font-orbitron flex items-center justify-between">
                  <SelectValue placeholder="Select Persona" />
                </SelectTrigger>                 <SelectContent className="z-[1000] !pointer-events-auto">
                  <SelectItem value="Teacher" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <UserRound className="w-4 h-4 text-blue-400" />
                      <span>Teacher (Educational)</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="Concise" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <ZapIcon className="w-4 h-4 text-amber-400" />
                      <span>Concise (Brief)</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="Creative" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-pink-400" />
                      <span>Creative (Imaginative)</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="Sage" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <Brain className="w-4 h-4 text-purple-400" />
                      <span>Cognitive Sage (Philosophical)</span>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>}

            <div className="space-y-3">
              <label htmlFor="regen-depth" className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1 font-orbitron">Map Depth</label>
              <Select value={tempDepth} onValueChange={async (val: any) => {
                setTempDepth(val);
                const analysis = await analyzeTopicComplexity(params.topic || '');
                const depthRanges = {
                  low: { min: 24, max: 40 },
                  medium: { min: 60, max: 90 },
                  deep: { min: 100, max: 150 },
                };
                const base = depthRanges[val as keyof typeof depthRanges];
                const bonus = Math.min(30, analysis.complexity * 5 + (val === 'deep' ? 15 : val === 'medium' ? 10 : 0));
                setDynamicItemRange({ min: base.min + bonus, max: base.max + bonus });
              }}>
                <SelectTrigger id="regen-depth" aria-label="Select map depth" className="w-full h-12 border border-border bg-background/80 text-xs font-bold uppercase tracking-wider text-foreground rounded-2xl px-4 font-orbitron flex items-center justify-between">
                  <SelectValue placeholder="Select Depth" />
                </SelectTrigger>                 <SelectContent className="z-[1000] !pointer-events-auto">
                  <SelectItem value="low" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 opacity-40 shrink-0" />
                      <span>Quick Overview ({dynamicItemRange.min >= 24 && dynamicItemRange.max <= 40 ? '24-40' : `${dynamicItemRange.min}-${dynamicItemRange.max}`} items)</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="medium" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <List className="w-4 h-4 opacity-40 shrink-0" />
                      <span>Balanced Exploration ({dynamicItemRange.min >= 60 && dynamicItemRange.max <= 90 ? '75' : `${dynamicItemRange.min}-${dynamicItemRange.max}`} items)</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="deep" className="text-[11px] font-bold uppercase font-orbitron py-3 focus:bg-white/10 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-400" />
                      <span>Deep Knowledge Dive ({dynamicItemRange.min >= 100 && dynamicItemRange.max <= 150 ? '120' : `${dynamicItemRange.min}-${dynamicItemRange.max}`} items)</span>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-3 sm:gap-2 pt-2">
            <Button variant="ghost" onClick={() => setIsRegenDialogOpen(false)} className="rounded-2xl border border-white/5 text-zinc-400 hover:text-white hover:bg-white/5 font-black font-orbitron uppercase tracking-widest px-6 h-12">
              Cancel
            </Button>
            <Button onClick={handleConfirmRegeneration} className="rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black font-orbitron uppercase tracking-widest px-8 h-12 shadow-[0_0_25px_rgba(139,92,246,0.2)] hover:shadow-[0_0_35px_rgba(139,92,246,0.4)] transition-all">
              Regenerate Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <button
        type="button"
        onClick={() => {
          if (!user && !params.isSelfReference) {
            promptGuestSignIn('AI Chat');
            return;
          }
          setIsChatOpen(true);
        }}
        className="fixed bottom-6 right-6 rounded-full clay-btn-primary p-4 text-white shadow-lg transition-transform hover:scale-105 z-50"
        aria-label="Open AI Chat Assistant"
      >
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </button>

      {/* View Source File Button */}
      {hasSourceFile && !sourceContextError && (
        <button
          onClick={handleViewSource}
          className="clay-btn fixed bottom-24 right-6 rounded-full p-4 text-zinc-300 transition-all hover:scale-110 hover:text-white z-50 group flex items-center justify-center"
          aria-label="View Source File"
          title="View Source File"
        >
          {mindMap.mode === 'compare' ? (
             <Scale className="h-5 w-5 text-primary" />
          ) : sourceFileType === 'image' ? (
            <ImageIcon className="h-5 w-5" />
          ) : sourceFileType === 'youtube' ? (
            <Video className="h-5 w-5 text-red-500" />
          ) : sourceFileType === 'website' ? (
            <Globe className="h-5 w-5 text-blue-400" />
          ) : (
            <FileText className="h-5 w-5" />
          )}
        </button>
      )}

      {sourceContextError && <div role="alert" className="fixed bottom-24 right-6 z-50 flex max-w-[calc(100vw-3rem)] items-center gap-2 rounded-md border border-border bg-card p-3 text-xs sm:max-w-sm"><span>{sourceContextError}</span><Button size="sm" variant="outline" onClick={retrySourceContext}>Retry source</Button></div>}
      {isSourceFileModalOpen && !sourceContextError && <SourceFileModal
        key={activeMapKey}
        isOpen={isSourceFileModalOpen}
        onClose={() => setSourceModalKey(undefined)}
        sourceFileContent={sourceFileContent ?? null}
        sourceFileType={sourceFileType ?? null}
        originalPdfFileContent={originalPdfFileContent ?? null}
        sourceFile2Content={sourceFile2Content}
        sourceFile2Type={sourceFile2Type}
        originalPdf2FileContent={originalPdf2FileContent}
        mindMap={mindMap}
      />}



      <ErrorBoundary sectionName="Chat Panel">
        <DeferredChatPanel
          isOpen={isChatOpen}
          onClose={() => {
            setIsChatOpen(false);
            setChatInitialMessage(undefined);
            setChatInitialView(undefined);
            setChatMode('chat');
            setChatTopic(undefined);
          }}
          initialView={chatInitialView}
          canvasPinnedMessages={pinnedMessages}
          onCanvasUnpin={removePinnedMessage}
          topic={chatTopic || (mindMap?.topic) || 'General Conversation'}
          initialMode={chatMode}
          initialMessage={chatInitialMessage}
          mindMapData={mindMap || undefined}
          sessionId={params.mapId || params.sessionId || undefined}
          usePdfContext={useFileAwareContext}
          onUsePdfContextChange={setUseFileAwareContext}
          sourceFileContent={chatSourceContent}
          sourceFileType={chatSourceType}
          isSourceContextLoading={isSourceContextLoading}
          sourceContextError={sourceContextError}
          onRetrySourceContext={retrySourceContext}
          onMindMapGenerated={async (data) => {
            const draft = { ...data, id: undefined, canvasDraftId: crypto.randomUUID(), userId: user?.id };
            handleReplaceCurrentMap(draft);
            markCanvasEdited(draft);
            return await saveCanvasRevision(draft, true);
          }}
          onApplyMapProposal={(proposal) => {
            const current = mindMapRef.current || mindMap;
            if (!current) {
              return { ok: false, error: 'Open a mind map first to apply edits.' };
            }
            const result = applyMindMapProposal(current, proposal);
            if (!result.applied) {
              return { ok: false, error: result.error || 'Could not apply this proposal.' };
            }
            const updatedMap = result.data as MindMapData;
            mindMapRef.current = updatedMap;
            handleReplaceCurrentMap(updatedMap);
            markCanvasEdited(updatedMap);
            return { ok: true, summary: result.summary };
          }}
          onOpenPinnedMessages={handleOpenPinnedMessages}
          onAddMindMapPin={(question, response) => {
            addPinnedMessage(question, response, params.mapId || params.sessionId || undefined);
          }}
          onRemoveMindMapPin={(messageId) => {
            const pinToRemove = pinnedMessages.find(p => 
              (p.response?.messageId ?? p.soloMessage?.messageId ?? p.question?.messageId) === messageId
            );
            if (pinToRemove) {
              removePinnedMessage(pinToRemove.id);
            }
          }}
          onQuizDeepen={(weakSections, quizTopic) => {
            quizDeepenRef.current?.(weakSections, quizTopic);
          }}
          onTopicClick={(topic) => {
            // 1. Try to zoom if it exists in current map
            if (zoomToNodeRef.current) {
              zoomToNodeRef.current(topic);
            }
            // 2. Also generate/open submap if it doesn't exist or as a fallback
            handleGenerateAndOpenSubMap(topic, undefined, undefined, 'background');
          }}
          onLatestResponse={handleLatestChatResponse}
        />
      </ErrorBoundary>

    </>
  );
}

/**
 * The main wrapper for the mind map page.
 * It uses Suspense to show a loading fallback while the page content is being prepared.
 */
export default function MindMapPage() {
  return (
    <ErrorBoundary sectionName="Canvas">
      <TooltipProvider delayDuration={300}>
          <MindMapPageContent />
      </TooltipProvider>
    </ErrorBoundary>
  );
}

// ── Performance Monitoring ───────────────────────────────────────────────
// Key components are wrapped with Profiler inside the render section below
