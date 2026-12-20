'use client';

import Link from 'next/link';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';

import { useState, useMemo, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { ghostGetMapCount } from '@/lib/ghost-storage';
import { GUEST_MAPS_IMPORTED } from '@/lib/guest-map-import';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { LogIn, Search, Share2, Trash2, Loader2, Clock, Rocket, Info, ExternalLink, ChevronRight, Sparkles, Check, Database, Plus, Globe, BarChart3, Binary, Layers, Image as ImageIcon, MoreVertical, EyeOff, LayoutGrid, PanelsTopLeft } from 'lucide-react';
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { GenerateMindMapOutput } from '@/ai/flows/generate-mind-map';
import { generateMindMapAction, shareMindMapAction } from '@/app/actions';

import { MindMapData } from '@/types/mind-map';
import { useToast } from '@/hooks/use-toast';
import { formatShortDistanceToNow } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { MapActionsMenu } from '@/components/library/map-actions-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { TextOverflowTooltip } from '@/components/ui/text-overflow-tooltip';
import { useNotifications } from '@/contexts/notification-context';
import { useAIConfig } from '@/contexts/ai-config-context';
import {
  categorizeMindMapAction,
  suggestRelatedTopicsAction,
  publishMindMapAction,
  removeFromCommunityAction,
} from '@/app/actions/community';
import { enhanceImagePromptAction } from '@/app/actions';
import { buildLibraryCoverPrompt, DEFAULT_MAP_COVER, generateStudioImage, getMapCover, type ImageRenderSettings } from '@/lib/image-studio-client';
import { coverJobKey, finishCoverJob, LIBRARY_COVER_SAVED, startCoverJob, useCoverJobs } from '@/lib/image-studio-jobs';
import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { createLibraryScan, getLibraryLoadFailure, readLibraryPage } from '@/lib/library-feed';
import { mapMindMapRow } from '@/lib/map-mappers';
import { FAQSection } from '@/components/faq-section';
import { LIBRARY_FAQS } from '@/data/faq';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DepthBadge } from '@/components/mind-map/depth-badge';
import { SourceBadge } from '@/components/mind-map/source-badge';
import { ImageGenerationDialog, ImageSettings } from '@/components/mind-map/image-generation-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { MapCollectionCardSkeleton, MapCollectionLoading } from '@/components/mind-map/map-collection-loading';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';
import { MapCollectionCardBody, useMapCollectionView, mapCollectionCardClasses, mapCollectionCoverClasses, mapCollectionImageClasses } from '@/components/mind-map/map-collection-view';

type SavedMindMap = GenerateMindMapOutput & {
  id: string;
  createdAt: string | number | Date;
  updatedAt: string | number | Date;
  summary: string;
  thumbnailUrl?: string;
  thumbnailPrompt?: string;
  isSubMap?: boolean;
  parentMapId?: string | null;
  isShared?: boolean;
  isPublic?: boolean;
  publicCategories?: string[];
};

type SortOption = 'recent' | 'alphabetical' | 'oldest';

const subscribeToGuestStorage = (notify: () => void) => {
  window.addEventListener('storage', notify);
  return () => window.removeEventListener('storage', notify);
};
const getServerGuestCount = () => 0;

function NotLoggedIn() {
  const guestMapCount = useSyncExternalStore(subscribeToGuestStorage, ghostGetMapCount, getServerGuestCount);

  return (
    <div className="container mx-auto p-4 sm:p-8 flex items-center justify-center min-h-[60vh]">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="max-w-md w-full text-center py-12 sm:py-16 px-6 sm:px-8 rounded-3xl clay-card relative overflow-hidden"
      >
        <div className="h-16 w-16 bg-primary/15 border border-primary/25 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <LogIn className="h-8 w-8 text-accent" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-3">Sign in to view your library</h1>
        <p className="text-muted-foreground mb-8 leading-relaxed text-sm sm:text-base">
          Log in to save your mind maps, organize them in one place, and pick up where you left off.
        </p>
        <Button
          size="lg"
          className="w-full rounded-2xl h-12 sm:h-14 font-bold text-base sm:text-lg"
          asChild
        >
          <Link href="/login?redirect=%2Flibrary">Sign In to MindScape</Link>
        </Button>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
          {guestMapCount > 0 && <Link href="/canvas?guestMapId=latest" className="inline-flex min-h-9 items-center text-violet-200 underline">Open latest guest map</Link>}
          <Link href={MINDSCAPE_TOUR_URL} className="inline-flex min-h-9 items-center text-violet-200 underline">Explore MindScape in Canvas</Link>
        </div>
      </motion.div>
    </div>
  );
}

export function LibraryClient() {
  const { user, supabase, isUserLoading } = useAuth();
  if (isUserLoading) return <MapCollectionLoading label="Loading Library" />;
  if (!user) return <NotLoggedIn />;
  // Discard maps, preview state and old callbacks when the signed-in owner changes.
  return <SignedInLibrary key={user.id} user={user} supabase={supabase} />;
}

