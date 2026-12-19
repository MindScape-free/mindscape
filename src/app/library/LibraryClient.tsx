'use client';

import Link from 'next/link';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';

import { useState, useMemo, useEffect, useCallback, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { ghostGetMapCount } from '@/lib/ghost-storage';
import { GUEST_MAPS_IMPORTED } from '@/lib/guest-map-import';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { LogIn, Search, Share2, Trash2, Loader2, Clock, Rocket, Info, ExternalLink, ChevronRight, Sparkles, Check, Database, Plus, Globe, BarChart3, Binary, Layers, Image as ImageIcon, MoreVertical, EyeOff } from 'lucide-react';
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
import { generateMindMapAction } from '@/app/actions';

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
import { useXP } from '@/contexts/xp-context';
import {
  categorizeMindMapAction,
  suggestRelatedTopicsAction,
  publishMindMapAction,
  removeFromCommunityAction,
} from '@/app/actions/community';
import { enhanceImagePromptAction } from '@/app/actions';
import { buildLibraryCoverPrompt, DEFAULT_MAP_COVER, generateStudioImage, getMapCover, type ImageRenderSettings } from '@/lib/image-studio-client';
import { coverJobKey, finishCoverJob, LIBRARY_COVER_SAVED, startCoverJob, useCoverJobs } from '@/lib/image-studio-jobs';
import { Zap, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { collectDatabasePages } from '@/lib/database-pages';
import { getLibraryLoadFailure } from '@/lib/library-load-failure';
import { mapMindMapRow } from '@/lib/map-mappers';
import { FAQSection } from '@/components/faq-section';
import { LIBRARY_FAQS } from '@/data/faq';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DepthBadge } from '@/components/mind-map/depth-badge';
import { SourceBadge } from '@/components/mind-map/source-badge';
import { ImageGenerationDialog, ImageSettings } from '@/components/mind-map/image-generation-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';

function DashboardLoadingSkeleton() {
  return (
    <div className="container mx-auto p-4 sm:p-8">
      <div className="text-center mb-12">
        <Skeleton className="h-10 w-1/2 mx-auto mb-4" />
        <Skeleton className="h-5 w-3/4 mx-auto" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
        {[...Array(8)].map((_, i) => (
          <Skeleton key={i} className="h-64 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

type SavedMindMap = GenerateMindMapOutput & {
  id: string;
  createdAt: string | number | Date;
  updatedAt: string | number | Date;
  summary: string;
  thumbnailUrl?: string;
  thumbnailPrompt?: string;
  isSubMap?: boolean;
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
  const router = useRouter();
  const { user, isUserLoading, supabase } = useAuth();
  const { toast } = useToast();
  const { config, refreshBalance } = useAIConfig();
  const { awardXP } = useXP();
  const { saveMap: persistMindMap } = useMindMapPersistence();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SortOption>('recent');
  const [mapToDelete, setMapToDelete] = useState<string | null>(null);
  const [deletingMapIds, setDeletingMapIds] = useState<Set<string>>(new Set());
  const [selectedMapForPreview, setSelectedMapForPreview] = useState<SavedMindMap | null>(null);
  const [suggestedTopics, setSuggestedTopics] = useState<string[]>([]);
  const [isSuggestingTopics, setIsSuggestingTopics] = useState(false);
  const [, setSuggestedQuestions] = useState<string[]>([]);
  const [, setIsSuggestingQuestions] = useState(false);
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

  const openPreviewSheet = useCallback((map: SavedMindMap) => {
    const sanitized = sanitizeMapForState(map);
    setSelectedMapForPreview(sanitized);
    setPreviewMapPublishStatus((sanitized as any).isPublic ?? false);
    setSuggestedTopics([]);
    setIsSuggestingTopics(true);
    setSuggestedQuestions([]);
    setIsSuggestingQuestions(true);
    setSelectedMapFullData(null);
    setIsFullDataLoading(true);
  }, [sanitizeMapForState]);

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

      import('@/app/actions').then(async ({ generateRelatedQuestionsAction }) => {
        try {
          const res = await generateRelatedQuestionsAction({
            topic: selectedMapForPreview.topic,
            pdfContext: selectedMapForPreview.summary
          }, {
            provider: config.provider,
            userId: user?.id
          });
          if (isMounted && res.data?.questions) setSuggestedQuestions(res.data.questions.slice(0, 3));
          if (isMounted) {
            setIsSuggestingQuestions(false);
            refreshBalance();
          }
        } catch {
          if (isMounted) setIsSuggestingQuestions(false);
        }
      });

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

      setSavedMaps(prev => prev.map(m =>
        m.id === map.id ? { ...m, isPublic: true, publicCategories: categories } : m
      ));

      if (selectedMapForPreview && selectedMapForPreview.id === map.id) {
        setPreviewMapPublishStatus(true);
        setSelectedMapForPreview(prev => prev ? ({ ...prev, isPublic: true, publicCategories: categories } as any) : null);
      }

      awardXP('MAP_PUBLISHED', { topic: map.topic }).catch((err) => console.error("[XP] Failed:", err));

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

      setSavedMaps(prev => prev.map(m =>
        m.id === map.id ? { ...m, isPublic: false } : m
      ));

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

      const sharedData = {
        content: fullData.content || {},
        id: shareId,
        original_map_id: map.id,
        original_author_id: user.id,
        is_shared: true,
        shared_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const { error: shareErr } = await supabase
        .from('shared_mindmaps')
        .upsert(sharedData, { onConflict: 'id' });

      if (shareErr) throw shareErr;

      setSavedMaps(prev => prev.map(m => m.id === map.id ? { ...m, isShared: true } : m));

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

  const [savedMaps, setSavedMaps] = useState<any[]>([]);
  const [isMindMapsLoading, setIsMindMapsLoading] = useState(true);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [libraryReload, setLibraryReload] = useState(0);
  const libraryUserId = user?.id;

  useEffect(() => {
    if (!libraryUserId || !supabase) return;
    const sb = supabase;
    const ownerId = libraryUserId;
    let request: AbortController | undefined;
    async function fetchMaps() {
      request?.abort();
      const currentRequest = new AbortController();
      request = currentRequest;
      setMapLoadError(null);
      const deadline = AbortSignal.timeout(15000);
      const signal = AbortSignal.any([currentRequest.signal, deadline]);
      try {
        const data = await collectDatabasePages((offset, size) =>
          sb.from('mindmaps')
            .select('id, user_id, topic, summary, mode, depth, is_public, is_sub_map, parent_map_id, source_file_type, thumbnail_url, created_at, updated_at, saved_title:content->>shortTitle, legacy_parent:content->>parentMapId, legacy_thumbnail:content->>thumbnailUrl', { count: offset === 0 ? 'exact' : undefined })
            .eq('user_id', ownerId)
            .is('parent_map_id', null)
            .or('is_sub_map.is.null,is_sub_map.eq.false')
            .order('id', { ascending: true })
            .range(offset, offset + size - 1)
            .abortSignal(signal),
          100, signal,
        );
        if (currentRequest.signal.aborted) return;
        setSavedMaps(data.filter(row => !row.legacy_parent).map(row => mapMindMapRow({
          ...row, short_title: row.saved_title, thumbnail_url: row.thumbnail_url || row.legacy_thumbnail,
        })));
      } catch (error) {
        const failure = getLibraryLoadFailure(error, currentRequest.signal, deadline);
        if (failure) setMapLoadError(failure);
      } finally {
        if (!currentRequest.signal.aborted) setIsMindMapsLoading(false);
      }
    }
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setSavedMaps([]);
      setIsMindMapsLoading(true);
      void fetchMaps();
    });
    window.addEventListener(GUEST_MAPS_IMPORTED, fetchMaps);
    function onCoverSaved(event: Event) {
      const { ownerId: eventOwnerId, mapId, imageUrl } = (event as CustomEvent<{ ownerId: string; mapId: string; imageUrl: string }>).detail;
      if (eventOwnerId !== ownerId) return;
      setSavedMaps(prev => prev.map(map => map.id === mapId ? { ...map, thumbnailUrl: imageUrl } : map));
      setSelectedMapForPreview(prev => prev?.id === mapId ? { ...prev, thumbnailUrl: imageUrl } : prev);
      void fetchMaps();
    }
    window.addEventListener(LIBRARY_COVER_SAVED, onCoverSaved);
    return () => {
      active = false;
      request?.abort();
      window.removeEventListener(GUEST_MAPS_IMPORTED, fetchMaps);
      window.removeEventListener(LIBRARY_COVER_SAVED, onCoverSaved);
    };
  }, [libraryUserId, supabase, libraryReload]);

  const filteredAndSortedMaps = useMemo(() => {
    let maps = (savedMaps || []).filter(map => {
      if (map.isSubMap === true) return false;
      if ((map as any).parentMapId) return false;
      return true;
    });

    if (searchQuery) {
      maps = maps.filter((map) => map.topic.toLowerCase().includes(searchQuery.toLowerCase()));
    }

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

    return maps
      .filter(map => !deletingMapIds.has(map.id))
      .map(({ nodes, edges, subTopics, ...meta }: any) => meta);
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
        await persistMapThumbnail(mapId, image.imageUrl, (map as SavedMindMap & { isPublic?: boolean }).isPublic);
        window.dispatchEvent(new CustomEvent(LIBRARY_COVER_SAVED, { detail: { ownerId, mapId, imageUrl: image.imageUrl } }));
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

      setSavedMaps(prev => prev.filter(m => m.id !== idToRemove));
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

  if (isUserLoading) {
    return <DashboardLoadingSkeleton />;
  }

  if (!user) {
    return <NotLoggedIn />;
  }

  return (
    <TooltipProvider delayDuration={0}>
      <div className="min-h-screen bg-background text-foreground">
        <div className="relative overflow-hidden pt-20 sm:pt-24 pb-12 sm:pb-16">
          <div className="container mx-auto px-4 relative z-10 text-center">
            <Badge variant="outline" className="mb-4 border-primary/30 bg-primary/10 text-accent gap-1.5 py-1 px-3">
              <Database className="h-3 w-3" aria-hidden="true" />
              Personal Library
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-2">Your Saved Mind Maps</h1>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto">
              Find, organize, export, and share your mind maps.
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col md:flex-row gap-4 mb-10 items-stretch md:items-center justify-between">
            <div className="relative w-full md:max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <label htmlFor="library-search" className="sr-only">Search your mind maps</label>
              <input
                id="library-search"
                type="text"
                placeholder="Search your mind maps..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full flex pl-10 pr-4 h-11 rounded-full clay-field text-foreground placeholder:text-muted-foreground font-medium"
              />
            </div>

            <div className="flex items-center gap-3 w-full md:w-auto">
              <Select value={sortOption} onValueChange={(value) => setSortOption(value as SortOption)}>
                <SelectTrigger aria-label="Sort saved mind maps" className="w-full sm:w-[180px] h-11 rounded-full clay-btn transition-all">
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
            </div>
          </div>

          {mapLoadError && (
            <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {mapLoadError}
              <Button variant="outline" size="sm" onClick={() => setLibraryReload(value => value + 1)}>Retry</Button>
            </div>
          )}

          {isMindMapsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 auto-rows-[300px]" role="status" aria-label="Loading saved mind maps">
              {[...Array(4)].map((_, i) => (
                <Skeleton key={i} className="h-full rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 auto-rows-[300px]">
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
                    className="group relative cursor-pointer rounded-2xl clay-card p-6 flex flex-col h-full w-full overflow-hidden border-dashed border-white/20 transition-all duration-300 hover:border-primary/50 items-center justify-center text-center"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform duration-300">
                      <Plus className="w-8 h-8 text-accent" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-bold text-xl text-foreground font-orbitron tracking-tight">Create New</h2>
                      <p className="text-xs text-muted-foreground font-medium">Start a new mind map</p>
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
                      <div className="group relative rounded-2xl clay-card p-4 flex flex-col h-full w-full overflow-hidden transition-all duration-300 hover:border-primary/40">
                        <div className="w-full aspect-video relative mb-4 overflow-hidden rounded-xl bg-background group/image shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMindMapClick(mapId)}
                            aria-label={`Open ${map.topic} mind map`}
                            className="block w-full h-full relative text-left"
                          >
                            <Image
                              src={thumbSrc}
                              alt={isPlaceholder ? "" : map.topic}
                              fill
                              unoptimized
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                              className={cn(
                                "object-cover transition-all duration-500 group-hover:scale-105",
                                (isThumbnailGenerating(map.id) || imageErrorMapIds.has(map.id)) && "opacity-40 grayscale blur-[2px]"
                              )}
                              onError={() => setImageErrorMapIds(prev => new Set(prev).add(map.id))}
                            />
                            {isPlaceholder && (
                              <span className="absolute inset-x-2 bottom-2 z-10 mx-auto w-fit rounded-full bg-background/90 px-2 py-1 text-xs text-muted-foreground">
                                No cover image yet
                              </span>
                            )}
                          </button>

                          {isThumbnailGenerating(map.id) && (
                            <div role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/50 z-30">
                              <Loader2 className="h-7 w-7 text-accent motion-safe:animate-spin mb-2" aria-hidden="true" />
                              <p className="text-[11px] font-bold uppercase tracking-wider text-violet-200">Generating thumbnail…</p>
                            </div>
                          )}

                          {!isThumbnailGenerating(map.id) && imageErrorMapIds.has(map.id) && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/85 z-30 p-4 text-center">
                              <AlertCircle className="h-6 w-6 text-muted-foreground mb-2" aria-hidden="true" />
                              <p className="text-[11px] font-semibold text-muted-foreground mb-3">Preview unavailable</p>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMapForImageLab(map);
                                  setIsImageLabOpen(true);
                                }}
                                className="h-8 rounded-full px-4 text-xs"
                              >
                                <Sparkles className="h-3 w-3 mr-1.5" aria-hidden="true" />
                                Create Image
                              </Button>
                            </div>
                          )}

                          <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-transparent to-transparent opacity-60 pointer-events-none" />
                          <div className="absolute top-2 left-2 right-2 z-10 grid grid-cols-3 items-center pointer-events-none">
                            <div className="flex justify-start">
                              <DepthBadge depth={(map as any).depth} />
                            </div>
                            <div className="flex justify-center">
                              {(map as any).isPublic && (
                                <Badge
                                  variant="outline"
                                  className="bg-background/80 text-accent border-primary/40 backdrop-blur-md text-[10px] uppercase font-bold tracking-wider gap-1 px-2 h-5"
                                >
                                  <Globe className="h-2.5 w-2.5" aria-hidden="true" />
                                  PUBLIC
                                </Badge>
                              )}
                            </div>
                            <div className="flex justify-end">
                              <SourceBadge
                                type={(map as any).mode === 'multi' ? 'multi' : ((map as any).sourceFileType || (map as any).sourceType || 'text')}
                                sourceFileContent={(map as any).sourceFileContent}
                              />
                            </div>
                          </div>

                          <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover/image:opacity-100 transition-opacity duration-200 pointer-events-none">
                            <span className="clay-btn rounded-full text-foreground text-xs h-9 px-5 font-bold uppercase tracking-wider flex items-center gap-2">
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              Open Map
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleMindMapClick(mapId)}
                          className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                        >
                          <TextOverflowTooltip
                            as="h3"
                            text={(map as any).shortTitle || map.topic}
                            className="font-bold text-base sm:text-lg text-foreground mb-2 line-clamp-2 group-hover:text-accent transition-colors font-orbitron tracking-tight pb-1 leading-snug"
                          />
                        </button>

                        <div className="flex items-center justify-between mt-auto pt-2 border-t border-border">
                          {updatedAt && (
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {formatShortDistanceToNow(updatedAt)}
                            </p>
                          )}

                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Quick details for ${map.topic}`}
                                  className="h-9 w-9 rounded-full text-muted-foreground hover:text-accent hover:bg-primary/10 transition-colors"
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
                                  className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground hover:bg-white/10 transition-colors"
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>                               <DropdownMenuContent align="end" className="w-48 p-1 z-50">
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
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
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
                      src={getMapCover(selectedMapForPreview.thumbnailUrl)}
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
                          <div key={i} className="h-16 rounded-2xl bg-white/[0.02] border border-white/5 animate-pulse" />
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
