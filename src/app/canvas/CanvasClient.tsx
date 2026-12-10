
'use client';

import 'katex/dist/katex.min.css';
import 'prismjs/themes/prism-tomorrow.css';
import Link from 'next/link';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import { MindMap } from '@/components/mind-map';
import { MindMapData, NestedExpansionItem, MindMapWithId } from '@/types/mind-map';
import { COMPARISON_RETIRED_MESSAGE } from '@/lib/retired-compare';
import type { ChatLaunchMessage } from '@/types/chat';
import { FAQSection } from '@/components/faq-section';
import { CANVAS_FAQS } from '@/data/faq';
import { NeuralLoader } from '@/components/loading/neural-loader';
import { ErrorBoundary } from '@/components/error-boundary';
import { safeGetItem } from '@/lib/storage';
import { useXP } from '@/contexts/xp-context';
import { resolveActiveProviderApiKey, resolveActiveProviderTextModel } from '@/lib/ai-provider-helpers';
import dynamic from 'next/dynamic';

const ChatPanel = dynamic(() => import('@/components/chat-panel').then(mod => mod.ChatPanel), {
  ssr: false,
  loading: () => null
});

import { SearchReferencesPanel, SourceFileModal } from '@/components/canvas';

import { Button } from '@/components/ui/button';
import {
  Scale, RefreshCw, Sparkles, Loader2, ZapOff, List, UserRound, Zap as ZapIcon, Globe, Palette, Brain, FileText, Image as ImageIcon, Video, Key, HelpCircle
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
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

import { useUser } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase-db';
import {
  generateMindMapAction,
  generateMindMapFromImageAction,
  generateMindMapFromPdfAction,
  generateMindMapFromTextAction,
  generateYouTubeMindMapAction,
  generateMindMapFromWebsiteAction,
  mapToMindMapData,
} from '@/app/actions';
import { normalizeMindMapNodeIds } from '@/lib/node-identity';
import { mapMindMapRow, mapPublicMindMapRow } from '@/lib/map-mappers';
// shareMindMapAction removed - using client-side sharing
import { cn, depthFromServer } from '@/lib/utils';
import { loadComparisonHistory } from '@/lib/comparison-history';
import { toPlainObject } from '@/lib/serialize';
import { mindscapeMap } from '@/lib/mindscape-data';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';
import { useMindMapStack } from '@/hooks/use-mind-map-stack';
import { useCanvasMapSwitch } from '@/hooks/use-canvas-map-switch';
import { MapSwitchIndicator } from '@/components/mind-map/map-switch-indicator';
import { useAIConfig } from '@/contexts/ai-config-context';
import { useMindMapRouter } from '@/hooks/use-mind-map-router';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { createCanvasSaveGuard } from '@/lib/canvas-save-guard';
import { useMindMapPinnedMessages } from '@/hooks/use-mind-map-pinned-messages';
import { useCanvasSourceFiles } from '@/hooks/use-canvas-source-files';
import { useCanvasChatState } from '@/hooks/use-canvas-chat-state';
import { useCanvasDialogs } from '@/hooks/use-canvas-dialogs';
import { Profiler } from '@/components/debug/profiler';
import { useActivity } from '@/contexts/activity-context';
import { resolveDepthWithConfidence, analyzeTopicComplexity } from '@/lib/depth-analysis';
import { trackGenerationStart, trackGenerationComplete, trackGenerationFailed, type AIGenerationMeta } from '@/lib/tracker';
import { useMapTracking } from '@/hooks/use-tracking';
import {
  ghostGenerateMindMap,
  ghostGenerateFromText,
  ghostGenerateFromPdf,
  ghostGenerateFromImage,
  ghostGenerateFromYouTube,
  ghostGenerateFromWebsite,
} from '@/app/ghost-actions';
import { ghostGetLatestMap, ghostSaveMap } from '@/lib/ghost-storage';
import { analytics } from '@/lib/tracker';
import { GhostSignupBanner } from '@/components/ghost-signup-banner';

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
  const { awardXP } = useXP();

  const [mode, setMode] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveGuard] = useState(createCanvasSaveGuard);
  const markCanvasEdited = useCallback(() => {
    saveGuard.markEdited();
    setHasUnsavedChanges(true);
  }, [saveGuard]);
  // Universal Nested Maps Dialog state
  const [mapHierarchy, setMapHierarchy] = useState<{
    rootMap: { id: string; topic: string; icon?: string } | null;
    allSubMaps: NestedExpansionItem[];
  }>({ rootMap: null, allSubMaps: [] });
  const [hierarchyLoading, setHierarchyLoading] = useState(false);
  const [failedHierarchyMapId, setFailedHierarchyMapId] = useState<string>();
  const hierarchyRequest = useRef(0);
  const nestedDeleteLock = useRef(false);
  const [deletedNestedMapId, setDeletedNestedMapId] = useState<string>();


  const { setStatus: setGlobalStatus, setActiveTaskName } = useActivity();
  const handleUpdateRef = useRef<(data: Partial<MindMapData>) => void>(() => { });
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
    onRemoteUpdate: (data: MindMapData) => handleUpdateRef.current(data),
  }), []);

  const { aiPersona, updatePersona: handlePersonaChange, subscribeToMap, saveMap: handleSaveMap, setupAutoSave } = useMindMapPersistence(persistenceOptions);

  // Sync URL persona with persistence on mount
  useEffect(() => {
    if (params.persona && params.persona.toLowerCase() !== aiPersona.toLowerCase()) {
      handlePersonaChange(params.persona);
    }
  }, [params.persona, handlePersonaChange, aiPersona]);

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
  // sourceContextRefs is provided by useCanvasSourceFiles() above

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
      persist: async (map, id, silent) => {
        const mapToSave = {
          ...map,
          sourceFileContent: sourceContextRefs.current.content || undefined,
          sourceFileType: sourceContextRefs.current.type || undefined,
          originalPdfFileContent: sourceContextRefs.current.originalPdf || undefined,
        };
        const finalId = await handleSaveMap(mapToSave, id, silent, 0, undefined, true);
        return finalId;
      }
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
  const currentMapIdRef = useRef<string | null>(null);
  useEffect(() => {
    mindMapRef.current = mindMap;
    currentMapIdRef.current = mindMap?.id ?? null;
  }, [mindMap]);

  // Sync ref with actual function
  useEffect(() => {
    handleUpdateRef.current = handleUpdateCurrentMap;
  }, [handleUpdateCurrentMap]);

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
    isSourceFileModalOpen, sourceContextRefs,
    setSourceFileContent, setSourceFileType, setOriginalPdfFileContent,
    setSourceFile2Content, setSourceFile2Type, setOriginalPdf2FileContent,
    setIsSourceFileModalOpen, loadMapSources,
  } = useCanvasSourceFiles();

  // Chat state
  const {
    isChatOpen, chatInitialMessage, chatInitialView, chatMode, chatTopic, useFileAwareContext,
    handleToggleFileAware, handleOpenPinnedMessages,
    setIsChatOpen, setChatInitialMessage, setChatInitialView, setChatMode, setChatTopic, setUseFileAwareContext,
  } = useCanvasChatState();

  // Dialog state
  const {
    isRegenDialogOpen, tempPersona, tempDepth, dynamicItemRange,
    setTempPersona, setTempDepth, setDynamicItemRange, setIsRegenDialogOpen,
  } = useCanvasDialogs();

  const isLoading = (hookStatus === 'generating' && generationScope === 'foreground') || isInitialLoading;
  const activeGeneratingNodeId = generatingNodeId || localGeneratingNodeId;

  const setIsLoading = setIsInitialLoading;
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
    if (!activeMap?.id || hookStatus !== 'idle' || isReadOnlyPublicView) return;
    const unsubscribe = subscribeToMap(activeMap.id, activeMap, hookStatus === 'idle');
    return () => unsubscribe();
  }, [mindMap?.id, hookStatus, subscribeToMap, isReadOnlyPublicView]);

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

  // Refs to avoid effect dependencies
  const mindMapsRef = useRef(mindMaps);
  useEffect(() => { mindMapsRef.current = mindMaps; }, [mindMaps]);

  // Guard against double-counting a public map view: the fetch path bumps the
  // counter for publicMapId loads, and the community-maps effect below bumps it
  // again when the loaded map isPublic. Track the id already counted so each
  // open increments exactly once.
  const viewCountedMapIdRef = useRef<string | null>(null);

  const normalizeTopic = (t: string) => t.trim().toLowerCase().replace(/[-_]+/g, ' ');

  useEffect(() => {
    const fetchMindMapData = async () => {
      // Ghost mode: don't wait for user loading since there is no user
      if (!params.isGhost && isUserLoading) return;
      if (isGeneratingRef.current) return;

      const currentParamsKey = getParamKey();

      // If we already have this map in our state, just switch to it
      const cleanPublicParam = params.publicMapId?.replace(/^public_/, '');
      const cleanMapParam = params.mapId?.replace(/^public_/, '');
      const existingMapIndex = mindMaps.findIndex((m: any) => {
        if (cleanPublicParam && m.id === cleanPublicParam) return true;
        if (params.mapId && (m.id === params.mapId || m.id === cleanMapParam)) return true;
        if (params.topic && m.topic && normalizeTopic(m.topic) === normalizeTopic(params.topic)) return true;
        if (params.isSelfReference && normalizeTopic(m.topic) === 'mindscape core architecture') return true;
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

      setIsLoading(true);
      setError(null);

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

      isGeneratingRef.current = true;
      try {
        if (params.isSelfReference) {
          currentMode = 'self-reference';
          result.data = { ...mindscapeMap, id: 'mindscape' } as MindMapWithId;
        } else if (params.guestMapId === 'latest') {
          currentMode = 'saved';
          const entry = ghostGetLatestMap();
          result = entry
            ? { data: { ...entry.data, id: undefined }, error: null }
            : { data: null, error: 'There is no recent guest map in this browser.' };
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
            let ownedMapRow: { topic?: string; is_public?: boolean; mode?: string; is_sub_map?: boolean; parent_map_id?: string | null; content?: { parentMapId?: string } } | null = null;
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

            trackGenerationStart(trackingId, {
              sourceType: 'text',
              mode: 'single',
              depth: (params.depth || 'low') as AIGenerationMeta['depth'],
              persona: params.persona || aiPersona,
              userId: user?.id
            });
            result = await generateMindMapAction({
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
            });

            if (result.data && ownedMapRow && user) {
              const mapWithOwnership = {
                ...result.data,
                id: cleanRegenId,
                userId: user.id,
                isPublic: Boolean(ownedMapRow.is_public),
                parentMapId: ownedMapRow.parent_map_id ?? ownedMapRow.content?.parentMapId ?? undefined,
                isSubMap: Boolean(ownedMapRow.parent_map_id || ownedMapRow.is_sub_map || ownedMapRow.content?.parentMapId),
              } as MindMapData;
              result.data = mapWithOwnership;
              await handleSaveMap(mapWithOwnership, cleanRegenId);
            }
          } else if (effectiveMapId) {
            currentMode = 'saved';
            mapTracker.trackMapView(params.publicMapId ? 'shared' : 'direct');

            // Shared map
            if (params.sharedMapId || params.mapId?.startsWith('share_')) {
              const shareId = params.sharedMapId || params.mapId!;
              const { data: row } = await supabase.from('shared_mindmaps').select('*').eq('id', shareId).single();
              if (row) result.data = { ...row, ...(row.content || {}), id: row.id } as unknown as MindMapData;
            } else if (params.publicMapId || params.mapId?.startsWith('public_')) {
              const pubId = (params.publicMapId || params.mapId!).replace(/^public_/, '');
              const { data: row } = await supabase.from('public_mindmaps').select('*').eq('id', pubId).single();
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
                const { data: row } = await supabase.from('mindmaps').select('*').eq('id', params.mapId).eq('user_id', targetUid).single();
                if (row) {
                  const rawData = normalizeLoadedMindMapRow(row);
                  const { data: normalized } = normalizeMindMapNodeIds(rawData);
                  result.data = normalized;
                }
              }
            }
            // Fallback: try public_mindmaps (e.g. a bare mapId link to a published map).
            if (!result.data && params.mapId) {
              const cleanMapId = params.mapId.replace(/^public_/, '');
              const { data: row } = await supabase.from('public_mindmaps').select('*').eq('id', cleanMapId).single();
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
            // ── Ghost Mode: Topic-based generation ──────────────────
            if (params.isGhost) {
              currentMode = 'ghost';
              const startTime = Date.now();
              const ghostResult = await ghostGenerateMindMap({ topic: params.topic! });
              if (ghostResult.error || !ghostResult.data) {
                result = { data: null, error: ghostResult.error || 'Ghost generation failed.' };
              } else {
                result = { data: ghostResult.data, error: null };
                // Save to localStorage for persistence across page navigations
                ghostSaveMap(ghostResult.data, 'text');
                analytics.trackGhostMapGenerated('text', Date.now() - startTime, ghostResult.data.nodeCount || 0);
              }
            } else {
            currentMode = 'standard';
            trackGenerationStart(trackingId, {
              sourceType: 'text',
              mode: 'single',
              depth: (params.depth || 'low') as AIGenerationMeta['depth'],
              persona: params.persona || aiPersona,
              userId: user?.id
            });
            result = await generateMindMapAction({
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
          }
 else if (params.sessionId) {
            const sessionType = safeGetItem<string>(`session-type-${params.sessionId}`);
            sessionContent = safeGetItem<{file?: string; text?: string; originalFile?: string}>(`session-content-${params.sessionId}`);

            // Bug #14: surface expired/missing session immediately instead of hanging loader
            if (!sessionContent || !sessionType) {
              setError('Your session has expired. Please go back and try again.');
              setIsLoading(false);
              return;
            }

            if (sessionContent) {
              let fileContent, additionalText, originalPdf;
              try {
                fileContent = sessionContent.file;
                additionalText = sessionContent.text;
                originalPdf = sessionContent.originalFile;
              } catch {
                fileContent = '';
                additionalText = '';
              }

              if (sessionType) {
                setSourceFileType(sessionType);
                pendingSourceFileType = sessionType;
              }
              if (fileContent) {
                setSourceFileContent(fileContent);
                pendingSourceFileContent = fileContent;
              }
              if (originalPdf) {
                setOriginalPdfFileContent(originalPdf);
                pendingOriginalPdfContent = originalPdf;
              }

              if (sessionType === 'image') {
                currentMode = 'vision-image';
                if (params.isGhost) {
                  const startTime = Date.now();
                  const ghostResult = await ghostGenerateFromImage({ imageDataUri: fileContent!, topic: additionalText });
                  if (ghostResult.error || !ghostResult.data) {
                    result = { data: null, error: ghostResult.error || 'Ghost image generation failed.' };
                  } else {
                    result = { data: ghostResult.data, error: null };
                    ghostSaveMap(ghostResult.data, 'image');
                    analytics.trackGhostMapGenerated('image', Date.now() - startTime, ghostResult.data.nodeCount || 0);
                  }
                } else {
                trackGenerationStart(trackingId, {
                  sourceType: 'image',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generateMindMapFromImageAction({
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
                }
              } else if (sessionType === 'youtube') {
                currentMode = 'youtube';
                if (params.isGhost) {
                  const startTime = Date.now();
                  const ghostResult = await ghostGenerateFromYouTube({ url: fileContent!, topic: additionalText });
                  if (ghostResult.error || !ghostResult.data) {
                    result = { data: null, error: ghostResult.error || 'Ghost YouTube generation failed.' };
                  } else {
                    result = { data: ghostResult.data, error: null };
                    ghostSaveMap(ghostResult.data, 'youtube');
                    analytics.trackGhostMapGenerated('youtube', Date.now() - startTime, ghostResult.data.nodeCount || 0);
                  }
                } else {
                trackGenerationStart(trackingId, {
                  sourceType: 'youtube',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generateYouTubeMindMapAction({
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
                }
              } else if (sessionType === 'pdf') {
                currentMode = 'vision-pdf';
                if (params.isGhost) {
                  const startTime = Date.now();
                  const ghostResult = await ghostGenerateFromPdf({ text: fileContent!, topic: additionalText });
                  if (ghostResult.error || !ghostResult.data) {
                    result = { data: null, error: ghostResult.error || 'Ghost PDF generation failed.' };
                  } else {
                    result = { data: ghostResult.data, error: null };
                    ghostSaveMap(ghostResult.data, 'pdf');
                    analytics.trackGhostMapGenerated('pdf', Date.now() - startTime, ghostResult.data.nodeCount || 0);
                  }
                } else {
                trackGenerationStart(trackingId, {
                  sourceType: 'pdf',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generateMindMapFromPdfAction({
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
                }
              } else if (sessionType === 'text') {
                currentMode = 'vision-text';
                if (params.isGhost) {
                  const startTime = Date.now();
                  const ghostResult = await ghostGenerateFromText({ text: fileContent!, topic: additionalText });
                  if (ghostResult.error || !ghostResult.data) {
                    result = { data: null, error: ghostResult.error || 'Ghost text generation failed.' };
                  } else {
                    result = { data: ghostResult.data, error: null };
                    ghostSaveMap(ghostResult.data, 'text');
                    analytics.trackGhostMapGenerated('text', Date.now() - startTime, ghostResult.data.nodeCount || 0);
                  }
                } else {
                trackGenerationStart(trackingId, {
                  sourceType: 'text',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generateMindMapFromTextAction({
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
                }
              } else if (sessionType === 'website') {
                currentMode = 'website';
                if (params.isGhost) {
                  const startTime = Date.now();
                  const ghostResult = await ghostGenerateFromWebsite({ url: fileContent!, topic: additionalText });
                  if (ghostResult.error || !ghostResult.data) {
                    result = { data: null, error: ghostResult.error || 'Ghost website generation failed.' };
                  } else {
                    result = { data: ghostResult.data, error: null };
                    ghostSaveMap(ghostResult.data, 'website');
                    analytics.trackGhostMapGenerated('website', Date.now() - startTime, ghostResult.data.nodeCount || 0);
                  }
                } else {
                trackGenerationStart(trackingId, {
                  sourceType: 'website',
                  mode: 'single',
                  depth: (params.depth || 'low') as AIGenerationMeta['depth'],
                  persona: params.persona || aiPersona,
                  userId: user?.id
                });
                result = await generateMindMapFromWebsiteAction({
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
                }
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
                result = await generateMindMapFromTextAction({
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
        if (!params.guestMapId) trackCompletion(result.data.id || params.mapId || 'pending', result.data.nodeCount || 0, pendingSourceFileType || 'text', currentMode);


        if (result.data) {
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

            const loadedId = result.data!.id;
            const existingIndex = prevMaps.findIndex(m => loadedId
              ? m.id === loadedId
              : !m.isSubMap && !m.parentMapId && m.topic && normalizeTopic(m.topic) === normalizeTopic(result.data!.topic!));
            if (existingIndex !== -1 && (loadedId || (!params.compareHistoryId && currentMode !== 'compare'))) {
              setActiveMindMapIndexState(existingIndex);
              return params.isRegenerating ? prevMaps.map((map, index) => index === existingIndex ? result.data! : map) : prevMaps;
            }
            const newMaps = [...prevMaps, result.data!];
            setActiveMindMapIndexState(newMaps.length - 1);
            return newMaps;
          });

          setIsLoading(false);

          if (result.data.pdfContext || result.data.sourceFileContent) {
            setUseFileAwareContext(true);
          }

          if (result.data.sourceFileContent) setSourceFileContent(result.data.sourceFileContent);
          if (result.data.sourceFileType) setSourceFileType(result.data.sourceFileType);
          if (result.data.originalPdfFileContent) setOriginalPdfFileContent(result.data.originalPdfFileContent);
          if (result.data.sourceFile2Content) setSourceFile2Content(result.data.sourceFile2Content);
          if (result.data.sourceFile2Type) setSourceFile2Type(result.data.sourceFile2Type);
          if (result.data.originalPdf2FileContent) setOriginalPdf2FileContent(result.data.originalPdf2FileContent);

          // Phase 2: If map was loaded without embedded sources, fetch from map_sources table
          if (result.data.id && user && !result.data.sourceFileContent && !result.data.originalPdfFileContent) {
            loadMapSources(supabase, user.id, result.data.id, result.data);
          }

          const isNewlyGenerated = !['saved', 'self-reference', 'studio'].includes(currentMode);
          if (isNewlyGenerated && user && result.data) {

            // Inject source file content that we just parsed from session storage
            const dataToSave = {
              ...result.data,
              sourceFileContent: pendingSourceFileContent || result.data.sourceFileContent,
              sourceFileType: pendingSourceFileType || result.data.sourceFileType,
              originalPdfFileContent: pendingOriginalPdfContent || result.data.originalPdfFileContent,
              sourceFile2Content: (sessionContent as { file2?: string })?.file2,
              sourceFile2Type: (sessionContent as { file2Type?: string })?.file2Type,
              parentMapId: (params as Record<string, unknown>).parentMapId as string | undefined,
              isSubMap: !!(params as Record<string, unknown>).parentMapId,
            } as unknown as MindMapData;

            const existingMapWithId = currentMode === 'compare' ? undefined : mindMapsRef.current.find(m => !m.isSubMap && !m.parentMapId && !dataToSave.parentMapId && m.topic && normalizeTopic(m.topic) === normalizeTopic(result.data!.topic!) && m.id);
            handleSaveMap(dataToSave, existingMapWithId?.id).then((savedId: any) => {
              if (savedId) {
                if (result.data && currentMode !== 'compare') result.data.id = savedId;
                dataToSave.id = savedId;
              }
              if (savedId && !existingMapWithId?.id) {
                setMindMaps((prev: any[]) => prev.map(m =>
                  (currentMode === 'compare' || dataToSave.parentMapId ? m === result.data : !m.isSubMap && !m.parentMapId && m.topic && normalizeTopic(m.topic) === normalizeTopic(result.data!.topic || params.topic || ''))
                    ? { ...m, id: savedId } : m
                ));
                handleUpdateCurrentMap({ id: savedId });
                currentMapIdRef.current = savedId;
                navigateToMap(savedId!, result.data!.topic || params.topic || undefined);

                // Award points for creating a new map
                const topicName = result.data!.topic;
                if (currentMode === 'compare') {
                  awardXP('MAP_COMPARE', { topic: topicName }).catch((err) => console.error("[XP] Failed:", err));
                } else if (currentMode === 'multi-source') {
                  awardXP('MAP_MULTI_SOURCE', { topic: topicName }).catch((err) => console.error("[XP] Failed:", err));
                } else {
                  awardXP('MAP_CREATED', { topic: topicName, mode: currentMode }).catch((err) => console.error("[XP] Failed:", err));
                }
              }
            });
          }
          if (params.sessionId) {
            sessionStorage.removeItem(`session-type-${params.sessionId}`);
            sessionStorage.removeItem(`session-content-${params.sessionId}`);
          }
        } else {
          setIsLoading(false);
        }
      } catch (e: any) {
        setError(e.message || 'An unknown error occurred.');
        setIsLoading(false);
      } finally {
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
  }, [getParamKey, user, isUserLoading, handleSaveMap, toast, params, config, aiPersona, setMindMaps, setActiveMindMapIndexState, activeMindMapIndex, navigateToMap, handleUpdateCurrentMap, setActiveMindMapIndex]);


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


  const saveCanvasRevision = useCallback((map: MindMapData, id: string | undefined, silent: boolean) => {
    const confirmation = saveGuard.capture(() => setHasUnsavedChanges(false));
    return handleSaveMap(map, id, silent, 0, confirmation);
  }, [handleSaveMap, saveGuard]);

  const handleSaveMapFromHook = useCallback(async (silent = true) => {
    const map = mindMapRef.current;
    if (!map || params.isSelfReference || isReadOnlyPublicView) return;
    const activeId = map.id || currentMapIdRef.current || undefined;
    await saveCanvasRevision(map, activeId, silent);
  }, [saveCanvasRevision, params.isSelfReference, isReadOnlyPublicView]);

  // 4. Auto-Save Effect

  useEffect(() => {
    // Warn on tab close if unsaved
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !isReadOnlyPublicView) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    const cleanupAutoSave = setupAutoSave(
      mindMap,
      hasUnsavedChanges && !isReadOnlyPublicView,
      params.isSelfReference || isReadOnlyPublicView,
      handleSaveMapFromHook
    );

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      cleanupAutoSave();
    };
  }, [mindMap, hasUnsavedChanges, isReadOnlyPublicView, params.isSelfReference, handleSaveMapFromHook, setupAutoSave]);

  // Fetch complete map hierarchy (root + all sub-maps) — single query
  const fetchMapHierarchy = useCallback(async (currentMapData: MindMapData) => {
    if (!user || !currentMapData.id) return;
    const currentMapId = currentMapData.id;
    const request = ++hierarchyRequest.current;
    await Promise.resolve();
    if (request !== hierarchyRequest.current) return;
    setHierarchyLoading(true);
    setFailedHierarchyMapId(undefined);
    try {

      // Single query: fetch all user maps at once instead of N sequential round trips
      const { data: allMaps, error: listError } = await supabase
        .from('mindmaps')
        .select(HIERARCHY_COLUMNS)
        .eq('user_id', user.id)
        .limit(500);
      if (listError) throw listError;
      if (!allMaps) return;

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
              .eq('user_id', user.id)
              .eq('id', nextParentId)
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

      // A full initial page does not imply that all of this family was loaded.
      if (!unresolvedParent && allMaps.length === 500) {
        const scanned = new Set<string>();
        const pending = [rootMapId];
        while (pending.length > 0) {
          const parent = pending.shift()!;
          if (scanned.has(parent)) continue;
          scanned.add(parent);
          for (let offset = 0; ; offset += 100) {
            const { data: children, error } = await supabase.from('mindmaps')
              .select(HIERARCHY_COLUMNS)
              .eq('user_id', user.id).eq('parent_map_id', parent).order('id').range(offset, offset + 99);
            if (request !== hierarchyRequest.current) return;
            if (error) throw error;
            for (const child of children ?? []) {
              mapById.set(child.id, child);
              pending.push(child.id);
            }
            if (!children || children.length < 100) break;
          }
        }
      }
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
  }, [user]);

  // Update hierarchy when mindMap changes
  useEffect(() => {
    if (!mindMap?.id || isReadOnlyPublicView) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchMapHierarchy(mindMap);
      }
    });
    return () => { active = false; hierarchyRequest.current++; };
  }, [mindMap, isReadOnlyPublicView, fetchMapHierarchy]);

  const retryMapHierarchy = useCallback(() => {
    const current = mindMapRef.current;
    if (current?.id && !isReadOnlyPublicView) void fetchMapHierarchy(current);
  }, [fetchMapHierarchy, isReadOnlyPublicView]);


  // Set default chat mode to PDF-Aware if the mind map has PDF context
  useEffect(() => {
    if (mindMap?.pdfContext || mindMap?.sourceFileContent) {
      setUseFileAwareContext(true);
    }
  }, [mindMap?.id, mindMap?.pdfContext, mindMap?.sourceFileContent, setUseFileAwareContext]);

  // Bug #39: stable ref so awardXP changes never recreate the interval
  const awardXPRef = useRef(awardXP);
  useEffect(() => { awardXPRef.current = awardXP; }, [awardXP]);

  // Study time tracking — award XP every 10 min of active canvas time
  useEffect(() => {
    let seconds = 0;
    let visible = !document.hidden;
    const onVisibility = () => { visible = !document.hidden; };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => {
      if (visible) {
        seconds += 10;
        if (seconds % 600 === 0) {
          awardXPRef.current('STUDY_TIME_CANVAS').catch((err) => console.error("[XP] Failed:", err));
        }
      }
    }, 10000);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []); // empty — stable via awardXPRef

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
        handleUpdateCurrentMap(resolved);
        markCanvasEdited();
        // Save immediately - mindMapRef now has the correct data
        const activeId = currentMap?.id || currentMapIdRef.current || undefined;
        void saveCanvasRevision(mergedMap, activeId, true);
      } else {
        handleUpdateCurrentMap(resolved);
        markCanvasEdited();
      }
    }
  }, [handleUpdateCurrentMap, saveCanvasRevision, markCanvasEdited, isReadOnlyPublicView]);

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
        awardXP('MAP_CLONED', { topic: mindMapRef.current.topic }).catch((err) => console.error("[XP] Failed:", err));
        mapTracker.trackMapCloned(cleanId);
        toast({ title: 'Copy saved', description: 'A copy has been saved to your library.' });
        router.push(`/canvas?mapId=${forkRes.newMapId}`);
        return;
      }
      toast({ variant: 'destructive', title: 'Read-Only View', description: 'You cannot overwrite another user\'s map directly.' });
      return;
    }
    await handleSaveMapFromHook(false);
  }, [handleSaveMapFromHook, isReadOnlyPublicView, user, toast, awardXP, mapTracker, router]);

  const handleExplainInChat = useCallback((message: ChatLaunchMessage) => {
    if (mindMapRef.current?.pdfContext || mindMapRef.current?.sourceFileContent) {
      setUseFileAwareContext(true);
    }
    setChatInitialMessage(message);
    setChatMode('chat');
    setChatInitialView(undefined);
    setIsChatOpen(true);
  }, [setUseFileAwareContext, setChatInitialMessage, setChatMode, setChatInitialView, setIsChatOpen]);

  const handleStartQuizForTopic = useCallback((topic?: string) => {
    setChatTopic(topic);
    setChatMode('quiz');
    setIsChatOpen(true);
  }, [setChatTopic, setChatMode, setIsChatOpen]);

  const handleViewSource = useCallback(() => {
    if (!originalPdfFileContent && !sourceFileContent && mindMapRef.current?.id && user) {
      loadMapSources(supabase, user.id, mindMapRef.current.id, mindMapRef.current);
    }
    setIsSourceFileModalOpen(true);
  }, [originalPdfFileContent, sourceFileContent, user, loadMapSources, supabase, setIsSourceFileModalOpen]);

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
    newParams.set('persona', tempPersona);
    newParams.set('depth', tempDepth);
    newParams.set('_r', Date.now().toString());

    router.replace(`/canvas?${newParams.toString()}`);
  }, [router, tempPersona, tempDepth, setIsRegenDialogOpen]);





  const handleOpenNestedMap = useCallback(async (mapData: MindMapData | null | undefined, expansionId: string) => {
    const id = mapData?.id || expansionId;
    const source = mindMapRef.current;
    if (id && id === source?.id) return;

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
    const filtered = mindMaps.filter(map => map.id !== deletedNestedMapId);
    if (filtered.length !== mindMaps.length) {
      const index = filtered.findIndex(map => map.id === mindMap.id);
      if (index < 0) return;
      setMindMaps(filtered);
      setActiveMindMapIndexState(index);
    }
    setDeletedNestedMapId(undefined);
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
    const localChild = parent.id ? mindMapsRef.current.find(map => map.parentMapId === parent.id && map.topic === subTopic) : undefined;
    const existing = [...(parent.nestedExpansions ?? []), ...mapHierarchy.allSubMaps.filter(item => parent.id && item.parentMapId === parent.id)]
      .find(item => (item.status === 'completed' || !item.status) && item.topic === subTopic);
    if (localChild?.id || existing) {
      if (mode === 'foreground') await handleOpenNestedMap(localChild ?? existing?.fullData, localChild?.id ?? existing!.id);
      else toast({ title: 'Sub-map already exists', description: 'You can open it from Nested Maps.' });
      return;
    }
    try {
      const result = await expandNode(subTopic, nodeId || subTopic, { mode, branchDepth, explicitParentMapId });
      if (!result) return;
      refreshBalance();
      void awardXP('SUB_MAP_CREATED', { topic: subTopic }).catch(err => console.error('[XP] Failed:', err));

      // The child row carries the durable link. Don't autosave whichever map is now active.
      if (result.shouldOpen) {
        beginMapSwitch({ id: result.newId, topic: subTopic, kind: 'Sub-map' });
        navigateToMap(result.newId, subTopic, true);
      }
      else if (!parent.id && mindMapRef.current?.topic === parent.topic) navigateToMap(result.parentId, parent.topic);
      toast({ title: 'Sub-map saved', description: 'Find it under its parent in Nested Maps.' });
    } catch (error) {
      refreshBalance();
      toast({ variant: 'destructive', title: 'Could not create sub-map', description: error instanceof Error ? error.message : 'Please try again.' });
    }
  }, [user, isReadOnlyPublicView, params.isSelfReference, mapHierarchy.allSubMaps, expandNode, handleOpenNestedMap, navigateToMap, refreshBalance, awardXP, toast, beginMapSwitch]);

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

      if (mindMap.isPublic) {
        await navigator.clipboard.writeText(`${baseUrl}/canvas?publicMapId=${cleanId}`);
        toast({ title: "Link Copied!", description: "Anyone with this link can view this public mind map." });
        return;
      }

      const shareId = `share_${cleanId}`;
      const { error: shareErr } = await supabase.from('shared_mindmaps').upsert({
        id: shareId,
        original_map_id: cleanId,
        original_author_id: user?.id ?? null,
        content: toPlainObject(mindMap),
        is_shared: true,
        shared_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });

      if (shareErr) throw shareErr;

      await navigator.clipboard.writeText(`${baseUrl}/canvas?mapId=${shareId}`);
      toast({ title: "Link Copied!", description: "Anyone with this link can now view this mind map." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Sharing Failed", description: err.message || "Failed to generate share link." });
    } finally { setIsSharing(false); }
    // `supabase` intentionally omitted: it is the stable getSupabaseClient() result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mindMap, isSharing, user, toast]);

  if (isLoading) return <NeuralLoader sourceType={sourceFileType || undefined} />;

  if (error) {
    const isAuthError = error.toLowerCase().includes('api key') || error.toLowerCase().includes('unauthorized') || error.toLowerCase().includes('401') || error.toLowerCase().includes('authentication required') || error.toLowerCase().includes('sign in');
    const isRateLimit = error.toLowerCase().includes('rate limit') || error.toLowerCase().includes('429');
    const isNetworkTimeout = error.toLowerCase().includes('timeout') || error.toLowerCase().includes('fetch failed') || error.toLowerCase().includes('connection');

    let title = 'We could not load this mind map';
    let description = 'Something went wrong while building your mind map. Please try again.';
    const comparisonRetired = error === COMPARISON_RETIRED_MESSAGE;
    if (comparisonRetired) {
      title = 'Compare mode has been retired';
      description = 'Use Combine Sources on Home to create a map from one or more inputs. Saved comparisons still open from your Library.';
    } else if (isNetworkTimeout) {
      title = 'Connection timed out';
      description = 'The request took too long to finish. Click Try Again to retry.';
    } else if (isAuthError) {
      title = 'Sign in or API key needed';
      description = 'Sign in or check your AI provider key in Profile > AI Lab.';
    } else if (isRateLimit) {
      title = 'Too many requests right now';
      description = 'The AI provider is busy right now. Please wait a minute and try again.';
    }
    if (params.guestMapId && error === 'There is no recent guest map in this browser.') {
      title = 'No recent guest map';
      description = 'Guest maps stay in the browser that created them for up to 24 hours. Try a new map or open the MindScape tour.';
    }
    if (error.includes('StructuredOutputError')) {
      description = 'The AI response did not match the map format. Please try again.';
    }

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
          {!comparisonRetired &&           <Button onClick={() => window.location.reload()} size="lg" className="rounded-xl gap-2 font-semibold px-6">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try Again
          </Button>}
          {isAuthError && (
            <Button asChild size="lg" variant="secondary" className="rounded-xl gap-2 font-semibold px-6">
              <Link href={user ? "/profile?tab=lab" : "/login"}>
                <Key className="h-4 w-4" aria-hidden="true" /> {user ? "Check AI key" : "Sign in"}
              </Link>
            </Button>
          )}
          {(params.isGhost || params.guestMapId) && !user && (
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
    if (isLoading) {
      return (
        <div role="status" aria-live="polite" className="flex flex-col items-center justify-center min-h-[400px] gap-4 text-muted-foreground">
          <Loader2 className="h-10 w-10 animate-spin text-accent" aria-hidden="true" />
          <p className="text-lg font-semibold text-foreground">Loading your workspace...</p>
        </div>
      );
    }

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

  return (
    <>
      <MapSwitchIndicator notice={mapSwitchNotice} />
      <h1 className="sr-only">{mindMap.topic} Mind Map</h1>
      <div className="flex flex-col items-center px-4 sm:px-8 pb-8">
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
            onOpenNestedMap={handleOpenNestedMap}
            onStartQuiz={handleStartQuizForTopic}
            generatingNode={activeGeneratingNodeId}
            selectedLanguage={params.lang}
            onAIPersonaChange={handlePersonaChange}
            aiPersona={aiPersona}
            onRegenerate={handleRegenerateClick}
            isRegenerating={isLoading}
            canRegenerate={mode !== 'self-reference' && mindMap?.mode !== 'compare' && !isReadOnlyPublicView && !params.guestMapId}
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
          <div className="mx-auto w-full max-w-4xl px-4 py-8 mb-16">
            <Accordion type="single" collapsible className="w-full rounded-xl border border-white/10 bg-background">
              <AccordionItem value="canvas-faq" className="border-none">
                <AccordionTrigger className="gap-3 rounded-xl px-5 py-4 hover:bg-white/5 hover:no-underline sm:px-6">
                  <span className="flex items-center gap-2.5 text-base font-semibold">
                    <HelpCircle className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    Canvas FAQ
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <FAQSection title="Help using Canvas" items={CANVAS_FAQS} showSearch={false} className="!py-4" />
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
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
            <div className="space-y-3">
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
            </div>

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
        onClick={() => setIsChatOpen(true)}
        className="fixed bottom-6 right-6 rounded-full clay-btn-primary p-4 text-white shadow-lg transition-transform hover:scale-105 z-50"
        aria-label="Open AI Chat Assistant"
      >
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </button>

      {/* View Source File Button */}
      {(sourceFileContent || sourceFile2Content) && (sourceFileType || sourceFile2Type) && (
        <button
          onClick={() => setIsSourceFileModalOpen(true)}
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

      <SourceFileModal
        isOpen={isSourceFileModalOpen}
        onClose={() => setIsSourceFileModalOpen(false)}
        sourceFileContent={sourceFileContent}
        sourceFileType={sourceFileType}
        originalPdfFileContent={originalPdfFileContent}
        sourceFile2Content={sourceFile2Content}
        sourceFile2Type={sourceFile2Type}
        originalPdf2FileContent={originalPdf2FileContent}
        mindMap={mindMap}
      />



      <ErrorBoundary sectionName="Chat Panel">
        <ChatPanel
          isOpen={isChatOpen}
          onClose={() => {
            setIsChatOpen(false);
            setChatInitialMessage(undefined);
            setChatInitialView(undefined);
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
          sourceFileContent={sourceFileContent}
          sourceFileType={sourceFileType as "text" | "image" | "pdf"}
          onMindMapGenerated={async (data) => {
            handleReplaceCurrentMap(data);
            markCanvasEdited();
            return await saveCanvasRevision(data, data.id, true);
          }}
          onOpenPinnedMessages={handleOpenPinnedMessages}
          onAddMindMapPin={(question, response) => {
            addPinnedMessage(question, response, params.mapId || params.sessionId || undefined);
          }}
          onRemoveMindMapPin={(messageId) => {
            const pinToRemove = pinnedMessages.find(p => 
              p.question?.messageId === messageId || p.soloMessage?.messageId === messageId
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

      {/* Ghost mode: show signup banner after map generation */}
      {params.isGhost && <GhostSignupBanner trigger="auto" delay={5000} />}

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