type LibraryAuth = ReturnType<typeof useAuth>;
function SignedInLibrary({ user, supabase }: { user: NonNullable<LibraryAuth['user']>; supabase: LibraryAuth['supabase'] }) {
  const router = useRouter();
  const { toast } = useToast();
  const { config, refreshBalance } = useAIConfig();
  const { saveMap: persistMindMap } = useMindMapPersistence();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('recent');
  const [selectedView, setPreferredView] = useMapCollectionView('mindscape-library-view');
  const { value: libraryView } = selectedView;
  const isGalleryView = libraryView === 'gallery';
  const libraryGrid = cn('grid grid-cols-1', selectedView.grid);
  const [mapToDelete, setMapToDelete] = useState<string | null>(null);
  const [deletingMapIds, setDeletingMapIds] = useState<Set<string>>(new Set());
  const [selectedMapForPreview, setSelectedMapForPreview] = useState<SavedMindMap | null>(null);
  const [suggestedTopics, setSuggestedTopics] = useState<string[]>([]);
  const [isSuggestingTopics, setIsSuggestingTopics] = useState(false);
  const [isPublishingMapId, setIsPublishingMapId] = useState<string | null>(null);
  const [isUnpublishingMapId, setIsUnpublishingMapId] = useState<string | null>(null);
  const [previewMapPublishStatus, setPreviewMapPublishStatus] = useState<boolean | null>(null);
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const [isSharingMapId, setIsSharingMapId] = useState<string | null>(null);
  const [isCopiedMapId, setIsCopiedMapId] = useState<string | null>(null);
  const [isDownloadingFullData, setIsDownloadingFullData] = useState(false);
  const [selectedMapFullData, setSelectedMapFullData] = useState<MindMapData | null>(null);
  const [isFullDataLoading, setIsFullDataLoading] = useState(false);
  const coverJobs = useCoverJobs();
  const isThumbnailGenerating = (mapId: string) => !!user && coverJobs.has(coverJobKey(user.id, mapId));
  const [imageErrorMapIds, setImageErrorMapIds] = useState<Set<string>>(new Set());
  const [isImageLabOpen, setIsImageLabOpen] = useState(false);
  const [mapForImageLab, setMapForImageLab] = useState<SavedMindMap | null>(null);
  const [isEnhancingPrompt, setIsEnhancingPrompt] = useState(false);

  const [showChoiceDialog, setShowChoiceDialog] = useState(false);
  const [selectedIdeaForAction, setSelectedIdeaForAction] = useState<string | null>(null);
  const { addNotification, updateNotification } = useNotifications();

  const sanitizeMapForState = useCallback((map: SavedMindMap): SavedMindMap => {
    return map;
  }, []);

  const openPreviewSheet = (map: SavedMindMap) => {
    const sanitized = sanitizeMapForState(map);
    setSelectedMapForPreview(sanitized);
    setPreviewMapPublishStatus((sanitized as any).isPublic ?? false);
    setSuggestedTopics([]);
    setIsSuggestingTopics(true);
    setSelectedMapFullData(null);
    setIsFullDataLoading(true);
  };

  useEffect(() => {
    let isMounted = true;
    const previewRequest = new AbortController();
    const signal = AbortSignal.any([previewRequest.signal, AbortSignal.timeout(15000)]);
    if (selectedMapForPreview) {
      const fetchDynamicData = async () => {
        try {
          const res = await suggestRelatedTopicsAction({
            topic: selectedMapForPreview.topic,
            summary: selectedMapForPreview.summary
          }, {
            provider: config.provider,
            userId: user?.id
          });
          if (isMounted && res.topics) setSuggestedTopics(res.topics);
          if (isMounted) {
            setIsSuggestingTopics(false);
            refreshBalance();
          }
        } catch {
          if (isMounted) setIsSuggestingTopics(false);
        }
      };
      fetchDynamicData();

      if (user && supabase) {
        supabase
          .from('mindmaps')
          .select('content, mode')
          .eq('id', selectedMapForPreview.id)
          .eq('user_id', user.id)
          .abortSignal(signal)
          .single()
          .then((res: any) => {
            const { data } = res;
            if (isMounted && data) {
              const content = data.content || {};
              setSelectedMapFullData({
                ...selectedMapForPreview,
                ...content,
                mode: data.mode || selectedMapForPreview.mode
              } as any);
            }
            if (isMounted) setIsFullDataLoading(false);
          });
      } else {
        Promise.resolve().then(() => {
          if (isMounted) setIsFullDataLoading(false);
        });
      }
    }
    return () => { isMounted = false; previewRequest.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMapForPreview, user, supabase]);

  const previewStats = useMemo(() => {
    if (!selectedMapFullData) return { totalNodes: 0, concepts: 0 };

    let totalNodes = 1;
    let concepts = 0;

    const countNodesRecursive = (items: any[]): number => {
      let count = 0;
      items.forEach(item => {
        count++;
        if (item.categories) count += countNodesRecursive(item.categories);
        if (item.subCategories) count += countNodesRecursive(item.subCategories);
      });
      return count;
    };

    const isMultiMode = (selectedMapFullData.mode as any) === 'multi' || 
                       (selectedMapFullData as any).sourceFileType === 'multi' ||
                       (selectedMapFullData as any).sourceType === 'multi' ||
                       (selectedMapFullData as any).sourceFileContent?.includes('--- SOURCE:');

    if (isMultiMode || (selectedMapFullData as any).mode === 'single') {
      const subTopics = (selectedMapFullData as any).subTopics || [];
      concepts = subTopics.length;
      totalNodes += countNodesRecursive(subTopics);
    } else if (selectedMapFullData.mode === 'compare' || (selectedMapFullData as any).compareData) {
      const cd = (selectedMapFullData as any).compareData;
      if (cd) {
        totalNodes = 1;
        const unityCount = cd.unityNexus?.length || 0;
        const dimCount = cd.dimensions?.length || 0;

        concepts = unityCount + dimCount;
        totalNodes += concepts;
        totalNodes += (cd.relevantLinks?.length || 0);
      }
    }

    return { totalNodes, concepts };
  }, [selectedMapFullData]);

  const handleDownloadFullData = async (map: SavedMindMap) => {
    if (!selectedMapFullData) {
      toast({ variant: "destructive", title: "Data Error", description: "Full mind map content is not yet available. Please wait a moment." });
      return;
    }

    setIsDownloadingFullData(true);
    try {
      const { downloadKnowledgePack, getKnowledgePackStats } = await import('@/lib/knowledge-pack-pdf');
      const stats = getKnowledgePackStats(selectedMapFullData);
      downloadKnowledgePack(
        selectedMapFullData,
        {
          includeCoverPage: true,
          includeTableOfContents: true,
          includeReferences: true,
        },
        map.topic
      );
      toast({
        title: "Knowledge Pack Ready",
        description: `Downloaded ${stats.sections} section${stats.sections === 1 ? '' : 's'} and ${stats.concepts} concepts with a cover, contents page and page numbers.`,
      });
    } catch (err) {
      console.error("PDF Export Error:", err);
      toast({ variant: "destructive", title: "Export Failed", description: "Could not generate Knowledge Pack." });
    } finally {
      setIsDownloadingFullData(false);
    }
  };

  const handleRecommendationAction = async (mode: 'background' | 'immediate') => {
    if (!selectedMapForPreview || !selectedIdeaForAction) return;

    const topic = selectedIdeaForAction.includes(selectedMapForPreview.topic)
      ? selectedIdeaForAction
      : `${selectedIdeaForAction} of ${selectedMapForPreview.topic}`;

    setShowChoiceDialog(false);

    if (mode === 'background') {
      const notifId = addNotification({
        message: `Generating: ${topic}`,
        type: 'loading',
        details: 'Generating a fresh mind map for this topic in the background.'
      });

      toast({
        title: "Generation Started",
        description: `"${topic}" is being built in the background. Check notifications for progress.`,
      });

      try {
        const { data, error } = await generateMindMapAction({
          topic,
          depth: (selectedMapForPreview as any).depth || 'quick'
        }, {
          provider: config.provider,
          userId: user?.id,
        });

        if (error) throw new Error(error);
        refreshBalance();

        if (user && supabase && data) {
          const mindMapToSave = {
            ...data,
            isPublic: false,
            mode: 'single' as const,
            depth: data.depth || 'low'
          };

          const savedId = await persistMindMap(mindMapToSave as any, undefined, true);

          if (!savedId) throw new Error("Failed to save map properly.");
          feed.current.refresh();

          updateNotification(notifId, {
            message: `Map Ready: ${data.shortTitle}`,
            type: 'success',
            details: `Generation complete! Click to open "${data.topic}".`,
            link: `/canvas?mapId=${savedId}`
          });

          toast({
            title: "Success",
            description: `"${data.shortTitle}" has been generated and saved.`,
          });
        }
      } catch (err: any) {
        updateNotification(notifId, {
          message: `Generation Failed`,
          type: 'error',
          details: err.message
        });
        toast({
          variant: "destructive",
          title: "Generation Failed",
          description: err.message,
        });
      }
    } else {
      router.push(`/canvas?topic=${encodeURIComponent(topic)}&depth=${(selectedMapForPreview as any).depth || 'low'}`);
      toast({
        title: "Initializing...",
        description: `Redirecting to Canvas to create "${topic}".`,
      });
    }
  };

  const handlePublish = async (map: SavedMindMap) => {
    if (!user || isPublishingMapId) return;

    setIsPublishingMapId(map.id);
    const { id: toastId, update } = toast({
      title: 'Publishing to Community...',
      description: 'AI is categorizing your mind map.',
      duration: Infinity,
    });

    try {
      const { categories, error: catError } = await categorizeMindMapAction({
        topic: map.topic,
        summary: map.summary,
      }, {
        provider: config.provider,
        userId: user?.id
      });

      refreshBalance();

      if (catError) throw new Error(catError);

      const authorName = user?.displayName || (user as any)?.user_metadata?.full_name || user?.email?.split('@')[0] || 'MindScaper';
      const authorAvatar = user?.photoURL || (user as any)?.user_metadata?.avatar_url || '';

      const publicData = {
        topic: map.topic,
        summary: map.summary,
        // Publish the latest saved tree from the server, not the card snapshot.
        publicCategories: categories,
        authorName,
        authorAvatar,
        thumbnailUrl: (map as any).thumbnailUrl || null,
        shortTitle: (map as any).shortTitle || map.topic,
        depth: (map as any).depth || 'medium',
        mode: (map as any).mode || 'single',
      };

      const res = await publishMindMapAction(map.id, publicData, user.id);
      if (!res.success) {
        throw new Error(res.error || 'Failed to publish mind map.');
      }

      feed.current.patch(map.id, { isPublic: true, publicCategories: categories });

      if (selectedMapForPreview && selectedMapForPreview.id === map.id) {
        setPreviewMapPublishStatus(true);
        setSelectedMapForPreview(prev => prev ? ({ ...prev, isPublic: true, publicCategories: categories } as any) : null);
      }

      update({
        id: toastId,
        title: 'Mind Map Published!',
        description: 'Your mind map is now live on the Community Dashboard.',
        duration: 5000,
      });
    } catch (err: any) {
      console.error('Publish error:', err);
      update({
        id: toastId,
        title: 'Publishing Failed',
        variant: 'destructive',
        description: err.message || 'An error occurred.',
        duration: 5000,
      });
    } finally {
      setIsPublishingMapId(null);
    }
  };

  const handleUnpublish = async (map: SavedMindMap) => {
    if (!user || isUnpublishingMapId) return;

    setIsUnpublishingMapId(map.id);

    const { id: toastId, update } = toast({
      title: 'Unpublishing from Community...',
      description: 'Removing your mind map from the community.',
      duration: Infinity,
    });

    try {
      const res = await removeFromCommunityAction(map.id, user.id);
      if (!res.success) {
        throw new Error(res.error || 'Failed to unpublish mind map.');
      }

      feed.current.patch(map.id, { isPublic: false });

      if (selectedMapForPreview && selectedMapForPreview.id === map.id) {
        setPreviewMapPublishStatus(false);
        setSelectedMapForPreview(prev => prev ? ({ ...prev, isPublic: false } as any) : null);
      }

      update({
        id: toastId,
        title: 'Unpublished Successfully',
        description: 'Your mind map has been removed from the community.',
        duration: 5000,
      });
    } catch (err: any) {
      console.error('Unpublish error:', err);
      update({
        id: toastId,
        title: 'Unpublish Failed',
        variant: 'destructive',
        description: err.message || 'An error occurred.',
        duration: 5000,
      });
    } finally {
      setIsUnpublishingMapId(null);
    }
  };

  const handleShareLink = async (map: SavedMindMap): Promise<boolean> => {
    if (!user || !supabase) return false;

    if ((map as any).isPublic) {
      const publicUrl = `${window.location.origin}/canvas?publicMapId=${map.id}`;
      await navigator.clipboard.writeText(publicUrl);
      setIsCopiedMapId(map.id);
      setTimeout(() => setIsCopiedMapId(null), 2000);
      toast({ title: 'Public Link Copied', description: 'Anyone with this link can view your published map.' });
      return true;
    }

    const tryCopyShareLink = async (url: string) => {
      try {
        await navigator.clipboard.writeText(url);
        return true;
      } catch {
        return false;
      }
    };

    if ((map as any).isShared) {
      const shareUrl = `${window.location.origin}/canvas?mapId=share_${map.id}`;
      const copied = await tryCopyShareLink(shareUrl);
      if (copied) {
        setIsCopiedMapId(map.id);
        setTimeout(() => setIsCopiedMapId(null), 2000);
        toast({ title: 'Link Copied', description: 'Anyone with this link can view your map.' });
      } else {
        toast({ title: 'Copy link manually', description: shareUrl });
      }
      return true;
    }

    setIsSharingMapId(map.id);
    try {
      const { data: fullData, error: fetchError } = await supabase
        .from('mindmaps')
        .select('*')
        .eq('id', map.id)
        .eq('user_id', user.id)
        .single();

      if (fetchError || !fullData) throw new Error('Mind map not found.');

      const shareId = `share_${map.id}`;
      const shareRes = await shareMindMapAction({
        id: shareId,
        originalMapId: map.id,
        content: (fullData.content || {}) as Record<string, unknown>,
      });

      if (!shareRes.success) throw new Error(shareRes.error || 'Failed to generate share link.');

      feed.current.patch(map.id, { isShared: true });

      const shareUrl = `${window.location.origin}/canvas?mapId=${shareId}`;
      const copied = await tryCopyShareLink(shareUrl);

      if (copied) {
        setIsCopiedMapId(map.id);
        setTimeout(() => setIsCopiedMapId(null), 2000);
        toast({ title: 'Sharing Enabled!', description: 'Unlisted link copied to clipboard. Share it with anyone!' });
      } else {
        toast({ title: 'Sharing Enabled!', description: `Copy this link: ${shareUrl}` });
      }
      return true;
    } catch (err: any) {
      console.error('Share failed:', err);
      toast({ title: 'Sharing Failed', description: err.message || 'An error occurred.', variant: 'destructive' });
      return false;
    } finally {
      setIsSharingMapId(null);
    }
  };

  const [savedMaps, setSavedMaps] = useState<SavedMindMap[]>([]);
  const [isMindMapsLoading, setIsMindMapsLoading] = useState(true);
  const [isStreamingMoreMaps, setIsStreamingMoreMaps] = useState(false);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const feed = useRef({
    retry: () => {},
    refresh: () => {},
    patch: (_id: string, _patch: Partial<SavedMindMap> | null) => {},
  });
  const libraryUserId = user.id;

  useEffect(() => {
    if (!supabase) {
      let active = true;
      queueMicrotask(() => {
        if (active) {
          setIsMindMapsLoading(false);
          setMapLoadError('Library connection unavailable. Reload this page to try again.');
        }
      });
      return () => { active = false; };
    }
    const lifetime = new AbortController();
    const reader = readLibraryPage(supabase, libraryUserId);
    let scan = createLibraryScan(reader);
    const changes = new Map<string, Partial<SavedMindMap> | null>();
    let running = false;
    let refreshQueued = false;
    let hasVisibleBatch = false;
    // Refreshes leave the previous list in place until the next full snapshot is ready.
    let replaceOnComplete = false;

    function applyChanges(maps: SavedMindMap[]) {
      return maps.flatMap(map => {
        const change = changes.get(map.id);
        return change === null ? [] : [change ? { ...map, ...change } : map];
      });
    }

    async function run() {
      if (running || lifetime.signal.aborted) return;
      running = true;
      setMapLoadError(null);
      setIsMindMapsLoading(!hasVisibleBatch);
      setIsStreamingMoreMaps(hasVisibleBatch);
      let finished = false;
      try {
        await scan(lifetime.signal, (rows, complete) => {
          if (complete || !replaceOnComplete) {
            const next = applyChanges(rows.flatMap(row => {
              if (row.legacy_parent) return [];
              const mapped = mapMindMapRow({
                ...row,
                topic: row.topic?.trim() || row.saved_title?.trim() || 'Untitled Map',
                short_title: row.saved_title,
                thumbnail_url: row.thumbnail_url || row.legacy_thumbnail,
              });
              return mapped ? [mapped as SavedMindMap] : [];
            }));
            setSavedMaps(previous => {
              const shared = new Set(previous.filter(map => map.isShared).map(map => map.id));
              return next.map(map => shared.has(map.id) ? { ...map, isShared: true } : map);
            });
          }
          hasVisibleBatch = true;
          setIsMindMapsLoading(false);
          setIsStreamingMoreMaps(!complete);
        });
        finished = true;
      } catch (error) {
        if (!lifetime.signal.aborted) setMapLoadError(getLibraryLoadFailure(error));
      } finally {
        running = false;
        if (!lifetime.signal.aborted) {
          setIsMindMapsLoading(false);
          setIsStreamingMoreMaps(false);
          if (finished && refreshQueued) refresh();
        }
      }
    }

    function refresh() {
      if (running) {
        refreshQueued = true;
        return;
      }
      refreshQueued = false;
      changes.clear();
      replaceOnComplete = hasVisibleBatch;
      scan = createLibraryScan(reader);
      void run();
    }

    function patch(id: string, update: Partial<SavedMindMap> | null) {
      if (lifetime.signal.aborted || (update !== null && changes.get(id) === null)) return;
      changes.set(id, update === null ? null : { ...changes.get(id), ...update });
      setSavedMaps(previous => previous.flatMap(map => map.id !== id ? [map] : update ? [{ ...map, ...update }] : []));
    }

    feed.current = { retry: () => { void run(); }, refresh, patch };
    function onCoverSaved(event: Event) {
      const detail = (event as CustomEvent<{ ownerId: string; mapId: string; imageUrl: string; updatedAt?: string }>).detail;
      if (detail?.ownerId !== libraryUserId) return;
      patch(detail.mapId, { thumbnailUrl: detail.imageUrl, ...(detail.updatedAt ? { updatedAt: detail.updatedAt } : {}) });
    }

    window.addEventListener(GUEST_MAPS_IMPORTED, refresh);
    window.addEventListener(LIBRARY_COVER_SAVED, onCoverSaved);
    queueMicrotask(() => { void run(); });
    return () => {
      lifetime.abort();
      window.removeEventListener(GUEST_MAPS_IMPORTED, refresh);
      window.removeEventListener(LIBRARY_COVER_SAVED, onCoverSaved);
    };
  }, [libraryUserId, supabase]);

  const totalMapsCount = useMemo(() => {
    return (savedMaps || []).filter(map => {
      if (map.isSubMap === true) return false;
      if ((map as any).parentMapId) return false;
      if (deletingMapIds.has(map.id)) return false;
      return true;
    }).length;
  }, [savedMaps, deletingMapIds]);

  const filteredAndSortedMaps = useMemo(() => {
    let maps = (savedMaps || []).filter(map => {
      if (map.isSubMap === true) return false;
      if ((map as any).parentMapId) return false;
      return true;
    });

    const query = searchQuery.trim().toLowerCase();
    if (query) maps = maps.filter(map => map.topic.toLowerCase().includes(query) || map.shortTitle?.toLowerCase().includes(query));

    switch (sortOption) {
      case 'alphabetical':
        maps.sort((a, b) => a.topic.localeCompare(b.topic));
        break;
      case 'oldest':
        maps.sort((a, b) => {
          const aTime = typeof a.createdAt === 'number' ? a.createdAt : new Date(a.createdAt || 0).getTime();
          const bTime = typeof b.createdAt === 'number' ? b.createdAt : new Date(b.createdAt || 0).getTime();
          return aTime - bTime;
        });
        break;
      case 'recent':
      default:
        maps.sort((a, b) => {
          const aTime = typeof a.updatedAt === 'number' ? a.updatedAt : new Date(a.updatedAt || 0).getTime();
          const bTime = typeof b.updatedAt === 'number' ? b.updatedAt : new Date(b.updatedAt || 0).getTime();
          return bTime - aTime;
        });
        break;
    }

    return maps.filter(map => !deletingMapIds.has(map.id));
  }, [savedMaps, searchQuery, sortOption, deletingMapIds]);

  const handleMindMapClick = (mapId: string) => {
    router.push(`/canvas?mapId=${mapId}`);
  };

  const persistMapThumbnail = async (mapId: string, finalImageUrl: string, isPublic?: boolean) => {
    if (!supabase || !user) throw new Error('Sign in to save this cover.');
    const nowIso = new Date().toISOString();
    const { data: updated, error: thumbErr } = await supabase
      .from('mindmaps')
      .update({
        thumbnail_url: finalImageUrl,
        updated_at: nowIso,
      })
      .eq('id', mapId)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (thumbErr) throw thumbErr;
    if (!updated) throw new Error('The new cover was not saved. Only the map owner can update it.');

    const mapIsPublic = isPublic ?? savedMaps.find(m => m.id === mapId)?.isPublic;
    if (mapIsPublic) {
      const { data: pubRow, error: pubFetchErr } = await supabase
        .from('public_mindmaps')
        .select('content')
        .eq('id', mapId)
        .eq('original_author_id', user.id)
        .maybeSingle();

      if (!pubFetchErr && pubRow) {
        const existingContent = (pubRow.content as Record<string, any>) || {};
        const { error: pubUpdateErr } = await supabase
          .from('public_mindmaps')
          .update({
            content: { ...existingContent, thumbnailUrl: finalImageUrl },
            updated_at: nowIso,
          })
          .eq('id', mapId)
          .eq('original_author_id', user.id);

        if (pubUpdateErr) {
          console.error('Failed to sync thumbnail to public_mindmaps:', pubUpdateErr);
        }
      }
    }
    return nowIso;
  };

  const queueThumbnail = (map: SavedMindMap, settings: ImageRenderSettings) => {
    if (!user) throw new Error('Sign in to generate a thumbnail.');
    const mapId = map.id;
    const key = coverJobKey(user.id, mapId);
    if (!startCoverJob(key)) return;
    const ownerId = user.id;
    setImageErrorMapIds(prev => {
      const next = new Set(prev);
      next.delete(mapId);
      return next;
    });

    void (async () => {
      try {
        const image = await generateStudioImage(settings);
        const updatedAt = await persistMapThumbnail(mapId, image.imageUrl, map.isPublic);
        window.dispatchEvent(new CustomEvent(LIBRARY_COVER_SAVED, { detail: { ownerId, mapId, imageUrl: image.imageUrl, updatedAt } }));
        toast({ title: 'Thumbnail ready', description: map.topic });
      } catch (error) {
        toast({
          variant: 'destructive',
          title: 'Thumbnail couldn’t be updated',
          description: error instanceof Error ? error.message : 'Try generating again. Your old cover was not replaced.',
        });
      } finally {
        finishCoverJob(key);
      }
    })();
  };

  const handleGenerateThumbnail = (map: SavedMindMap) => {
    if (!user) return;
    queueThumbnail(map, { prompt: buildLibraryCoverPrompt(map.topic), width: 512, height: 288 });
  };

  const handleDeleteMap = async () => {
    if (!user || !mapToDelete) return;

    const idToRemove = mapToDelete;
    const mapToRemove = savedMaps.find(m => m.id === idToRemove);
    setDeletingMapIds(prev => new Set(prev).add(idToRemove));
    setMapToDelete(null);

    try {
      if (mapToRemove?.isPublic) {
        const unpubRes = await removeFromCommunityAction(idToRemove, user.id);
        if (!unpubRes.success && unpubRes.error !== 'Map not found in community') {
          throw new Error(unpubRes.error || 'Failed to remove published map from community.');
        }
      }

      if (supabase) {
        const { error: sharedDeleteErr } = await supabase
          .from('shared_mindmaps')
          .delete()
          .eq('original_map_id', idToRemove)
          .eq('original_author_id', user.id);
        if (sharedDeleteErr) {
          console.warn('Non-fatal: failed to clean up shared_mindmaps:', sharedDeleteErr);
        }

        const { error: deleteErr } = await supabase
          .from('mindmaps')
          .delete()
          .eq('id', idToRemove)
          .eq('user_id', user.id);

        if (deleteErr) throw deleteErr;
      }

      feed.current.patch(idToRemove, null);
      if (selectedMapForPreview?.id === idToRemove) {
        setSelectedMapForPreview(null);
      }

      try {
        const { logAdminActivityAction } = await import('@/app/actions');
        await logAdminActivityAction({
          type: 'MAP_DELETED',
          targetId: idToRemove,
          targetType: 'mindmap',
          details: `Mindmap deleted`,
          performedBy: user.id,
          performedByEmail: user.email || 'anonymous'
        });
      } catch (logErr) {
        console.error('Failed to log map deletion:', logErr);
      }
    } catch (serverError: any) {
      console.error('Delete failed:', serverError);
      setDeletingMapIds(prev => {
        const next = new Set(prev);
        next.delete(idToRemove);
        return next;
      });
      toast({
        variant: 'destructive',
        title: 'Delete Failed',
        description: serverError?.message || 'A network error occurred while deleting the map.'
      });
    }
  };

  const handleRegenerateImageWithSettings = (settings: ImageSettings) => {
    if (!user || !mapForImageLab) throw new Error('Sign in and reopen the image studio.');
    queueThumbnail(mapForImageLab, {
      prompt: settings.enhancedPrompt, model: settings.model, style: settings.style,
      width: settings.width, height: settings.height,
    });
  };

  const handleEnhancePrompt = async (prompt: string, style?: string, composition?: string, mood?: string, colorPalette?: string, lighting?: string) => {
    setIsEnhancingPrompt(true);
    try {
      const { enhancedPrompt, error } = await enhanceImagePromptAction({
        prompt,
        style,
        composition,
        mood,
        colorPalette,
        lighting
      }, {
        provider: config.provider,
        model: config.textModel || config.pollinationsModel
      });

      if (error) throw new Error(error);
      return enhancedPrompt?.enhancedPrompt || prompt;
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Enhancement Failed",
        description: err.message,
      });
      return prompt;
    } finally {
      setIsEnhancingPrompt(false);
    }
  };


  const isLibraryIncomplete = isStreamingMoreMaps || !!mapLoadError;
  const mapCountLabel = searchQuery
    ? `${filteredAndSortedMaps.length} of ${totalMapsCount}${isLibraryIncomplete ? '+' : ''} ${totalMapsCount === 1 ? 'map' : 'maps'}${isStreamingMoreMaps ? ', loading' : mapLoadError ? ', incomplete' : ''}`
    : `${totalMapsCount}${isLibraryIncomplete ? '+' : ''} ${totalMapsCount === 1 ? 'map' : 'maps'}${isStreamingMoreMaps ? ', loading' : mapLoadError ? ', incomplete' : ''}`;

  return (
    <TooltipProvider delayDuration={0}>
      <div className="min-h-screen bg-background text-foreground">
        <div className="relative overflow-hidden pt-10 pb-5 sm:pt-14 sm:pb-7">
          <div className="container mx-auto px-4 relative z-10 text-center">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">Your Saved Mind Maps</h1>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
              Find, organize, export, and share your mind maps.
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-10 pt-4">
          <div role="group" aria-label="Library controls" className="sticky top-[4.75rem] z-30 -mx-4 px-4 py-3 sm:-mx-6 sm:px-6 bg-background/90 backdrop-blur-md border-b border-white/[0.06] flex flex-col md:flex-row gap-3 mb-8 items-stretch md:items-center justify-between">
            <div className="relative w-full md:max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-zinc-500 pointer-events-none" aria-hidden="true" />
              <label htmlFor="library-search" className="sr-only">Search your mind maps</label>
              <input
                id="library-search"
                type="text"
                placeholder="Search your mind maps..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(
                  "h-10 w-full rounded-xl bg-[#0f111c]/90 border border-white/[0.08] pl-10 text-sm font-normal text-zinc-100 placeholder:text-zinc-500 transition-colors hover:border-white/[0.14] focus-visible:outline-none focus-visible:border-violet-400/45 focus-visible:ring-2 focus-visible:ring-violet-500/15",
                  !isMindMapsLoading ? "pr-24" : "pr-4"
                )}
              />
              {!isMindMapsLoading && (!mapLoadError || totalMapsCount > 0) && (
                <span
                  role="status"
                  aria-live="polite"
                  aria-label={mapCountLabel}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-zinc-500 select-none"
                >
                  {isStreamingMoreMaps && (
                    <span className="size-1.5 rounded-full bg-violet-400 motion-safe:animate-pulse" aria-hidden="true" />
                  )}
                  {searchQuery ? (
                    <>
                      <span className="text-zinc-300">{filteredAndSortedMaps.length}</span>
                      <span className="text-zinc-600">/ {totalMapsCount}{isLibraryIncomplete ? '+' : ''}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-zinc-300">{totalMapsCount}{isLibraryIncomplete ? '+' : ''}</span>
                      <span className="text-zinc-600">{totalMapsCount === 1 ? 'map' : 'maps'}</span>
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Select value={sortOption} onValueChange={(value) => setSortOption(value as SortOption)}>
                <SelectTrigger aria-label="Sort saved mind maps" className="h-10 w-full sm:w-[168px] rounded-xl bg-[#0f111c]/90 border border-white/[0.08] px-3 text-sm font-medium text-zinc-200 transition-colors hover:border-white/[0.14] focus-visible:ring-2 focus-visible:ring-violet-500/15">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {[
                    { value: 'recent', label: 'Most Recent' },
                    { value: 'alphabetical', label: 'A-Z' },
                    { value: 'oldest', label: 'Oldest' }
                  ].map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      hideIndicator
                      className="w-full cursor-pointer py-2.5 px-3 mb-1 last:mb-0 rounded-xl border border-transparent focus:bg-white/5 data-[state=checked]:bg-primary/15 data-[state=checked]:border-primary/50 text-xs font-bold uppercase tracking-wider transition-all"
                    >
                      <div className="flex items-center gap-2 w-full">
                        <span className={cn("inline-flex w-1.5 h-1.5 rounded-full transition-all", sortOption === option.value ? "bg-accent" : "bg-muted-foreground")} />
                        {option.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div role="group" aria-label="Library view" className="inline-flex h-10 items-center rounded-xl bg-[#0f111c]/90 border border-white/[0.08] p-1 gap-0.5">
                {([
                  { value: 'gallery', label: 'Gallery', icon: LayoutGrid },
                  { value: 'compact', label: 'Compact', icon: PanelsTopLeft },
                ] as const).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={libraryView === value}
                    onClick={() => setPreferredView(value)}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/30',
                      libraryView === value
                        ? 'bg-violet-500/20 text-violet-200 border border-violet-400/25'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]',
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mapLoadError && (
            <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {mapLoadError}{totalMapsCount > 0 && ' Showing maps already loaded.'}
              <Button variant="outline" size="sm" onClick={() => supabase ? feed.current.retry() : window.location.reload()}>Retry</Button>
            </div>
          )}

          {isMindMapsLoading ? (
            <div className={libraryGrid} role="status" aria-label="Loading saved mind maps">
              {[...Array(4)].map((_, i) => (
                <MapCollectionCardSkeleton key={i} view={selectedView.value} />
              ))}
            </div>
          ) : (
            <div className={libraryGrid}>
              <AnimatePresence mode="popLayout">
                <motion.div
                  key="create-new-card"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.35 }}
                  className="h-full w-full"
                >
                  <button
                    type="button"
                    onClick={() => router.push('/')}
                    className={cn(
                      'group flex h-full w-full items-center gap-3 rounded-2xl border border-dashed border-white/[0.14] bg-card/50 p-4 transition-colors hover:border-violet-400/45 hover:bg-violet-500/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isGalleryView ? 'min-h-60 flex-col justify-center' : 'min-h-28 text-left',
                    )}
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/15 text-violet-300">
                      <Plus className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-semibold text-base text-zinc-100 tracking-tight leading-snug">Create New</h2>
                      <p className="text-xs text-zinc-400 font-medium">Start a new mind map</p>
                    </div>
                  </button>
                </motion.div>

                {filteredAndSortedMaps.map((rawMap, idx) => {
                  const map = sanitizeMapForState(rawMap);
                  const mapId = map.id || `temp-map-${idx}`;

                  const getDisplayDate = (d: any) => {
                    if (!d) return null;
                    if (d instanceof Date) return d;
                    if (typeof d === 'number') return new Date(d);
                    if (typeof d === 'string') return new Date(d);
                    if (d?.toDate && typeof d.toDate === 'function') return d.toDate();
                    if (d?.toMillis && typeof d.toMillis === 'function') return new Date(d.toMillis());
                    return null;
                  };

                  const updatedAt = getDisplayDate(map.updatedAt) || getDisplayDate(map.createdAt);
                  const thumbSrc = getMapCover(map.thumbnailUrl);
                  const isPlaceholder = thumbSrc === DEFAULT_MAP_COVER;

                  return (
                    <motion.div
                      key={mapId}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.3) }}
                      className="h-full w-full"
                    >
                      <div className={mapCollectionCardClasses(libraryView)}>
                        <div className={mapCollectionCoverClasses(libraryView)}>
                          <button
                            type="button"
                            onClick={() => handleMindMapClick(mapId)}
                            aria-label={`Open ${map.topic} mind map`}
                            className="absolute inset-0 block size-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300"
                          >
                            <Image
                              src={thumbSrc}
                              alt={isPlaceholder ? "" : map.topic}
                              fill
                              unoptimized
                              sizes={isGalleryView ? "(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 33vw" : "(max-width: 1023px) 28vw, 14vw"}
                              className={cn(
                                 mapCollectionImageClasses(libraryView),
                                 (isThumbnailGenerating(map.id) || imageErrorMapIds.has(map.id)) && "opacity-40 grayscale blur-[2px]"
                               )}
                              onError={() => setImageErrorMapIds(prev => new Set(prev).add(map.id))}
                            />
                            {isPlaceholder && isGalleryView && (
                              <span className="absolute inset-x-2 bottom-2 z-10 mx-auto w-fit rounded-full bg-black/60 backdrop-blur-md border border-white/10 px-2.5 py-0.5 text-[11px] text-zinc-300">
                                No cover image yet
                              </span>
                            )}
                          </button>

                          {isThumbnailGenerating(map.id) && (
                            <div role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/50 z-30">
                              <Loader2 className={cn("size-4 text-accent motion-safe:animate-spin", isGalleryView && "mb-2 size-7")} aria-hidden="true" />
                              <p className={isGalleryView ? "text-[11px] font-semibold text-violet-200" : "sr-only"}>Generating thumbnail…</p>
                            </div>
                          )}

                          {!isThumbnailGenerating(map.id) && imageErrorMapIds.has(map.id) && (
                            <button
                              type="button"
                              aria-label={'Replace unavailable cover for ' + map.topic}
                              onClick={() => {
                                setMapForImageLab(map);
                                setIsImageLabOpen(true);
                              }}
                              className="absolute inset-0 z-20 flex items-center justify-center gap-2 bg-card/80 text-xs font-medium text-violet-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300"
                            >
                              <Sparkles className="size-4" aria-hidden="true" />
                              {isGalleryView && 'Replace cover'}
                            </button>
                          )}
                        </div>

                        <MapCollectionCardBody
                          view={libraryView}
                          title={
                            <button
                              type="button"
                              onClick={() => handleMindMapClick(mapId)}
                              className="block max-w-full min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <TextOverflowTooltip
                                as="h3"
                                text={(map as any).shortTitle || map.topic}
                                className={cn("line-clamp-2 text-sm font-semibold leading-snug tracking-tight text-card-foreground transition-colors group-hover:text-accent", isGalleryView && "text-base")}
                              />
                            </button>
                          }
                          metadata={
                            <>
                              <DepthBadge depth={(map as any).depth} className="px-1.5 text-zinc-300 shadow-none ring-0" />
                              {(map as any).isPublic && (
                                <Badge variant="outline" className="h-5 gap-1 border-white/15 px-1.5 text-[10px] uppercase text-zinc-300">
                                  <Globe className="size-2.5" aria-hidden="true" /> Public
                                </Badge>
                              )}
                              <SourceBadge
                                type={(map as any).mode === 'multi' ? 'multi' : ((map as any).sourceFileType || (map as any).sourceType || 'text')}
                                sourceFileContent={(map as any).sourceFileContent}
                                className="px-1.5 text-zinc-300 shadow-none ring-0"
                              />
                            </>
                          }
                          indicator={updatedAt && (
                            <p className="flex items-center gap-1 whitespace-nowrap text-xs font-medium text-zinc-400">
                              <Clock className="h-3 w-3 text-zinc-500" aria-hidden="true" />
                              {formatShortDistanceToNow(updatedAt)}
                            </p>
                        )}
                          actions={
                            <div className="ml-auto flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Quick details for ${map.topic}`}
                                    className="size-9 rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
                                    onClick={() => openPreviewSheet(map)}
                                  >
                                    <Info className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top">
                                  <p>Quick Details</p>
                                </TooltipContent>
                              </Tooltip>

                              <MapActionsMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`More actions for ${map.topic}`}
                                    className="size-9 rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-zinc-100"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 p-1 z-50">
                                {!(map as any).isPublic ? (
                                  <DropdownMenuItem
                                    onClick={() => handlePublish(map)}
                                    disabled={isPublishingMapId === map.id}
                                    className="text-xs font-bold gap-2.5 py-2.5 cursor-pointer text-emerald-400 focus:bg-emerald-500/10"
                                  >
                                    <Rocket className="h-4 w-4" />
                                    <span>{isPublishingMapId === map.id ? 'Publishing...' : 'Publish to Community'}</span>
                                  </DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem
                                    onClick={() => handleUnpublish(map)}
                                    disabled={isUnpublishingMapId === map.id}
                                    className="text-xs font-bold gap-2.5 py-2.5 cursor-pointer text-amber-400 focus:bg-amber-500/10"
                                  >
                                    <EyeOff className="h-4 w-4" />
                                    <span>{isUnpublishingMapId === map.id ? 'Unpublishing...' : 'Unpublish'}</span>
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  onClick={() => handleShareLink(map)}
                                  disabled={isSharingMapId === map.id}
                                  className="text-xs font-bold gap-2.5 py-2.5 cursor-pointer text-blue-400 focus:bg-blue-500/10"
                                >
                                  {isCopiedMapId === map.id ? (
                                    <Check className="h-4 w-4 text-emerald-400" />
                                  ) : (
                                    <Share2 className="h-4 w-4" />
                                  )}
                                  <span>{isCopiedMapId === map.id ? 'Link Copied!' : (map as any).isShared ? 'Copy Share Link' : 'Create Share Link'}</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => {
                                    setMapForImageLab(map);
                                    setIsImageLabOpen(true);
                                  }}
                                  disabled={isThumbnailGenerating(map.id)}
                                  className="text-xs font-bold gap-2.5 py-2.5 cursor-pointer text-purple-400 focus:bg-purple-500/10"
                                >
                                  <ImageIcon className="h-4 w-4" />
                                  <span>AI Image Generator</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => setMapToDelete(map.id)}
                                  className="text-xs font-bold gap-2.5 py-2.5 cursor-pointer text-red-400 focus:bg-red-500/10"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  <span>Delete Mind Map</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </MapActionsMenu>
                            </div>
                        }
                        />
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              {isStreamingMoreMaps &&
                [...Array(4)].map((_, i) => (
                  <MapCollectionCardSkeleton key={`streaming-skeleton-${i}`} view={selectedView.value} />
                ))}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={!!mapToDelete} onOpenChange={(open) => !open && setMapToDelete(null)}>
        <AlertDialogContent className="rounded-[2rem] p-8 max-w-[400px]">
          <AlertDialogHeader className="space-y-3">
            <AlertDialogTitle className="text-xl font-bold tracking-tight text-white text-center">Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-400 text-sm text-center">
              This action cannot be undone. This will permanently delete this mind map.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-6 flex sm:justify-center">
            <div className="flex items-center gap-1 p-1 bg-black/40 rounded-full border border-white/5 backdrop-blur-md w-full sm:w-auto">
              <AlertDialogCancel className="flex-1 sm:flex-none rounded-full text-[10px] font-extrabold px-8 h-10 uppercase tracking-widest border-transparent bg-transparent text-zinc-500 hover:text-white hover:bg-white/5 transition-all duration-300">
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteMap}
                className="flex-1 sm:flex-none rounded-full text-[10px] font-extrabold px-8 h-10 uppercase tracking-widest bg-red-500 hover:bg-red-600 text-white hover:scale-105 active:scale-95 shadow-lg shadow-red-500/20 transition-all duration-300"
              >
                Delete
              </AlertDialogAction>
            </div>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet open={!!selectedMapForPreview} onOpenChange={(open) => !open && setSelectedMapForPreview(null)}>         <SheetContent className="text-white w-full sm:max-w-md overflow-hidden flex flex-col p-0 shadow-2xl">
          {selectedMapForPreview && (
            <>
              <SheetHeader className="px-8 pt-8 pb-4 border-b border-white/5 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-violet-500/10 rounded-xl border border-violet-500/20 shadow-lg shadow-violet-500/5">
                    <Info className="h-5 w-5 text-violet-400" />
                  </div>
                  <SheetTitle className="text-2xl font-black tracking-tight text-white leading-tight flex-1">
                    {(selectedMapForPreview as any).shortTitle || selectedMapForPreview.topic}
                  </SheetTitle>
                </div>
                <SheetDescription className="text-zinc-500 text-xs font-bold uppercase tracking-[0.15em] line-clamp-2 mt-2">
                  {selectedMapForPreview.summary}
                </SheetDescription>
              </SheetHeader>

              <ScrollArea className="flex-1 min-h-0">
                <div className="p-8 space-y-8 pb-12">
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      variant="outline"
                      className={cn(
                        "h-12 rounded-2xl border-white/5 bg-white/5 hover:bg-white/10 transition-all duration-300 text-[10px] font-black uppercase tracking-widest gap-2 shadow-xl",
                        isLinkCopied ? "border-emerald-500/30 text-emerald-400 bg-emerald-500/5" : "text-zinc-400"
                      )}
                      onClick={async () => {
                        if (previewMapPublishStatus || (selectedMapForPreview as any).isPublic) {
                          await navigator.clipboard.writeText(`${window.location.origin}/canvas?publicMapId=${selectedMapForPreview.id}`);
                          setIsLinkCopied(true);
                          setTimeout(() => setIsLinkCopied(false), 2000);
                          toast({ title: "Public Link Copied", description: "Anyone with this link can view your published map." });
                          return;
                        }
                        const ok = await handleShareLink(selectedMapForPreview);
                        if (ok) {
                          setIsLinkCopied(true);
                          setTimeout(() => setIsLinkCopied(false), 2000);
                        }
                      }}
                    >
                      {isLinkCopied ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3 text-emerald-400" />}
                      {isLinkCopied ? 'Copied' : 'Share Link'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleDownloadFullData(selectedMapForPreview)}
                      disabled={isDownloadingFullData || isFullDataLoading}
                      className="h-12 rounded-2xl border-white/5 bg-white/5 hover:bg-white/10 text-[10px] font-black uppercase tracking-widest text-zinc-400 gap-2 shadow-xl"
                    >
                      {isDownloadingFullData || isFullDataLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Database className="h-3 w-3 text-blue-400" />
                      )}
                      {isDownloadingFullData ? 'Exporting...' : 'Knowledge Pack'}
                    </Button>
                  </div>

                  <div className="relative group/preview w-full aspect-video rounded-2xl overflow-hidden bg-background border border-border shadow-xl">
                    <Image
                      src={getMapCover(savedMaps.find(map => map.id === selectedMapForPreview.id)?.thumbnailUrl ?? selectedMapForPreview.thumbnailUrl)}
                      alt={selectedMapForPreview.topic}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 100vw, 400px"
                      className={cn(
                        "object-cover transition-all duration-500 ease-out group-hover/preview:scale-105",
                        (isThumbnailGenerating(selectedMapForPreview.id) || isFullDataLoading) ? "blur-md opacity-30 grayscale" : "opacity-70 group-hover/preview:opacity-100"
                      )}
                    />
                    
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                    {isThumbnailGenerating(selectedMapForPreview.id) && (
                      <div role="status" className="pointer-events-none absolute inset-x-2 bottom-3 z-10 mx-auto flex w-fit items-center gap-2 rounded-full bg-black/80 px-3 py-2 text-xs font-semibold text-violet-200">
                        <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" /> Generating thumbnail…
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center gap-3 transition-opacity md:opacity-0 md:group-hover/preview:opacity-100 md:group-focus-within/preview:opacity-100">
                      <Button
                        className="flex h-10 items-center gap-2 rounded-full bg-white px-6 text-xs font-bold uppercase tracking-wider text-black shadow-lg hover:bg-zinc-200"
                        onClick={() => handleMindMapClick(selectedMapForPreview.id)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Open Canvas
                      </Button>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label="Regenerate thumbnail"
                        disabled={isThumbnailGenerating(selectedMapForPreview.id)}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleGenerateThumbnail(selectedMapForPreview);
                        }}
                        className="h-10 w-10 rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-xl hover:bg-white/20"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="clay-inset p-4 rounded-2xl flex items-center gap-4 group/stat transition-all">
                      <div className="p-2.5 bg-purple-500/10 rounded-xl border border-purple-500/20 group-hover/stat:scale-110 transition-transform">
                        <BarChart3 className="h-4 w-4 text-purple-400" />
                      </div>
                      <div>
                        <p className="text-[8px] uppercase font-black text-purple-500 tracking-[0.2em] mb-1">Depth</p>
                        <p className="text-xs font-black text-white uppercase tracking-tight">
                          {(selectedMapForPreview as any).depth === 'low' ? 'Quick' : 
                          (selectedMapForPreview as any).depth === 'medium' ? 'Balanced' : 
                          (selectedMapForPreview as any).depth === 'deep' ? 'Detailed' : 
                          ((selectedMapForPreview as any).depth || 'Quick')}
                        </p>
                      </div>
                    </div>

                    <div className="clay-inset p-4 rounded-2xl flex items-center gap-4 group/stat transition-all">
                      <div className="p-2.5 bg-blue-500/10 rounded-xl border border-blue-500/20 group-hover/stat:scale-110 transition-transform">
                        <Zap className="h-4 w-4 text-blue-400" />
                      </div>
                      <div>
                        <p className="text-[8px] uppercase font-black text-blue-500 tracking-[0.2em] mb-1">Architecture</p>
                        <p className="text-xs font-black text-white uppercase tracking-tight">
                          {(selectedMapForPreview as any).mode || 'Single'}
                        </p>
                      </div>
                    </div>

                    <div className="clay-inset p-4 rounded-2xl flex items-center gap-4 group/stat transition-all">
                      <div className="p-2.5 bg-emerald-500/10 rounded-xl border border-emerald-500/20 group-hover/stat:scale-110 transition-transform">
                        <Binary className="h-4 w-4 text-emerald-400" />
                      </div>
                      <div>
                        <p className="text-[8px] uppercase font-black text-emerald-500 tracking-[0.2em] mb-1">Nodes</p>
                        <p className="text-xs font-black text-white family-mono">
                          {isFullDataLoading ? '--' : previewStats.totalNodes}
                        </p>
                      </div>
                    </div>

                    <div className="clay-inset p-4 rounded-2xl flex items-center gap-4 group/stat transition-all">
                      <div className="p-2.5 bg-amber-500/10 rounded-xl border border-amber-500/20 group-hover/stat:scale-110 transition-transform">
                        <Layers className="h-4 w-4 text-amber-400" />
                      </div>
                      <div>
                        <p className="text-[8px] uppercase font-black text-amber-500 tracking-[0.2em] mb-1">Pathways</p>
                        <p className="text-xs font-black text-white family-mono">
                          {isFullDataLoading ? '--' : previewStats.concepts}
                        </p>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (previewMapPublishStatus) handleUnpublish(selectedMapForPreview);
                      else handlePublish(selectedMapForPreview);
                    }}
                    disabled={isPublishingMapId === selectedMapForPreview.id || isUnpublishingMapId === selectedMapForPreview.id}
                    className={cn(
                      "w-full flex items-center justify-between p-6 rounded-[32px] border transition-all duration-500 group/publish relative overflow-hidden",
                      previewMapPublishStatus 
                        ? "bg-emerald-500/10 border-emerald-500/20 hover:bg-emerald-500/15" 
                        : "bg-purple-500/10 border-purple-500/20 hover:bg-purple-500/15"
                    )}
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent -translate-x-full group-hover/publish:translate-x-full transition-transform duration-1000" />
                    
                    <div className="flex items-center gap-4 relative z-10 text-left">
                      <div className={cn(
                        "p-2.5 rounded-xl border transition-all duration-500",
                        previewMapPublishStatus ? "bg-emerald-500/20 border-emerald-400/30" : "bg-purple-500/20 border-purple-400/30"
                      )}>
                        <Globe className={cn("h-4 w-4", previewMapPublishStatus ? "text-emerald-400" : "text-purple-400")} />
                      </div>
                      <div>
                        <p className="text-[8px] uppercase font-black tracking-widest text-zinc-500 mb-0.5">Publication Hub</p>
                        <p className={cn("text-xs font-black uppercase tracking-tight", previewMapPublishStatus ? "text-emerald-400" : "text-purple-400")}>
                          {previewMapPublishStatus ? 'Live on Community' : 'Private to Library'}
                        </p>
                      </div>
                    </div>

                    <div className="relative z-10">
                      {(isPublishingMapId === selectedMapForPreview.id || isUnpublishingMapId === selectedMapForPreview.id) ? (
                        <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                      ) : (
                        <Badge className={cn(
                          "rounded-lg border font-black text-[9px] px-4 py-1.5 shadow-sm",
                          previewMapPublishStatus ? "bg-emerald-500/20 text-emerald-400 border-emerald-400/20" : "bg-purple-500/20 text-purple-400 border-purple-400/20"
                        )}>
                          {previewMapPublishStatus ? 'UNPUBLISH' : 'PUBLISH'}
                        </Badge>
                      )}
                    </div>
                  </button>

                  <div className="space-y-5">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2.5">
                        <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
                        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {suggestedTopics.length > 0 ? 'Related Topics to Explore' : 'Example Exploration Angles'}
                        </h4>
                      </div>
                      {isSuggestingTopics && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-hidden="true" />}
                    </div>
                    
                    <div className="grid gap-3">
                      {isSuggestingTopics ? (
                        Array(3).fill(0).map((_, i) => (
                          <Skeleton key={i} className="h-16 rounded-2xl" />
                        ))
                      ) : (
                        (suggestedTopics.length > 0 ? suggestedTopics : [
                          `Technical deep dive into the underlying architecture`,
                          `Practical implementation & Professional use-cases`,
                          `Historical development & Future evolution`
                        ]).map((idea, i) => (
                          <button
                            key={i}
                            onClick={() => {
                              setSelectedIdeaForAction(idea);
                              setShowChoiceDialog(true);
                            }}
                            className="clay-btn flex items-center justify-between p-5 rounded-2xl text-left group/path"
                          >
                            <div className="flex-1 min-w-0">
                              <span className="text-xs font-black uppercase tracking-tight text-zinc-400 group-hover:text-violet-300 transition-colors leading-relaxed block">{idea}</span>
                            </div>
                            <ChevronRight className="h-4 w-4 text-zinc-700 group-hover/path:text-violet-500 group-hover/path:translate-x-1 transition-all" />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </ScrollArea>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={showChoiceDialog} onOpenChange={setShowChoiceDialog}>
         <AlertDialogContent className="z-[400] max-h-[calc(100dvh-2rem)] max-w-[min(450px,calc(100%-2rem))] overflow-y-auto overscroll-contain p-0 shadow-[0_0_50px_rgba(139,92,246,0.15)] animate-in zoom-in-95 duration-300">
          <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 via-transparent to-emerald-500/5 pointer-events-none" />

          <div className="relative space-y-4 p-4 sm:space-y-6 sm:p-8">
            <AlertDialogHeader className="space-y-4">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center shadow-xl shadow-purple-500/20 rotate-3 transition-transform duration-500">
                <Sparkles className="h-8 w-8 text-white animate-pulse" />
              </div>
              <div className="space-y-2 text-center">
                <AlertDialogTitle className="text-2xl font-black tracking-tight font-orbitron text-foreground">
                  Create Related <span className="text-accent">Map</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-muted-foreground text-sm leading-relaxed px-1 sm:px-4 [overflow-wrap:anywhere]">
                  How would you like to build the mind map for &ldquo;<span className="text-violet-300 font-semibold italic">{selectedIdeaForAction}</span>&rdquo;?
                </AlertDialogDescription>
              </div>
            </AlertDialogHeader>

            <div className="grid grid-cols-1 gap-4">
              <button
                type="button"
                onClick={() => handleRecommendationAction('background')}
                className="group relative clay-btn flex items-center gap-3 p-3 sm:gap-4 sm:p-5 rounded-2xl transition-all duration-300 text-left min-h-[72px] sm:min-h-[88px]"
              >
                <div className="relative h-12 w-12 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                  <Database className="h-6 w-6 text-accent" aria-hidden="true" />
                </div>
                <div className="flex-1">
                  <h4 className="text-sm font-bold text-foreground uppercase tracking-tight">Generate in Background</h4>
                  <p className="text-xs text-muted-foreground">Stay here; we&apos;ll notify you when it&apos;s ready.</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => handleRecommendationAction('immediate')}
                className="group relative clay-btn flex items-center gap-3 p-3 sm:gap-4 sm:p-5 rounded-2xl transition-all duration-300 text-left min-h-[72px] sm:min-h-[88px]"
              >
                <div className="relative h-12 w-12 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <ExternalLink className="h-6 w-6 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="flex-1">
                  <h4 className="text-sm font-bold text-foreground uppercase tracking-tight">Open Canvas Now</h4>
                  <p className="text-xs text-muted-foreground">Jump to the canvas and start building right away.</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </button>
            </div>

            <div className="pt-2 text-center">
              <AlertDialogCancel className="w-full h-11 rounded-xl border-white/10 bg-white/5 hover:bg-white/10 text-[10px] font-black uppercase tracking-widest text-zinc-500">
                Cancel
              </AlertDialogCancel>
            </div>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {mapForImageLab && (
        <ImageGenerationDialog
          isOpen={isImageLabOpen}
          onClose={() => {
            setIsImageLabOpen(false);
            setMapForImageLab(null);
          }}
          onGenerate={handleRegenerateImageWithSettings}
          target="thumbnail"
          nodeName={mapForImageLab.topic}
          nodeDescription={`Updating thumbnail for your mind map: ${mapForImageLab.topic}`}
          initialPrompt={buildLibraryCoverPrompt(mapForImageLab.topic)}
          onEnhancePrompt={handleEnhancePrompt}
          isEnhancing={isEnhancingPrompt}
        />
      )}

      <FAQSection
        title="Library FAQ"
        subtitle="Manage, organize, and share your saved mind maps."
        items={LIBRARY_FAQS}
        showSearch={true}
      />
    </TooltipProvider>
  );
}
