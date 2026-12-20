'use client';

import { resolveNestedMaps } from '@/lib/nested-maps-group';
import React, { useState, useEffect, useRef, useMemo, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';

import {
  ZapOff,
} from 'lucide-react';
import {
  enhanceImagePromptAction,
  explainNodeAction,
  explainWithExampleAction,
  summarizeTopicAction,
  generateRelatedQuestionsAction,
  shareMindMapAction,
} from '@/app/actions';

import {
  MindMapData,
  NestedExpansionItem,
  GeneratedImage,
  SubCategoryInfo,
  ExplainableNode,
  ExplanationMode,
  NodeEnrichment,
  ConfidenceLevel,
} from '@/types/mind-map';
import { categorizeMindMapAction, publishMindMapAction } from '@/app/actions/community';
import { MindMapStatus } from '@/hooks/use-mind-map-stack';
import { useRenderTiming } from '@/hooks/use-render-timing';
import { useAIConfig } from '@/contexts/ai-config-context';
import { resolveActiveProviderApiKey, resolveActiveProviderTextModel } from '@/lib/ai-provider-helpers';
import { MindMapToolbar } from './mind-map/mind-map-toolbar';
import { TopicHeader } from './mind-map/topic-header';
import { cn } from '@/lib/utils';
import { MindMapAccordion } from './mind-map/mind-map-accordion';
import { CompareView } from './mind-map/compare-view';
import { MindMapTreeView } from './mind-map/mind-map-tree-view';
import type { NodeRegeneration } from './mind-map/node-regeneration';
import type { OpenNodeEdit } from './mind-map/node-edit-controls';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { useLocalStorage } from '@/hooks/use-local-storage';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import type { ImageSettings } from './mind-map/image-generation-dialog';
import { buildTopicArtworkPrompt, generateStudioImage } from '@/lib/image-studio-client';
import { deleteGalleryJob, setGalleryJob, useGalleryJobs } from '@/lib/image-studio-jobs';
import type { ChatLaunchMessage } from '@/types/chat';
import { buildNodeQAChatMessage, type PracticeScope } from '@/lib/practice-scope';
import { toPlainObject } from '@/lib/serialize';
import { findMatchingCategory } from '@/lib/depth-analysis';

const ExplanationDialog = dynamic(
  () => import('./mind-map/explanation-dialog').then((m) => m.ExplanationDialog),
  { ssr: false }
);
const SummaryDialog = dynamic(
  () => import('./summary-dialog').then((m) => m.SummaryDialog),
  { ssr: false }
);
const NestedMapsDialog = dynamic(
  () => import('./nested-maps-dialog').then((m) => m.NestedMapsDialog),
  { ssr: false }
);
const PracticeQuestionsDialog = dynamic(
  () => import('./practice-questions-dialog').then((m) => m.PracticeQuestionsDialog),
  { ssr: false }
);
const ImageGenerationDialog = dynamic(
  () => import('./mind-map/image-generation-dialog').then((m) => m.ImageGenerationDialog),
  { ssr: false }
);
const AiContentDialog = dynamic(
  () => import('./ai-content-dialog').then((m) => m.AiContentDialog),
  { ssr: false }
);
const ExampleDialog = dynamic(
  () => import('./example-dialog').then((m) => m.ExampleDialog),
  { ssr: false }
);
const ImageGalleryDialog = dynamic(
  () => import('./image-gallery-dialog').then((m) => m.ImageGalleryDialog),
  { ssr: false }
);
import {
  getAccordionCategoryId,
  getAccordionSubTopicId,
  getAllAccordionExpansionIds,
  getAllTreeCollapsibleIds,
  getInitialOpenSubTopics,
  getInitialTreeCollapsed,
  isAccordionAllExpanded,
  isTreeAllExpanded,
} from '@/lib/mind-map-expansion';

// Supabase logic
import { useAccountMapPreferences } from '@/hooks/use-account-map-preferences';
import { useAuth } from '@/lib/auth-context';
import { useRouter } from 'next/navigation';
import { trackImageGenerated } from '@/lib/tracker';
import { setCachedSummary } from '@/lib/summary-cache';
import { autoCacheSummary } from '@/lib/summary-voice-pack-manager';




/**
 * Props for the main data component.
 */
interface MindMapProps {
  data: MindMapData;
  isExpanded?: boolean;
  isSaved: boolean;
  onSaveMap: () => void;
  onExplainInChat: (message: string) => void;
  onGenerateNewMap: (topic: string, nodeId?: string, contextPath?: string, mode?: 'foreground' | 'background', branchDepth?: 'low' | 'medium' | 'deep', explicitParentMapId?: string) => void | Promise<void>;
  onViewSource?: () => void;
  hasSourceFile?: boolean;
  hasFileContext?: boolean;
  onOpenNestedMap?: (mapData: any, expansionId: string) => void;
  onStartQuiz: (topic?: string) => void;
  onFirstMapExplore?: (view: 'explore' | 'branch') => void;
  generatingNode: string | null;
  selectedLanguage: string;
  onAIPersonaChange: (persona: string) => void;
  aiPersona: string;
  onRegenerate: () => void;
  isRegenerating: boolean;
  canRegenerate: boolean;
  nestedExpansions?: NestedExpansionItem[];
  mindMapStack?: MindMapData[];
  activeStackIndex?: number;
  onStackSelect?: (index: number) => void;
  onUpdate?: (updatedData: Partial<MindMapData> | ((prev: MindMapData) => Partial<MindMapData>)) => void;
  status: MindMapStatus;
  hasUnsavedChanges?: boolean;
  onEditNode?: OpenNodeEdit;
  nodeRegeneration?: NodeRegeneration;
  onDeleteNestedMap?: (id: string) => void | Promise<void>;
  onPracticeQuestionClick?: (question: ChatLaunchMessage) => void;
  rootMap?: { id: string; topic: string; icon?: string } | null;
  allSubMaps?: NestedExpansionItem[];
  hierarchyLoading?: boolean;
  onRetryHierarchy?: () => void;
  onShare?: () => Promise<{ url: string; description: string } | void>;
  isSharing?: boolean;
  useFileAware?: boolean;
  onToggleFileAware?: () => void;
  onOpenPinnedMessages?: () => void;
  pinnedMessagesCount?: number;
  onQuizDeepenRef?: React.MutableRefObject<((w: { tag: string; score: number }[], t: string) => void) | null>;
  zoomToNodeRef?: React.MutableRefObject<((nodeName: string) => void) | null>;
  resonanceNodes?: string[];
  isStreamingPreview?: boolean;
  isOpeningSavedMap?: boolean;
  isReadOnlyPublicView?: boolean;
  onMapPublished?: () => void;
  onMapUnpublished?: () => void;
  onMapCloned?: (originalMapId?: string) => void;
}

/**
 * Props for the ExplanationDialog component.
 */


/**
 * The main component for displaying and interacting with a mind map.
 */
export const MindMap = React.memo(({
  data,
  isSaved,
  onSaveMap,
  onExplainInChat,
  onGenerateNewMap,
  onOpenNestedMap,
  onStartQuiz,
  onFirstMapExplore,
  generatingNode,
  selectedLanguage,
  aiPersona,
  onRegenerate,
  isRegenerating,
  canRegenerate,
  nestedExpansions: propNestedExpansions,
  mindMapStack = [],
  activeStackIndex = 0,
  onStackSelect,
  onUpdate,
  status,
  hasUnsavedChanges = false,
  onDeleteNestedMap,
  onEditNode,
  nodeRegeneration,
  onPracticeQuestionClick,
  rootMap,
  allSubMaps,
  hierarchyLoading,
  onRetryHierarchy,
  onShare,
  isSharing: propIsSharing,
  useFileAware = false,
  onToggleFileAware,
  onViewSource,
  hasSourceFile = Boolean(data.sourceFileContent || data.originalPdfFileContent || data.sourceFile2Content || data.originalPdf2FileContent),
  hasFileContext = Boolean(data.sourceFileContent || data.sourceFile2Content || data.pdfContext),
  onOpenPinnedMessages,
  pinnedMessagesCount = 0,
  onQuizDeepenRef,
  zoomToNodeRef,
  resonanceNodes = [],
  isStreamingPreview = false,
  isOpeningSavedMap,
  isReadOnlyPublicView = false,
  onMapPublished,
  onMapUnpublished,
  onMapCloned,
}: MindMapProps) => {
  const [focusedNodeName, setFocusedNodeName] = useState<string | null>(null);

  const mindMapRef = React.useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { toast } = useToast();
  const { user, supabase } = useAuth();
  const { config, refreshBalance } = useAIConfig();

  // Wire zoomToNode to the ref
  useEffect(() => {
    if (zoomToNodeRef) {
      zoomToNodeRef.current = (nodeName: string) => {
        setFocusedNodeName(nodeName);
        // Reset after a delay so it can be re-triggered for the same node
        setTimeout(() => setFocusedNodeName(null), 100);
      };
    }
  }, [zoomToNodeRef]);
  const { defaultMapView } = useAccountMapPreferences(supabase, user?.id, data.mode !== 'compare');
  const [viewOverride, setViewOverride] = useState<{ account?: string; value: 'accordion' | 'map' | 'roadmap' }>();
  const viewMode = isStreamingPreview || data.mode === 'compare' ? 'accordion' : viewOverride && viewOverride.account === user?.id
    ? viewOverride.value : defaultMapView === 'branch' ? 'map' : 'accordion';
  const setViewMode = (value: 'accordion' | 'map' | 'roadmap') => setViewOverride({ account: user?.id, value });
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setMountNode(document.body);
  }, []);

  const providerOptions = useMemo(() => ({
    provider: config.provider,
    apiKey: resolveActiveProviderApiKey({
      provider: config.provider,
      apiKey: config.apiKey,
      pollinationsApiKey: config.pollinationsApiKey,
      openrouterApiKey: config.openrouterApiKey,
      nvidiaApiKey: config.nvidiaApiKey,
      freellmapiApiKey: config.freellmapiApiKey,
    }),
    model: resolveActiveProviderTextModel(config),
    userId: user?.id,
  }), [config, user?.id]);







  // Enrichment state — keyed by node name, generated once per node
  const [enrichments, setEnrichments] = useState<Record<string, NodeEnrichment>>(data.enrichments || {});
  const [enrichmentState, setEnrichmentState] = useState<Record<string, 'loading' | 'error' | undefined>>({});
  const enrichmentInFlightRef = useRef<Set<string>>(new Set());

  // Confidence ratings — keyed by node name
  const [confidenceRatings, setConfidenceRatings] = useState<Record<string, ConfidenceLevel>>(data.confidenceRatings || {});

  // Micro quiz answers — keyed by node name
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>(data.quizAnswers || {});

  // State for images and expansions is initialized from data prop
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>(data.savedImages || []);
  const draftGalleryId = useId();
  const ownerScope = user?.id ?? 'guest';
  const draftGalleryScope = JSON.stringify([ownerScope, 'draft', draftGalleryId]);
  const galleryScope = data.id ? JSON.stringify([ownerScope, 'map', data.id]) : draftGalleryScope;
  const draftGalleryJobs = useGalleryJobs(draftGalleryScope);
  const galleryJobs = useGalleryJobs(galleryScope);
  const galleryImages = useMemo(() => {
    const byId = new Map(generatedImages.map(image => [image.id, image]));
    draftGalleryJobs.forEach(image => byId.set(image.id, image));
    galleryJobs.forEach(image => byId.set(image.id, image));
    return [...byId.values()];
  }, [draftGalleryJobs, galleryJobs, generatedImages]);
  const completedImages = useMemo(() => galleryImages.filter(image => image.status === 'completed'), [galleryImages]);
  const generatingImageCount = galleryImages.filter(image => image.status === 'generating').length;
  const [nestedExpansions, setNestedExpansions] = useState<NestedExpansionItem[]>(propNestedExpansions || data.nestedExpansions || []);
  const currentExpansions = propNestedExpansions ?? data.nestedExpansions ?? nestedExpansions;
  const nestedMapGroup = useMemo(() => resolveNestedMaps({ current: data, stack: mindMapStack, local: currentExpansions, root: rootMap, saved: allSubMaps }), [data, mindMapStack, currentExpansions, rootMap, allSubMaps]);
  const [explanations, setExplanations] = useState<Record<string, string[]>>(data.explanations || {});
  // Card actions must only match children of the map currently being viewed.
  const directExpansions = nestedMapGroup.entries.filter(item => data.id ? item.parentMapId === data.id : item.depth === 1);
  // localMindMap state is removed. We use 'data' prop directly.

  const [isExplanationDialogOpen, setIsExplanationDialogOpen] = useState(false);
  const [hasSelectedExplanationLevel, setHasSelectedExplanationLevel] = useState(false);
  const explanationOpener = useRef<HTMLElement | null>(null);
  const [explanationDialogContent, setExplanationDialogContent] = useState<
    string[]
  >([]);
  const [isExplanationLoading, setIsExplanationLoading] = useState(false);
  const [explanationError, setExplanationError] = useState(false);
  const [activeSubCategory, setActiveSubCategory] =
    useState<SubCategoryInfo | null>(null);
  const [practiceQuizzes, setPracticeQuizzes] = useState<Record<string, NodeEnrichment['microQuiz']>>({});

  const [explanationMode, setExplanationMode] =
    useLocalStorage<ExplanationMode>('explanationMode', 'Intermediate');

  const explanationNodeKey = activeSubCategory?.id ?? (activeSubCategory ? JSON.stringify([activeSubCategory.name, activeSubCategory.description]) : '');
  const getExplanation = useCallback((node: SubCategoryInfo, mode: ExplanationMode) =>
    explanations[(node.id || node.name) + '-' + mode] ?? explanations[node.name + '-' + mode], [explanations]);
  const availableModes = activeSubCategory
    ? (['Beginner', 'Intermediate', 'Expert'] as const).filter(mode => getExplanation(activeSubCategory, mode)?.length)
    : [];

  const [openSubTopics, setOpenSubTopics] = useState<string[]>(() => getInitialOpenSubTopics(data));


  const [openCategories, setOpenCategories] = useState<string[]>([]);
  const [collapsedPreviewIds, setCollapsedPreviewIds] = useState<string[]>([]);
  const previewIds = useMemo(() => isStreamingPreview && data.mode !== 'compare'
    ? getAllAccordionExpansionIds(data.subTopics)
    : null, [data, isStreamingPreview]);
  const previewOpenIds = (ids: string[]) => ids.filter(id => !collapsedPreviewIds.includes(id));
  const updatePreviewOpenIds = (ids: string[]) => (value: string[] | ((previous: string[]) => string[])) => {
    setCollapsedPreviewIds(previous => {
      const open = ids.filter(id => !previous.includes(id));
      const next = typeof value === 'function' ? value(open) : value;
      return [...previous.filter(id => !ids.includes(id)), ...ids.filter(id => !next.includes(id))];
    });
  };
  const [treeCollapsedNodes, setTreeCollapsedNodes] = useState<Set<string>>(() => getInitialTreeCollapsed(data));
  const [compareAllExpanded, setCompareAllExpanded] = useState(false);
  const compareExpandActionsRef = useRef<{ expandAll: () => void; collapseAll: () => void } | null>(null);

  const mapStructureKey = useMemo(() => {
    const firstNodeKey =
      data.mode !== 'compare'
        ? data.subTopics?.[0]?.id || data.subTopics?.[0]?.name || ''
        : data.compareData?.dimensions?.[0]?.name || '';
    return `${data.id || ''}|${data.createdAt || ''}|${data.mode}|${firstNodeKey}`;
  }, [data]);

  const prevMapStructureKeyRef = useRef(mapStructureKey);
  useEffect(() => {
    if (prevMapStructureKeyRef.current !== mapStructureKey) {
      prevMapStructureKeyRef.current = mapStructureKey;
      setOpenSubTopics(getInitialOpenSubTopics(data));
      setOpenCategories([]);
      setTreeCollapsedNodes(getInitialTreeCollapsed(data));
      setCompareAllExpanded(false);
    }
  }, [mapStructureKey, data]);

  const isAllExpanded = useMemo(() => {
    if (data.mode === 'compare') {
      return compareAllExpanded;
    }
    if (viewMode === 'map') {
      return isTreeAllExpanded(data, treeCollapsedNodes);
    }
    return isAccordionAllExpanded(
      data.subTopics ?? [],
      openSubTopics,
      openCategories
    );
  }, [data, viewMode, compareAllExpanded, treeCollapsedNodes, openSubTopics, openCategories]);

  const [isAiContentDialogOpen, setIsAiContentDialogOpen] = useState(false);



  const [isExampleDialogOpen, setIsExampleDialogOpen] = useState(false);
  const [exampleContent, setExampleContent] = useState('');
  const [isExampleLoading, setIsExampleLoading] = useState(false);
  const [activeExplainableNode, setActiveExplainableNode] = useState<any>(null);

  const [isSummaryDialogOpen, setIsSummaryDialogOpen] = useState(false);
  const [summaryContent, setSummaryContent] = useState(data.summary || '');
  const [isSummarizing, setIsSummarizing] = useState(false);

  useRenderTiming('MindMap');

  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  // Nested expansion state - load from saved data if available
  const [isNestedMapsDialogOpen, setIsNestedMapsDialogOpen] = useState(false);
  const [expandingNodeId] = useState<string | null>(null);

  // Advanced Image Generation (Visual Insight Lab)
  const [isImageLabOpen, setIsImageLabOpen] = useState(false);
  const [labNode, setLabNode] = useState<SubCategoryInfo | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);



  // Practice Mode State

  const [isPracticeDialogOpen, setIsPracticeDialogOpen] = useState(false);
  const [practiceQuestions, setPracticeQuestions] = useState<string[]>([]);
  const [isPracticeLoading, setIsPracticeLoading] = useState(false);
  const [practiceScope, setPracticeScope] = useState<PracticeScope | null>(null);
  const practiceRequest = useRef(0);
  const closePractice = useCallback(() => {
    practiceRequest.current += 1;
    setIsPracticeDialogOpen(false);
  }, []);
  useEffect(() => {
    closePractice();
    return () => { practiceRequest.current += 1; };
  }, [data.id, data.topic, closePractice]);

  // #10 — Quiz-adaptive deepening state
  const [deepeningTags, setDeepeningTags] = useState<string[]>([]);



  // Sync images and expansions
  const lastSyncedImagesRef = useRef<string>('');
  const lastSyncedExpansionsRef = useRef<string>('');
  const lastSyncedExplanationsRef = useRef<string>('');

  const { savedImages, nestedExpansions: dataNestedExpansions, explanations: dataExplanations } = data;
  useEffect(() => {
    if (savedImages) {
      const imagesStr = JSON.stringify(savedImages);
      if (imagesStr !== lastSyncedImagesRef.current) {
        lastSyncedImagesRef.current = imagesStr;
        setGeneratedImages(savedImages);
      }
    }
    
    const currentExpansions = propNestedExpansions || dataNestedExpansions || [];
    const expansionsStr = JSON.stringify(currentExpansions);
    if (expansionsStr !== lastSyncedExpansionsRef.current) {
      lastSyncedExpansionsRef.current = expansionsStr;
      setNestedExpansions(currentExpansions);
    }

    if (dataExplanations) {
      const explanationsStr = JSON.stringify(dataExplanations);
      if (explanationsStr !== lastSyncedExplanationsRef.current) {
        lastSyncedExplanationsRef.current = explanationsStr;
        setExplanations(dataExplanations);
      }
    }
  }, [savedImages, dataNestedExpansions, dataExplanations, propNestedExpansions]);

  // AUTO-SUMMARIZE when canvas content is fully loaded/generated
  const hasAutoSummarizedRef = useRef(false);
  const latestDataForSummaryRef = useRef(data);
  useEffect(() => {
    latestDataForSummaryRef.current = data;
  }, [data]);

  // Reset the auto-summarize lock when the map changes topic
  const lastTopicRef = useRef(data.topic);
  useEffect(() => {
    if (data.topic !== lastTopicRef.current) {
      lastTopicRef.current = data.topic;
      hasAutoSummarizedRef.current = false;
      setSummaryContent(data.summary || '');
    } else if (data.summary) {
      setSummaryContent(data.summary);
    }
  }, [data.id, data.topic, data.summary]);

  const subTopicsLength = data.mode === 'single' ? (data.subTopics?.length || 0) : 0;
  useEffect(() => {
    const isReady = Boolean(user) && status === 'idle' && data.mode === 'single' && subTopicsLength > 0;
    const isNewMap = !data.summary && !summaryContent && !isSummarizing;

    if (isReady && isNewMap && !hasAutoSummarizedRef.current) {
      hasAutoSummarizedRef.current = true;
      console.log('✨ Auto-summarizing new topic canvas...');
      const triggerAutoSummary = async () => {
        setIsSummarizing(true);
        try {
          const { summary, error } = await summarizeTopicAction({
            mindMapData: toPlainObject(latestDataForSummaryRef.current)
          }, providerOptions);

          if (summary && !error) {
            setSummaryContent(summary);
            if (onUpdate) onUpdate({ summary });
            void setCachedSummary(data.id || data.topic, summary);
            void autoCacheSummary(summary.replace(/\*\*|\*|_|#/g, ''));
          }
        } catch (err) {
          console.error('Silent auto-summarization failed:', err);
        } finally {
          setIsSummarizing(false);
        }
      };

      triggerAutoSummary();
    }
  }, [user, status, data.id, data.topic, data.mode, data.summary, subTopicsLength, summaryContent, isSummarizing, providerOptions, onUpdate]);

  const handleStartDebate = useCallback((topicA: string, topicB: string) => {
    const debatePrompt = `Let's have an "Intelligence Clash". Act as both ${topicA} and ${topicB}. Start a deep, analytical debate about your core philosophies, fundamental trade-offs, and real-world advantages. Challenge each other to prove which one offers a more optimal solution or superior experience in your respective domains.`;
    onExplainInChat(debatePrompt);
    toast({
      title: "Clash Arena Initiated",
      description: "Opening the debate floor in the chat panel...",
    });
  }, [onExplainInChat, toast]);

  const handleGenerateHybrid = useCallback(() => {
    if (data.mode !== 'compare') return;
    const parts = data.topic.split(/\s+(?:vs\.?|versus)\s+/i);
    if (parts.length < 2) return;

    const hybridTopic = `A hybrid fusion of ${parts[0]} and ${parts[1]}`;
    onGenerateNewMap(hybridTopic, 'hybrid-root', 'hybrid-context');
    toast({
      title: "Synthetic Hybrid Generation",
      description: "Designing a new species of technology...",
    });
  }, [data, onGenerateNewMap, toast]);

  const handleDimensionDrillDown = useCallback((dimensionName: string) => {
    const detailTopic = `${dimensionName} in depth: ${data.topic.replace(/\s+(?:vs\.?|versus)\s+/i, ' and ')}`;
    // Open a new map for this dimension
    onGenerateNewMap(detailTopic, `drill-${dimensionName}`, `dimension-context`, 'background');
    toast({
      title: "Drilling Into Dimension",
      description: `Generating a deep-dive map for "${dimensionName}" in the background.`,
    });
  }, [data.topic, onGenerateNewMap, toast]);

  const handleShowTimeline = useCallback(() => {
    const parts = data.topic.split(/\s+(?:vs\.?|versus)\s+/i);
    const names = parts.length >= 2 ? `${parts[0]} vs ${parts[1]}` : data.topic;
    const timelineTopic = `Historical Timeline and Evolution of ${names}`;
    onGenerateNewMap(timelineTopic, 'timeline-root', 'history-context');
    toast({
      title: "Evolution Timeline Triggered",
      description: "Tracing the path through time...",
    });
  }, [data.topic, onGenerateNewMap, toast]);


  const handleReloadSummary = useCallback(async () => {
    if (isSummarizing) return;
    setIsSummarizing(true);

    try {
      const { summary, error } = await summarizeTopicAction({
        mindMapData: toPlainObject(data)
      }, providerOptions);

      if (error || !summary?.trim()) throw new Error(error || 'No summary was returned');
      setSummaryContent(summary);
      onUpdate?.({ summary });
      void setCachedSummary(data.id || data.topic, summary);
      void autoCacheSummary(summary.replace(/\*\*|\*|_|#/g, ''));
      toast({ title: 'Summary updated' });
    } catch (err) {
      console.error('Summary reload error:', err);
      toast({
        variant: "destructive",
        title: "Summary Update Failed",
        description: "Could not refresh the summary. Please try again.",
      });
    } finally {
      setIsSummarizing(false);
    }
  }, [isSummarizing, data, providerOptions, onUpdate, toast]);

  useEffect(() => {
    if (propNestedExpansions) {
      const nestedStr = JSON.stringify(propNestedExpansions);
      if (nestedStr !== lastSyncedExpansionsRef.current) {
        lastSyncedExpansionsRef.current = nestedStr;
        setNestedExpansions(propNestedExpansions);
      }
    }
  }, [propNestedExpansions]);

  // Notify parent of updates — computed once at initial mount to avoid false-positive onUpdate
  const [initialNotifiedString] = useState(() =>
    JSON.stringify(toPlainObject({
      nestedExpansions: propNestedExpansions || data.nestedExpansions || [],
      savedImages: data.savedImages || [],
      explanations: data.explanations || {},
      enrichments: data.enrichments || {},
      confidenceRatings: data.confidenceRatings || {},
      quizAnswers: data.quizAnswers || {},
    }))
  );

  const lastNotifiedRef = useRef<string>(initialNotifiedString);
  const dataToNotify = useMemo(() => {
    if (!onUpdate) return null;
    return toPlainObject({
      nestedExpansions,
      savedImages: completedImages,
      explanations,
      enrichments,
      confidenceRatings,
      quizAnswers,
    });
  }, [nestedExpansions, completedImages, explanations, enrichments, confidenceRatings, quizAnswers, onUpdate]);

  useEffect(() => {
    if (!onUpdate || !dataToNotify) return;
    const stringified = JSON.stringify(dataToNotify);
    if (stringified === lastNotifiedRef.current) return;
    lastNotifiedRef.current = stringified;
    onUpdate(dataToNotify);
  }, [dataToNotify, onUpdate]);



  // Internal auto-saves removed. 
  // All persistence is now handled by the parent component via onUpdate and its debounced auto-save.


  const handleDownloadImage = useCallback((url: string, name: string) => {
    try {
      const link = document.createElement('a');
      link.href = url;
      const mimeType = url.substring(url.indexOf(':') + 1, url.indexOf(';'));
      const extension = mimeType.split('/')[1] || 'png';
      link.download = `${name.replace(/ /g, '_')}_${Date.now()}.${extension}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Failed to download image:', error);
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: 'Could not download the image. Please try saving it directly.',
      });
    }
  }, [toast]);


  const fetchExplanationRef = useRef<() => Promise<void>>(async () => {});
  const explanationRequest = useRef(0);
  const invalidateExplanationRequest = useCallback(() => { explanationRequest.current++; }, []);
  const fetchExplanation = async () => {
    if (!activeSubCategory) return;
    const request = ++explanationRequest.current;

    const cacheKey = (activeSubCategory.id || activeSubCategory.name) + '-' + explanationMode;
    const cached = getExplanation(activeSubCategory, explanationMode);
    setExplanationError(false);
    if (cached?.length) {
      setExplanationDialogContent(cached);
      setIsExplanationLoading(false);
      return;
    }

    setExplanationDialogContent([]);
    setIsExplanationLoading(true);

    try {
      const { explanation, error } = await explainNodeAction({
        subCategoryName: activeSubCategory!.name,
        mainTopic: data.topic,
        explanationMode: explanationMode,
        targetLanguage: selectedLanguage,
        usePdfContext: useFileAware,
        pdfContext: (data as any).pdfContext ? JSON.stringify((data as any).pdfContext) : undefined,
        subCategoryDescription: activeSubCategory!.description || ''
      }, providerOptions);

      if (request !== explanationRequest.current) return;
      if (error || !explanation?.explanationPoints?.length) {
        setExplanationError(true);
      } else {
        setExplanationDialogContent(explanation.explanationPoints);

        // 2. Save to State (triggers auto-save)
        setExplanations(prev => ({
          ...prev,
          [cacheKey]: explanation.explanationPoints
        }));

        // Refresh balance after AI operation
        refreshBalance();
      }
    } catch {
      if (request === explanationRequest.current) setExplanationError(true);
    } finally {
      if (request === explanationRequest.current) {
        setIsExplanationLoading(false);
      }
    }
  };
  fetchExplanationRef.current = fetchExplanation;

  useEffect(() => {
    if (activeSubCategory && isExplanationDialogOpen && hasSelectedExplanationLevel) {
      void fetchExplanationRef.current();
    }
    return invalidateExplanationRequest;
  }, [activeSubCategory, explanationMode, isExplanationDialogOpen, hasSelectedExplanationLevel, invalidateExplanationRequest]);

  const closeExplanation = () => {
    explanationRequest.current++;
    setIsExplanationDialogOpen(false);
  };

  const fetchExampleRef = useRef<() => Promise<void>>(async () => {});
  const fetchExample = async () => {
    if (!activeExplainableNode) return;
    setIsExampleLoading(true);
    const { example, error } = await explainWithExampleAction({
      mainTopic: data.topic,
      topicName: activeExplainableNode.name,
      explanationMode,
      usePdfContext: useFileAware,
      pdfContext: useFileAware && (data as any).pdfContext ? JSON.stringify((data as any).pdfContext) : undefined,
    }, providerOptions);
    setIsExampleLoading(false);

    // Refresh balance after AI operation
    refreshBalance();

    if (error) {
      toast({
        variant: 'destructive',
        title: 'Failed to get example',
        description: error,
      });
      setIsExampleDialogOpen(false);
    } else if (example) {
      setExampleContent(example.example);
    }
  };
  fetchExampleRef.current = fetchExample;

  useEffect(() => {
    if (activeExplainableNode && isExampleDialogOpen) {
      fetchExampleRef.current();
    }
  }, [activeExplainableNode, explanationMode, isExampleDialogOpen]);


  const handleGeneratePracticeQuestions = useCallback(async (scope: PracticeScope) => {
    if (!user && data.id !== 'mindscape') {
      const redirect = typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/canvas';
      toast({
        title: 'Sign in to use Node Q&A',
        description: 'Sign in free to generate practice questions for any concept.',
        action: (
          <ToastAction altText="Sign in" onClick={() => router.push(`/login?redirect=${encodeURIComponent(redirect)}`)}>
            Sign in
          </ToastAction>
        ),
      });
      return;
    }
    const request = ++practiceRequest.current;
    setPracticeScope(scope);
    setIsPracticeDialogOpen(true);
    setPracticeQuestions([]);
    setIsPracticeLoading(true);
    try {
      const { data: result, error } = await generateRelatedQuestionsAction({ topic: scope.topic, practiceScope: scope }, providerOptions);
      refreshBalance();
      if (request !== practiceRequest.current) return;
      if (error) toast({ title: "Failed to generate questions", description: error, variant: "destructive" });
      else setPracticeQuestions(result?.questions ?? []);
    } catch {
      if (request === practiceRequest.current) toast({ title: "Could not load node Q&A", variant: "destructive" });
    } finally {
      if (request === practiceRequest.current) setIsPracticeLoading(false);
    }
  }, [user, data.id, providerOptions, refreshBalance, toast, router]);

  // Keep a stable ref to the latest data.subTopics for quiz deepening
  const subTopicsRef = useRef(data.mode === 'single' ? (data as any).subTopics : []);
  useEffect(() => {
    if (data.mode === 'single') {
      subTopicsRef.current = (data as any).subTopics || [];
    }
  }, [data]);

  // #10 — Quiz-adaptive deepening: generate + merge nodes for weak sections
  const handleQuizDeepen = React.useCallback(async (
    weakSections: { tag: string; score: number }[],
    quizTopic: string
  ) => {
    if (data.mode !== 'single' || !onUpdate) return;
    const { generateQuizDepthNodesAction } = await import('@/app/actions');

    // Always process all weak sections - deduplication happens during merge
    const sectionsToProcess = weakSections;

    if (sectionsToProcess.length === 0) {
      return;
    }

    // Start shimmer on matched branches
    setDeepeningTags(sectionsToProcess.map(s => s.tag));

    // Pre-compute the anchor: if quizTopic matches a specific node in the map,
    // lock all new nodes into that node's parent category instead of fuzzy-matching concept tags.
    const findNodeAnchor = (topic: string, subTopics: any[]): { subTopicIndex: number; categoryIndex: number } | null => {
      const norm = (s: string) => s.toLowerCase().trim();
      const t = norm(topic);
      for (let si = 0; si < subTopics.length; si++) {
        // Match at SubTopic level
        if (norm(subTopics[si].name) === t) return { subTopicIndex: si, categoryIndex: 0 };
        for (let ci = 0; ci < subTopics[si].categories.length; ci++) {
          const cat = subTopics[si].categories[ci];
          // Match at Category level
          if (norm(cat.name) === t) return { subTopicIndex: si, categoryIndex: ci };
          // Match at SubCategory level → inject into its parent category
          if (cat.subCategories?.some((sc: any) => norm(sc.name) === t))
            return { subTopicIndex: si, categoryIndex: ci };
        }
      }
      return null;
    };

    const nodeAnchor = findNodeAnchor(quizTopic, subTopicsRef.current);

    for (const section of sectionsToProcess) {
      // Always read the LATEST subTopics from the ref, not the stale closure
      const currentSubTopics = subTopicsRef.current;

      // If quizTopic maps to a specific node, use that anchor.
      // Otherwise fall back to concept-tag fuzzy matching.
      const match = nodeAnchor ?? findMatchingCategory(section.tag, currentSubTopics);
      if (!match) {
        console.warn(`Quiz deepen: No matching category found for "${section.tag}", skipping.`);
        continue;
      }
      const targetCat = currentSubTopics[match.subTopicIndex]?.categories[match.categoryIndex];
      const existingNodes = targetCat?.subCategories.map((sc: any) => sc.name) ?? [];

      const { data: newNodes, error } = await generateQuizDepthNodesAction({
        mainTopic: quizTopic,
        sectionName: nodeAnchor ? (targetCat?.name ?? section.tag) : section.tag,
        existingNodes,
        quizScore: section.score,
        persona: aiPersona,
      }, providerOptions);

      if (error || !newNodes || newNodes.length === 0) {
        console.warn(`Quiz deepen failed for "${section.tag}":`, error);
        continue;
      }

      // Capture match indices for the closure below
      const { subTopicIndex, categoryIndex } = match;
      const nodeCount = newNodes.length;
      const targetCatName = targetCat?.name ?? section.tag;
      const sectionScore = section.score;

      // Functional update: always merges onto the LATEST state, not the stale closure
      onUpdate((prevData: any) => {
        const prevSubTopics: any[] = prevData?.subTopics ?? subTopicsRef.current;
        const updatedSubTopics = prevSubTopics.map((st: any, si: number) => ({
          ...st,
          categories: st.categories.map((cat: any, ci: number) => {
            if (si !== subTopicIndex || ci !== categoryIndex) return cat;
            const existingNames = new Set(cat.subCategories.map((sc: any) => sc.name));
            const dedupedNew = newNodes.filter((n: any) => !existingNames.has(n.name));
            return { ...cat, subCategories: [...cat.subCategories, ...dedupedNew] };
          })
        }));
        return { subTopics: updatedSubTopics };
      });

      // Also update the ref immediately so the next loop iteration sees the new nodes
      subTopicsRef.current = subTopicsRef.current.map((st: any, si: number) => ({
        ...st,
        categories: st.categories.map((cat: any, ci: number) => {
          if (si !== subTopicIndex || ci !== categoryIndex) return cat;
          const existingNames = new Set(cat.subCategories.map((sc: any) => sc.name));
          const dedupedNew = newNodes.filter((n: any) => !existingNames.has(n.name));
          return { ...cat, subCategories: [...cat.subCategories, ...dedupedNew] };
        })
      }));

      // Auto-open the matched SubTopic + Category so user sees the new nodes
      const matchedSubTopic = subTopicsRef.current[subTopicIndex];
      const matchedCategory = matchedSubTopic?.categories?.[categoryIndex];
      const subTopicId = getAccordionSubTopicId(matchedSubTopic, subTopicIndex);
      const catId = getAccordionCategoryId(matchedCategory, subTopicIndex, categoryIndex);
      setOpenSubTopics(prev => prev.includes(subTopicId) ? prev : [...prev, subTopicId]);
      setOpenCategories(prev => prev.includes(catId) ? prev : [...prev, catId]);

      toast({
        title: '🎯 Quiz Insights Added',
        description: `${nodeCount} new nodes added to "${targetCatName}" (score: ${sectionScore}%)`,
        duration: 5000,
      });
    }

    setDeepeningTags([]);
  }, [data.mode, aiPersona, providerOptions, onUpdate, toast]);

  // Wire handleQuizDeepen to the ref so canvas/chat-panel can call it
  useEffect(() => {
    if (onQuizDeepenRef) {
      onQuizDeepenRef.current = handleQuizDeepen;
    }
  }, [handleQuizDeepen, onQuizDeepenRef]);

  const requestEnrichment = useCallback((node: SubCategoryInfo) => {
    const key = node.id ?? JSON.stringify([node.name, node.description]);
    if (enrichments[key] || enrichmentInFlightRef.current.has(key)) return;
    enrichmentInFlightRef.current.add(key);
    setEnrichmentState(prev => ({ ...prev, [key]: 'loading' }));
    void import('@/app/actions/enrich-node').then(({ enrichNodeAction }) =>
      enrichNodeAction({ nodeName: node.name, nodeDescription: node.description, mainTopic: data.topic }, providerOptions)
    ).then(({ data: result }) => {
      if (result) setEnrichments(prev => ({ ...prev, [key]: result }));
      setEnrichmentState(prev => ({ ...prev, [key]: result ? undefined : 'error' }));
    }).catch(() => setEnrichmentState(prev => ({ ...prev, [key]: 'error' })))
      .finally(() => enrichmentInFlightRef.current.delete(key));
  }, [enrichments, data.topic, providerOptions]);

  const handleSubCategoryClick = useCallback((subCategory: SubCategoryInfo, selectedMode?: ExplanationMode, trigger?: HTMLElement | null) => {
    explanationOpener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const mode = selectedMode ?? explanationMode;
    const cached = getExplanation(subCategory, mode);
    const shouldLoadImmediately = Boolean(selectedMode || cached?.length);
    explanationRequest.current++;
    setActiveSubCategory({ ...subCategory });
    setExplanationMode(mode);
    setHasSelectedExplanationLevel(shouldLoadImmediately);
    setExplanationDialogContent(cached ?? []);
    setExplanationError(false);
    setIsExplanationLoading(shouldLoadImmediately && !cached?.length);
    setIsExplanationDialogOpen(true);
    if (shouldLoadImmediately) requestEnrichment(subCategory);
  }, [explanationMode, getExplanation, requestEnrichment, setExplanationMode]);

  const handleExplainWithExample = useCallback((node: ExplainableNode) => {
    setExampleContent('');
    setActiveExplainableNode(node);
    setIsExampleDialogOpen(true);
  }, []);

  const handleGenerateImageClick = useCallback((subCategory: SubCategoryInfo) => {
    // Instead of immediately generating, open the "Visual Insight Lab"
    setLabNode(subCategory);
    setIsImageLabOpen(true);
  }, []);

  const handleEnhancePrompt = useCallback(async (prompt: string, style?: string, composition?: string, mood?: string, colorPalette?: string, lighting?: string) => {
    setIsEnhancing(true);
    try {
      const { enhancedPrompt, error } = await enhanceImagePromptAction({
        prompt,
        style,
        composition,
        mood,
        colorPalette,
        lighting
      }, providerOptions);

      // Refresh balance after AI completion
      refreshBalance();

      if (error) throw new Error(error);
      return enhancedPrompt?.enhancedPrompt || prompt;
    } catch (err) {
      console.error('Enhance prompt failed:', err);
      toast({
        variant: 'destructive',
        title: 'Enhancement Failed',
        description: 'Could not improve that prompt right now. Please try again.',
      });
      return prompt;
    } finally {
      setIsEnhancing(false);
    }
  }, [providerOptions, refreshBalance, toast]);

  const handleGenerateImageWithSettings = (settings: ImageSettings) => {
    if (!labNode) throw new Error('Select a map concept before generating an image.');
    const node = labNode;
    const generationId = crypto.randomUUID();
    const imageSettings = {
      initialPrompt: settings.initialPrompt,
      enhancedPrompt: settings.enhancedPrompt,
      model: settings.model,
      aspectRatio: settings.aspectRatio,
      style: settings.style,
      composition: settings.composition,
      mood: settings.mood,
    };
    const job: GeneratedImage = {
      id: generationId, url: '', name: node.name, description: node.description,
      status: 'generating', settings: imageSettings,
    };
    setGalleryJob(galleryScope, job);

    void (async () => {
      try {
        const image = await generateStudioImage({
          prompt: settings.enhancedPrompt, model: settings.model, style: settings.style,
          width: settings.width, height: settings.height,
        });
        setGalleryJob(galleryScope, {
          ...job, url: image.imageUrl, status: 'completed',
          settings: { ...imageSettings, model: image.model },
        });
        toast({ title: 'Image ready in Image Gallery', description: node.name });
        if (supabase && user) {
          void trackImageGenerated(supabase, user.id)
            .catch(error => console.warn('Could not track image usage:', error));
        }
      } catch (error) {
        setGalleryJob(galleryScope, { ...job, status: 'failed' });
        toast({
          title: 'Image generation failed',
          description: error instanceof Error ? error.message : 'Try again from Image Gallery.',
          variant: 'destructive',
        });
      }
    })();
  };

  const handleDeleteImage = useCallback((id: string) => {
    deleteGalleryJob(galleryScope, id);
    if (draftGalleryScope !== galleryScope) deleteGalleryJob(draftGalleryScope, id);
    setGeneratedImages(prev => prev.filter(img => img.id !== id));
    toast({ description: 'Image removed from gallery.' });
  }, [draftGalleryScope, galleryScope, toast]);

  const handleDuplicate = useCallback(async () => {
    if (!data || isDuplicating) return;
    setIsDuplicating(true);

    try {
      if (!user) {
        const redirect = typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '/canvas';
        toast({
          title: 'Sign in to make a copy',
          description: 'Sign in free to save your own copy of this mind map.',
          action: (
            <ToastAction altText="Sign in" onClick={() => router.push(`/login?redirect=${encodeURIComponent(redirect)}`)}>
              Sign in
            </ToastAction>
          ),
        });
        return;
      }

      if (data.isPublic && data.id) {
        const { forkCommunityMapAction } = await import('@/app/actions/community');
        const cleanId = data.id.replace(/^(public_|share_)/, '');
        const forkRes = await forkCommunityMapAction(cleanId);

        if (!forkRes.success || !forkRes.newMapId) {
          throw new Error(forkRes.error || "Could not make a copy of this map.");
        }

        onMapCloned?.(cleanId);

        toast({
          title: "Copy saved",
          description: "A copy has been saved to your library.",
        });

        router.push(`/canvas?mapId=${forkRes.newMapId}`);
        return;
      }

      if (!supabase) {
        throw new Error("You must be logged in to duplicate a mind map.");
      }

      const singleData = data as any;
      // Build a properly snake_case row matching the mindmaps table schema
      const { data: newMap, error: insertError } = await supabase.from('mindmaps').insert({
        topic: data.topic,
        summary: data.summary || '',
        user_id: user.id,
        mode: data.mode || 'single',
        depth: data.depth || 'medium',
        ai_persona: data.aiPersona || 'Teacher',
        node_count: data.nodeCount || 0,
        is_public: false,
        is_sub_map: false,
        parent_map_id: null,
        forked_from: null,
        content: {
          subTopics: singleData.subTopics || [],
          compareData: singleData.compareData || null,
          explanations: {},
          shortTitle: data.shortTitle || null,
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).select('id').single();

      if (insertError) throw insertError;

      toast({
        title: "Mind Map Duplicated",
        description: "A copy has been saved to your library.",
      });

      router.push(`/canvas?mapId=${newMap.id}`);

    } catch (error) {
      console.error('Duplicate error:', error);
      toast({
        variant: "destructive",
        title: "Duplicate Failed",
        description: "Could not make a copy of this mind map. Please try again.",
      });
    } finally {
      setIsDuplicating(false);
    }
  }, [data, isDuplicating, user, supabase, toast, router, onMapCloned]);

  const [manualShareUrl, setManualShareUrl] = useState<string | null>(null);
  const copyShareUrl = useCallback(async (url: string, description: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
      toast({ title: 'Link copied', description });
    } catch {
      setManualShareUrl(url);
    }
  }, [toast]);

  const copyLinkToClipboard = useCallback(async (id: string, isPublicOrShared: boolean) => {
    let url = window.location.href;
    if (id) {
      const baseUrl = `${window.location.origin}${window.location.pathname}`;
      const params = new URLSearchParams();
      const cleanId = id.replace(/^(public_|share_)/, '');
      if (isPublicOrShared) {
        if (data.isPublic) {
          params.set('publicMapId', cleanId);
        } else {
          params.set('mapId', `share_${cleanId}`);
        }
      } else {
        params.set('mapId', cleanId);
      }


      // Transfer relevant status flags but drop 'topic'
      if (selectedLanguage && selectedLanguage !== 'en') {
        params.set('lang', selectedLanguage);
      }
      url = `${baseUrl}?${params.toString()}`;
    }

    await copyShareUrl(url, isPublicOrShared
      ? 'Anyone with this link can view the map.'
      : 'This private link only works for you.');
  }, [selectedLanguage, data.isPublic, copyShareUrl]);

  const handleShareLink = useCallback(async () => {
    if (onShare) {
      const link = await onShare();
      if (link) await copyShareUrl(link.url, link.description);
      return;
    }

    const sParams = new URLSearchParams(window.location.search);
    const effectiveId = data.id || sParams.get('mapId') || sParams.get('publicMapId');

    if (!effectiveId) {
      toast({ title: "Save Required", description: "Please save the map before sharing.", variant: "destructive" });
      return;
    }

    const cleanId = effectiveId.replace(/^(public_|share_)/, '');

    if (data.isPublic || data.isShared) {
      await copyLinkToClipboard(cleanId, true);
      return;
    }

    if (!user || !supabase) {
      // Fallback for non-logged in users (shouldn't happen for saved maps usually)
      await copyLinkToClipboard(cleanId, false);
      return;
    }

    setIsSharing(true);
    try {
      // 1. Create shared entry (Unlisted)
      const shareId = `share_${cleanId}`;
      const shareRes = await shareMindMapAction({
        id: shareId,
        originalMapId: cleanId,
        content: toPlainObject(data) as unknown as Record<string, unknown>,
      });

      if (!shareRes.success) throw new Error(shareRes.error || 'Failed to generate share link.');

      // 2. Update local state
      if (onUpdate) onUpdate({ isShared: true });

      await copyLinkToClipboard(cleanId, true);

    } catch (e: any) {
      console.error("Share failed:", e);
      toast({ title: "Sharing Failed", description: e.message, variant: "destructive" });
    } finally {
      setIsSharing(false);
    }
  }, [data, user, supabase, onUpdate, toast, copyLinkToClipboard, onShare, copyShareUrl]);

  const expandAll = useCallback(() => {
    if (data.mode === 'compare') {
      compareExpandActionsRef.current?.expandAll();
      return;
    }
    if (viewMode === 'map') {
      setTreeCollapsedNodes(new Set());
      return;
    }
    const { subTopicIds, categoryIds } = getAllAccordionExpansionIds(
      data.subTopics ?? []
    );
    setOpenSubTopics(subTopicIds);
    setOpenCategories(categoryIds);
  }, [data, viewMode]);

  const collapseAll = useCallback(() => {
    if (data.mode === 'compare') {
      compareExpandActionsRef.current?.collapseAll();
      return;
    }
    if (viewMode === 'map') {
      setTreeCollapsedNodes(new Set(getAllTreeCollapsibleIds(data)));
      return;
    }
    setOpenSubTopics([]);
    setOpenCategories([]);
  }, [data, viewMode]);

  const handleViewInCommunity = useCallback(() => {
    router.push('/community');
  }, [router]);

  const ownerId = data.originalAuthorId || data.userId || data.uid;
  const canManagePublication = !isReadOnlyPublicView && Boolean(user && (!ownerId || ownerId === user.id));

  const handlePublish = useCallback(async () => {
    if (isPublishing) return;

    // 1. Check if it's already public -> navigate to community
    if (data.isPublic) {
      router.push('/community');
      return;
    }

    if (!user) {
      toast({ variant: 'destructive', title: 'Sign In Required', description: 'Please sign in to publish your mind map.' });
      return;
    }

    // 2. Verify map is saved BEFORE spending AI categorization credits
    if (!data.id) {
      toast({ title: 'Save Required', description: 'Please save your mind map before publishing.', variant: 'destructive' });
      return;
    }

    if (isReadOnlyPublicView) {
      toast({ variant: 'destructive', title: 'Read-Only View', description: 'Make a copy of this map before publishing your own version.' });
      return;
    }

    setIsPublishing(true);
    const { id: toastId, update } = toast({
      title: 'Publishing to Community...',
      description: 'AI is categorizing your mind map for the community.',
      duration: Infinity,
    });

    try {
      // 3. AI Categorization
      const { categories, error: catError } = await categorizeMindMapAction({
        topic: data.topic,
        summary: data.summary,
      }, providerOptions);

      // Refresh balance after AI operation
      refreshBalance();

      if (catError) throw new Error(catError);

      update({ id: toastId, title: 'Uploading Data...', description: 'Saving your mind map to the community repository.' });

      // 4. Prepare sanitized Community Data (strip private source file contents)
      const targetUid = data.userId || data.uid || user.id;
      const authorName = data.authorName ||
                         (targetUid !== user.id ? 'Explorer' : (user.displayName || 'Anonymous'));
      const authorAvatar = data.authorAvatar || (targetUid === user.id ? (user.photoURL || '') : '');

      const {
        sourceFileContent: _sfc,
        originalPdfFileContent: _opfc,
        sourceFile2Content: _sf2c,
        originalPdf2FileContent: _opf2c,
        ...restData
      } = data as any;

      const sanitizedContent = {
        ...toPlainObject(restData),
        thumbnailUrl: data.thumbnailUrl || null,
        shortTitle: data.shortTitle || data.topic || null,
        depth: data.depth || 'medium',
        mode: data.mode || 'single',
        authorAvatar,
      };

      const cleanId = data.id.replace(/^(public_|share_)/, '');
      const publicData: any = {
        topic: data.topic,
        summary: data.summary,
        content: sanitizedContent,
        isPublic: true,
        publicCategories: categories,
        originalAuthorId: targetUid,
        authorName,
        authorAvatar,
        thumbnailUrl: data.thumbnailUrl || null,
        shortTitle: data.shortTitle || data.topic || null,
        depth: data.depth || 'medium',
        mode: data.mode || 'single',
      };

      // 5. Save via Server Action
      const { success, error: publishError } = await publishMindMapAction(cleanId, publicData, user.id);

      if (!success) {
        throw new Error(publishError || 'Failed to publish mind map.');
      }

      // 6. Update Local Status & tracking
      if (onUpdate) {
        onUpdate({ isPublic: true, publicCategories: categories });
      }
      onMapPublished?.();

      update({
        id: toastId,
        title: 'Mind Map Published!',
        description: 'Your mind map is now live on the Community Dashboard.',
        duration: 5000,
        action: (
          <Button size="sm" onClick={() => router.push('/community')}>
            Browse Community
          </Button>
        )
      });

    } catch (err) {
      console.error('Publish error:', err);
      update({
        id: toastId,
        title: 'Publishing Failed',
        description: 'Could not publish your mind map right now. Please try again.',
        variant: 'destructive',
        duration: 5000,
      });
    } finally {
      setIsPublishing(false);
    }
  }, [user, isPublishing, isReadOnlyPublicView, data, providerOptions, refreshBalance, onUpdate, router, toast, onMapPublished]);

  const handleUnpublish = useCallback(async () => {
    if (!user || isPublishing || !data.id || !canManagePublication) return;

    setIsPublishing(true);
    const { id: toastId, update } = toast({
      title: 'Unpublishing from Community...',
      description: 'Removing your mind map from the community.',
      duration: Infinity,
    });

    try {
      const { removeFromCommunityAction } = await import('@/app/actions/community');
      const cleanId = data.id.replace(/^(public_|share_)/, '');
      const { success, error: unpubError } = await removeFromCommunityAction(cleanId, user.id);

      if (!success) {
        throw new Error(unpubError || 'Failed to unpublish mind map.');
      }

      if (onUpdate) {
        onUpdate({ isPublic: false });
      }
      onMapUnpublished?.();

      update({
        id: toastId,
        title: 'Unpublished Successfully',
        description: 'Your mind map has been removed from the community.',
        duration: 5000,
      });
    } catch (err) {
      console.error('Unpublish error:', err);
      update({
        id: toastId,
        title: 'Unpublish Failed',
        description: 'Could not remove your mind map from the community. Please try again.',
        variant: 'destructive',
        duration: 5000,
      });
    } finally {
      setIsPublishing(false);
    }
  }, [user, isPublishing, data.id, canManagePublication, onUpdate, onMapUnpublished, toast]);

  const handleOpenSummary = useCallback(async () => {
    setIsSummaryDialogOpen(true);
    if (summaryContent || isSummarizing) return;

    setIsSummarizing(true);
    try {
      const { summary, error } = await summarizeTopicAction({
        mindMapData: toPlainObject(data)
      }, providerOptions);

      // Refresh balance after AI operation
      refreshBalance();

      if (error || !summary) {
        throw new Error(error || 'Failed to generate summary');
      }

      setSummaryContent(summary);
      void setCachedSummary(data.id || data.topic, summary);
      void autoCacheSummary(summary.replace(/\*\*|\*|_|#/g, ''));
    } catch (err) {
      console.error('Summary error:', err);
      toast({
        variant: "destructive",
        title: "Summary Failed",
        description: "Could not create a summary right now. Please try again."
      });
      setIsSummaryDialogOpen(false);
    } finally {
      setIsSummarizing(false);
    }
  }, [summaryContent, isSummarizing, data, providerOptions, refreshBalance, toast]);

  // ── Stabilized inline callbacks for memo'd children ──
  const handleOpenAiContent = useCallback(() => setIsAiContentDialogOpen(true), []);
  const handleOpenNestedMaps = useCallback(() => setIsNestedMapsDialogOpen(true), []);
  const handleOpenGallery = useCallback(() => setIsGalleryOpen(true), []);
  const handleStartGlobalQuiz = useCallback(() => onStartQuiz(data.topic), [onStartQuiz, data.topic]);

  const handleCompareSubCategoryClick = useCallback((node: any, mode?: ExplanationMode, trigger?: HTMLElement | null) => {
    handleSubCategoryClick({ name: node.title, description: node.description || '' }, mode, trigger);
  }, [handleSubCategoryClick]);

  const handleRadialNodeClick = useCallback((node: any, mode: ExplanationMode, trigger?: HTMLElement | null) => {
    if (node.type === 'subcategory') handleSubCategoryClick(node, mode, trigger);
  }, [handleSubCategoryClick]);

  const handleRadialGenerateNewMap = useCallback((topic: string, id?: string) => {
    onGenerateNewMap(topic, id || '', `${data.topic} > ${topic}`, 'background');
  }, [onGenerateNewMap, data.topic]);

  const handleRadialExplainWithExample = useCallback((topic: string) => {
    handleExplainWithExample({ name: topic, type: 'subTopic' });
  }, [handleExplainWithExample]);

  const handleRadialGenerateImage = useCallback((topic: string, description = '') => {
    handleGenerateImageClick({ name: topic, description });
  }, [handleGenerateImageClick]);

  return (
    <div className="min-h-screen pb-20 relative" ref={mindMapRef}>
      {viewMode !== 'map' && (
        <div
          aria-hidden="true"
          data-testid="canvas-top-scrim"
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-32 bg-gradient-to-b from-background/95 via-background/80 via-65% to-transparent"
        />
      )}
      {!isStreamingPreview && <MindMapToolbar
        isAllExpanded={isAllExpanded}
        onToggleExpandAll={isAllExpanded ? collapseAll : expandAll}
        isCopied={isCopied}
        onCopyPath={handleShareLink}
        isSharing={propIsSharing || isSharing}
        isSaved={isSaved}
        hasUnsavedChanges={hasUnsavedChanges}
        onSave={onSaveMap}
        onOpenAiContent={handleOpenAiContent}
        onOpenNestedMaps={handleOpenNestedMaps}
        onOpenGallery={handleOpenGallery}
        onDuplicate={handleDuplicate}
        isDuplicating={isDuplicating}
        onRegenerate={onRegenerate}
        onStartGlobalQuiz={handleStartGlobalQuiz}
        canRegenerate={canRegenerate}
        nestedExpansionsCount={nestedMapGroup.entries.length}
        imagesCount={completedImages.length}
        generatingImageCount={generatingImageCount}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onPublish={handlePublish}
        onUnpublish={canManagePublication ? handleUnpublish : undefined}
        onViewInCommunity={handleViewInCommunity}
        isPublishing={isPublishing}
        isPublic={!!data.isPublic}
        isReadOnlyPublicView={isReadOnlyPublicView}
        isCompare={data.mode === 'compare'}
        onOpenSummary={handleOpenSummary}
        isSummarizing={isSummarizing}
        status={status}
        isRegenerating={isRegenerating}
        useFileAware={useFileAware}
        onToggleFileAware={onToggleFileAware}
        hasSourceFile={hasSourceFile}
        hasFileContext={hasFileContext}
        onViewSource={onViewSource}
        onOpenPinnedMessages={onOpenPinnedMessages}
        pinnedMessagesCount={pinnedMessagesCount}
      />}

      <div className={cn(
        "w-full mx-auto px-0 space-y-8 pt-6 sm:px-4 sm:space-y-12 sm:pt-12",
        "max-w-6xl"
      )}>
        {data.mode === 'compare' ? (
          <CompareView
            key={data.id || data.topic}
            data={data}
            onGenerateNewMap={onGenerateNewMap}
            onExplainInChat={onExplainInChat}
            onSubCategoryClick={handleCompareSubCategoryClick}
            onOpenMap={onOpenNestedMap}
            onGenerateImage={handleGenerateImageClick}
            generatingNode={generatingNode}
            nestedExpansions={nestedExpansions}
            isGlobalBusy={status !== 'idle'}
            onStartDebate={handleStartDebate}
            onGenerateHybrid={handleGenerateHybrid}
            onStartContrastQuiz={handleStartGlobalQuiz}
            onDrillDown={handleDimensionDrillDown}
            onShowTimeline={handleShowTimeline}
            onStartQuiz={onStartQuiz}
            onPracticeClick={handleGeneratePracticeQuestions}
            expandActionsRef={compareExpandActionsRef}
            onAllExpandedChange={setCompareAllExpanded}
          />
        ) : viewMode === 'accordion' ? (
          <>
            <TopicHeader
              mindMap={data}
              mindMapStack={mindMapStack}
              activeStackIndex={activeStackIndex}
              onStackSelect={onStackSelect}
              onMapSelect={id => onOpenNestedMap?.(null, id)}
              showBadge={true}
              persona={aiPersona}
              showLiveStats={isStreamingPreview}
              statsPending={isOpeningSavedMap}
              overview={isStreamingPreview ? undefined : {
                subMaps: { count: directExpansions.filter(map => map.status !== "generating" && map.status !== "failed").length, open: handleOpenNestedMaps },
                images: { count: completedImages.length, open: handleOpenGallery },
              }}
              depth={data.depth}
              rootMap={rootMap}
              allSubMaps={allSubMaps}
            />

            {(!data.subTopics || data.subTopics.length === 0) ? (!isStreamingPreview && (
              <div className="flex flex-col items-center justify-center p-20 text-center space-y-4">
                <ZapOff className="h-12 w-12 text-zinc-700" />
                <h3 className="text-xl font-bold text-zinc-400">No Content Found</h3>
                <p className="text-sm text-zinc-600 max-w-xs">
                  There are no sub-topics in this map. You can regenerate the map from the toolbar.
                </p>
              </div>
            )) : (
                <MindMapAccordion
                  mindMap={data}
                  isStreamingPreview={isStreamingPreview}
                  openSubTopics={previewIds ? previewOpenIds(previewIds.subTopicIds) : openSubTopics}
                  setOpenSubTopics={previewIds ? updatePreviewOpenIds(previewIds.subTopicIds) : setOpenSubTopics}
                  openCategories={previewIds ? previewOpenIds(previewIds.categoryIds) : openCategories}
                  setOpenCategories={previewIds ? updatePreviewOpenIds(previewIds.categoryIds) : setOpenCategories}
                  onEditNode={onEditNode}
                  nodeRegeneration={nodeRegeneration}
                  onExploreContent={onFirstMapExplore ? () => onFirstMapExplore('explore') : undefined}
                  onGenerateNewMap={onGenerateNewMap}
                  onSubCategoryClick={handleSubCategoryClick}
                  onGenerateImage={handleGenerateImageClick}
                  onExplainInChat={onExplainInChat}
                  nestedExpansions={directExpansions}
                  onOpenNestedMap={onOpenNestedMap}
                  generatingNode={expandingNodeId}
                  mainTopic={data.topic}
                  onExplainWithExample={handleExplainWithExample}
                  onStartQuiz={onStartQuiz}
                  status={status}
                  onPracticeClick={handleGeneratePracticeQuestions}
                  deepeningTags={deepeningTags}
                />
            )}
          </>
        ) : (
          // Branch View uses a dedicated viewport below the shared toolbar.
          mountNode && createPortal(
            <div data-canvas-branch-viewport className="fixed inset-x-0 bottom-0 top-[var(--canvas-workspace-top)] z-40 bg-background px-2 pb-2 sm:px-4 sm:pb-4">
              <MindMapTreeView
                key={data.id || data.topic}
                data={data}
                onNodeClick={handleRadialNodeClick}
                nodeRegeneration={nodeRegeneration}
                onEditNode={onEditNode}
                onExploreContent={onFirstMapExplore ? () => onFirstMapExplore('branch') : undefined}
                onGenerateNewMap={handleRadialGenerateNewMap}
                generatingNode={generatingNode}
                onExplainInChat={onExplainInChat}
                onExplainWithExample={handleRadialExplainWithExample}
                onStartQuiz={onStartQuiz}
                onPracticeClick={handleGeneratePracticeQuestions}
                onGenerateImage={handleRadialGenerateImage}
                focusedNodeName={focusedNodeName}
                resonanceNodes={resonanceNodes}
                collapsedNodes={treeCollapsedNodes}
                onCollapsedNodesChange={setTreeCollapsedNodes}
              />
            </div>,
            mountNode
          )
        )}
      </div>

      {/* Dialogs */}
      {isExplanationDialogOpen && <ExplanationDialog
        key={explanationNodeKey}
        isOpen
        onClose={closeExplanation}
        returnFocus={explanationOpener.current}
        title={activeSubCategory?.name || ''}
        content={explanationDialogContent}
        isLoading={isExplanationLoading}
        explanationError={explanationError}
        onRetryExplanation={() => void fetchExplanationRef.current()}
        onExplainInChat={message => {
          closeExplanation();
          onExplainInChat(message);
        }}
        awaitingLevelChoice={!hasSelectedExplanationLevel}
        explanationMode={explanationMode}
        onExplanationModeChange={mode => {
          if (!activeSubCategory) return;
          if (hasSelectedExplanationLevel && mode === explanationMode) return;
          explanationRequest.current++;
          const cached = getExplanation(activeSubCategory, mode);
          setHasSelectedExplanationLevel(true);
          setExplanationDialogContent(cached ?? []);
          setExplanationError(false);
          setIsExplanationLoading(!cached?.length);
          setExplanationMode(mode);
          requestEnrichment(activeSubCategory);
        }}
        availableModes={availableModes}
        isGlobalBusy={status !== 'idle'}
        enrichment={enrichments[explanationNodeKey] ? {
          ...enrichments[explanationNodeKey],
          microQuiz: practiceQuizzes[explanationNodeKey] ?? enrichments[explanationNodeKey].microQuiz,
        } : null}
        isEnrichmentLoading={enrichmentState[explanationNodeKey] === 'loading'}
        enrichmentError={enrichmentState[explanationNodeKey] === 'error'}
        onRetryEnrichment={() => { if (activeSubCategory) requestEnrichment(activeSubCategory); }}
        confidenceRating={activeSubCategory ? (confidenceRatings[explanationNodeKey] || null) : null}
        onConfidenceChange={(level) => {
          if (!activeSubCategory) return;
          const key = explanationNodeKey;
          if (confidenceRatings[key] === level) return;
          setConfidenceRatings(prev => ({ ...prev, [key]: level }));
        }}
        quizAnswer={activeSubCategory ? (quizAnswers[explanationNodeKey] || null) : null}
        onQuizAnswer={(answer) => {
          if (!activeSubCategory) return;
          setQuizAnswers(prev => ({ ...prev, [explanationNodeKey]: answer }));
        }}
        onGenerateSubMap={user && !isReadOnlyPublicView ? topic => onGenerateNewMap(topic, activeSubCategory?.id, `${data.topic} > ${activeSubCategory?.name}`, 'background') : undefined}
        onRegenerateQuiz={async () => {
          if (!activeSubCategory) return;
          const { regenerateMicroQuiz } = await import('@/ai/flows/regenerate-micro-quiz');
          const newQuiz = await regenerateMicroQuiz(
            activeSubCategory.name,
            activeSubCategory.description,
            data.topic,
            providerOptions
          );
          setQuizAnswers(prev => ({ ...prev, [explanationNodeKey]: '' }));
          setPracticeQuizzes(prev => ({ ...prev, [explanationNodeKey]: newQuiz }));
          refreshBalance();
        }}
      />}


      <AiContentDialog
        isOpen={isAiContentDialogOpen}
        onClose={() => setIsAiContentDialogOpen(false)}
        mindMap={data}
        isGlobalBusy={status !== 'idle'}
      />

      <Dialog open={manualShareUrl !== null} onOpenChange={(open) => { if (!open) setManualShareUrl(null); }}>
        <DialogContent>
          <DialogTitle>Copy the map link</DialogTitle>
          <DialogDescription>Your browser didn’t copy the link automatically. Select and copy it here.</DialogDescription>
          <Input aria-label="Share link" value={manualShareUrl ?? ''} readOnly onFocus={(event) => event.currentTarget.select()} />
        </DialogContent>
      </Dialog>

      <SummaryDialog
        isOpen={isSummaryDialogOpen}
        onClose={() => setIsSummaryDialogOpen(false)}
        title={data.topic}
        summary={summaryContent}
        cacheKey={data.id || data.topic}
        isLoading={isSummarizing && !summaryContent}
        isRefreshing={isSummarizing && Boolean(summaryContent)}
        onReload={handleReloadSummary}
      />

      <ExampleDialog
        isOpen={isExampleDialogOpen}
        onClose={() => setIsExampleDialogOpen(false)}
        title={activeExplainableNode?.name || 'Example'}
        example={exampleContent}
        isLoading={isExampleLoading}
        explanationMode={explanationMode}
        onExplanationModeChange={setExplanationMode}
        isGlobalBusy={status !== 'idle'}
        onRegenerate={() => {
          if (activeExplainableNode) {
            setIsExampleLoading(true);
            setExampleContent('');
            setActiveExplainableNode({ ...activeExplainableNode });
          }
        }}
      />

      <ImageGalleryDialog
        isOpen={isGalleryOpen}
        onClose={() => setIsGalleryOpen(false)}
        images={galleryImages}
        onDownload={handleDownloadImage}
        onRegenerate={(subCategory) => {
          setIsGalleryOpen(false);
          handleGenerateImageClick({ name: subCategory.name, description: subCategory.description } as any);
        }}
        onDelete={handleDeleteImage}
      />



      <NestedMapsDialog
        isOpen={isNestedMapsDialogOpen}
        onClose={() => setIsNestedMapsDialogOpen(false)}
        group={nestedMapGroup}
        hierarchyLoading={!!hierarchyLoading}
        onRetryHierarchy={onRetryHierarchy}
        onOpenMap={onOpenNestedMap}
        onDelete={isReadOnlyPublicView ? undefined : onDeleteNestedMap}
        onExplainInChat={onExplainInChat}
        onBackToMap={() => setViewMode('accordion')}
        isGlobalBusy={status !== 'idle'}
      />

      {isImageLabOpen && labNode && (
        <ImageGenerationDialog
          isOpen={isImageLabOpen}
          onClose={() => setIsImageLabOpen(false)}
          onGenerate={handleGenerateImageWithSettings}
          nodeName={labNode.name}
          nodeDescription={labNode.description}
          initialPrompt={buildTopicArtworkPrompt(labNode.name, labNode.description, data.topic)}
          onEnhancePrompt={handleEnhancePrompt}
          isEnhancing={isEnhancing}
        />
      )}

      {isPracticeDialogOpen && practiceScope && <PracticeQuestionsDialog
        isOpen={isPracticeDialogOpen}
        onClose={closePractice}
        topic={practiceScope.topic}
        level={practiceScope.level}
        questions={practiceQuestions}
        isLoading={isPracticeLoading}
        onQuestionClick={(question, depth) => {
          closePractice();
          onPracticeQuestionClick?.(buildNodeQAChatMessage(practiceScope, question, depth));
        }}
        onRegenerate={() => void handleGeneratePracticeQuestions(practiceScope)}
      />}
    </div>
  );
});

MindMap.displayName = 'MindMap';
