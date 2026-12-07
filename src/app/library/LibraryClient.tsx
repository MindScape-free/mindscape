'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { LogIn, Search, Share2, Trash2, Loader2, Clock, Rocket, Info, ExternalLink, ChevronRight, Sparkles, Check, Database, Plus, Globe, BarChart3, Binary, Layers, Image as ImageIcon, MoreVertical, EyeOff } from 'lucide-react';
import {
  DropdownMenu,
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
import { mapMindMapRow } from '@/lib/map-mappers';
import { enhanceImagePromptAction, generateThumbnailAction } from '@/app/actions';
import { Zap, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FAQSection } from '@/components/faq-section';
import { LIBRARY_FAQS } from '@/data/faq';
import { downloadKnowledgePack, getKnowledgePackStats } from '@/lib/knowledge-pack-pdf';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DepthBadge } from '@/components/mind-map/depth-badge';
import { SourceBadge } from '@/components/mind-map/source-badge';
import { ImageGenerationDialog, ImageSettings } from '@/components/mind-map/image-generation-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useMindMapPersistence } from '@/hooks/use-mind-map-persistence';

function buildThumbnailPrompt(topic: string): string {
  const t = topic.toLowerCase();
  
  if (/\b(einstein|newton|tesla|darwin|freud|curie|hawking|turing|jobs|gates|musk|gandhi|lincoln|napoleon|aristotle|plato|socrates|shakespeare|beethoven|picasso|van gogh|obama|zuckerberg|lovelace|feynman|galileo|torvalds)\b/i.test(t) ||
      /\b(scientist|mathematician|philosopher|artist|founder|engineer|architect|designer|leader|inventor|expert|author|figure)\b/i.test(t)) {
    return `Cinematic portrait of ${topic} in their natural environment, dramatic Rembrandt lighting, deep shadows and warm highlights, sharp focus on face and hands, environment tells their story, 8k resolution, photorealistic, rich texture and detail, museum-quality composition`;
  }
  
  if (/\b(ai|artificial intelligence|machine learning|deep learning|neural network|neural|llm|transformer|gpt|large language model|computer vision|nlp)\b/i.test(t)) {
    return `Inside a vast digital dimension, a luminous neural network with interconnected glowing nodes and synapses pulses with electric blue and purple light, cascading streams of data flow like waterfalls through transparent layers, a human brain silhouette merges with circuit patterns, volumetric god rays pierce through the digital void, cinematic wide shot, 8k, sharp focus, no text`;
  }
  
  if (/\b(programming|software|code|coding|algorithm|javascript|python|react|typescript|linux|api|framework|docker|kubernetes|git|database|sql)\b/i.test(t)) {
    return `Looking through a transparent holographic interface displaying ${topic}, lines of glowing code cascade down a dark screen with syntax highlighting in green and blue, mechanical keyboard in soft focus foreground, warm ambient backlight from multiple monitors, cyberpunk-inspired desk setup, volumetric rim lighting, cinematic close-up, 8k, sharp focus, no text`;
  }
  
  if (/\b(quantum|computing|computer|data|cloud|cybersecurity|blockchain|crypto|devops|digital)\b/i.test(t)) {
    return `Futuristic visualization of ${topic} inside a glowing digital matrix, intricate geometric patterns and data streams flow through a dark indigo space, holographic projections hover above polished metal surfaces, cold blue and purple neon lighting, reflective chrome accents, volumetric light beams, cinematic wide shot, 8k, sharp focus, no text`;
  }
  
  if (/\b(physics|astronomy|cosmology|astrophysics|space|relativity|quantum|gravity|black hole|galaxy|star|planet|universe|big bang|string theory|dark matter|dark energy)\b/i.test(t)) {
    return `Breathtaking cosmic scene depicting ${topic}, a swirling galaxy of stars and nebula gases in deep indigo and violet, gravitational lensing warps the fabric of spacetime around a distant black hole, distant galaxies dot the cosmic background, ethereal volumetric starlight illumination, Hubble Space Telescope ultra-wide perspective, 8k, sharp focus, no text`;
  }
  
  if (/\b(biology|genetics|evolution|dna|cell|molecular|biochemistry|neuroscience|brain|ecology|organism|species|anatomy|physiology|microbiology)\b/i.test(t)) {
    return `Magnified view of ${topic} at cellular or microscopic level, intricate biological structures in vivid natural colors, translucent membranes and organic textures glow with bioluminescent light, soft diffused scientific lighting, macro extreme close-up perspective, National Geographic scientific photography style, 8k, ultra-detailed, sharp focus, no text`;
  }
  
  if (/\b(chemistry|chemical|element|molecule|compound|reaction|periodic|biochemistry|organic chemistry|acid|base|pH|catalyst)\b/i.test(t)) {
    return `A dramatic laboratory scene showing ${topic}, glowing chemical solutions in pristine glass beakers and flasks, colorful molecular structures float in mid-air above the experiment, steam and vapor catch the light, bright clean studio lighting from above, macro flat lay perspective on a reflective white surface, 8k, sharp focus, National Geographic quality, no text`;
  }
  
  if (/\b(mathematics|math|calculus|algebra|geometry|trigonometry|statistics|probability|equation|theorem|fractal|algorithm|number)\b/i.test(t)) {
    return `Elegant visualization of ${topic}, intricate fractal patterns and geometric shapes in gold and deep blue, mathematical equations glow like constellations in a dark academic space, a chalkboard with elegant handwritten formulas fades into the background, warm dramatic library lighting from a single source, cinematic wide shot, 8k, sharp focus, no text`;
  }
  
  if (/\b(history|ancient|roman|greek|egypt|medieval|renaissance|empire|civilization|war|revolution|colonial|prehistoric|dynasty)\b/i.test(t)) {
    return `Cinematic historical reenactment scene of ${topic}, authentic period-accurate architecture and artifacts dominate the frame, figures in traditional clothing engage in daily life, warm golden hour sunlight casts long dramatic shadows across ancient stone, dust particles float in the warm air, film grain texture adds authenticity, wide cinematic angle, 8k, sharp focus, no text`;
  }
  
  if (/\b(philosophy|literature|poetry|existential|ethics|logic|consciousness|mind|knowledge|truth|reality|metaphysics)\b/i.test(t)) {
    return `A contemplative scene representing ${topic}, an ancient library with towering shelves of leather-bound books, shafts of warm dusty light pierce through tall arched windows, a single open book rests on a wooden desk with handwritten margin notes, pensive quiet atmosphere, warm amber natural lighting, cinematic medium shot, 8k, sharp focus, no text`;
  }
  
  if (/\b(music|art|painting|sculpture|dance|theater|film|photography|design|fashion|architecture|musical|symphony|orchestra|canvas)\b/i.test(t)) {
    return `Artistic interpretation of ${topic}, a masterfully lit studio or performance space, rich textures and materials in the frame — canvas, wood, fabric, or instrument surfaces, dramatic chiaroscuro lighting creates depth and emotion, hand-crafted aesthetic with visible texture, warm natural side lighting, cinematic close-up, 8k, sharp focus, gallery-quality composition, no text`;
  }
  
  if (/\b(business|strategy|marketing|finance|economy|startup|growth|productivity|leadership|management|success|money|market|trade|investment|entrepreneur|corporate)\b/i.test(t)) {
    return `A sophisticated executive scene representing ${topic}, polished glass and steel corporate environment with warm amber accent lighting, elegant data visualizations float above a minimalist wooden desk, rich mahogany and leather textures, soft natural light through floor-to-ceiling windows combined with premium warm studio lighting, cinematic medium shot, 8k, sharp focus, no text`;
  }
  
  if (/\b(nature|forest|ocean|mountain|river|lake|desert|rainforest|coral|ecosystem|wildlife|conservation|climate|weather|environment)\b/i.test(t)) {
    return `Breathtaking natural landscape showcasing ${topic}, pristine wilderness with incredible detail from foreground foliage to distant horizon, golden hours lighting paints the scene in warm amber and soft purple hues, atmospheric haze adds depth, mist rises from the landscape, National Geographic award-winning nature photography, ultra-wide angle, 8k, sharp focus, no text`;
  }
  
  if (/\b(health|medicine|medical|disease|treatment|surgery|diagnosis|therapy|wellness|nutrition|fitness|anatomy|clinical|hospital|drug|vaccine)\b/i.test(t)) {
    return `State-of-the-art medical scene representing ${topic}, pristine white clinical environment with soft blue accent lighting, advanced medical technology and holographic diagnostic displays float in the sterile air, anatomical cross-sections glow with translucent color, clean bright diffused overhead lighting, cinematic medium shot, 8k, sharp focus, ultra-detailed, no text`;
  }

  return `Cinematic educational documentary scene representing "${topic}", a detailed and richly textured environment with visual elements that directly relate to the subject, dramatic professional lighting creates depth and atmosphere, warm amber and cool teal color grading, foreground subject in sharp focus with beautiful background bokeh, 8k resolution, National Geographic quality photography, sharp focus, no text, no watermarks`;
}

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

function NotLoggedIn() {
  const handleLoginClick = () => {
    window.dispatchEvent(new CustomEvent('mindscape:trigger-login'));
  };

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
          onClick={handleLoginClick}
        >
          Sign In to MindScape
        </Button>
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
  const persistenceOptions = useMemo(() => ({
    userApiKey: config.pollinationsApiKey,
    preferredModel: config.pollinationsModel,
  }), [config.pollinationsApiKey, config.pollinationsModel]);

  const { saveMap: persistMindMap } = useMindMapPersistence(persistenceOptions);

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
  const [regeneratingMapIds, setRegeneratingMapIds] = useState<Set<string>>(new Set());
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
    return () => { isMounted = false; };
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

      const rawContent = ((map as any).content || {}) as Record<string, any>;
      const {
        sourceFileContent: _sfc,
        originalPdfFileContent: _opfc,
        sourceFile2Content: _sf2c,
        originalPdf2FileContent: _opf2c,
        ...cleanContent
      } = rawContent;

      const authorName = user?.displayName || (user as any)?.user_metadata?.full_name || user?.email?.split('@')[0] || 'MindScaper';
      const authorAvatar = user?.photoURL || (user as any)?.user_metadata?.avatar_url || '';

      const sanitizedContent = {
        ...cleanContent,
        thumbnailUrl: (map as any).thumbnailUrl || cleanContent.thumbnailUrl || null,
        shortTitle: (map as any).shortTitle || cleanContent.shortTitle || map.topic,
        depth: (map as any).depth || cleanContent.depth || 'medium',
        mode: (map as any).mode || cleanContent.mode || 'single',
        authorAvatar,
      };

      const publicData = {
        topic: map.topic,
        summary: map.summary,
        content: sanitizedContent,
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

    if ((map as any).isShared) {
      const shareUrl = `${window.location.origin}/canvas?mapId=share_${map.id}`;
      await navigator.clipboard.writeText(shareUrl);
      setIsCopiedMapId(map.id);
      setTimeout(() => setIsCopiedMapId(null), 2000);
      toast({ title: 'Link Copied', description: 'Anyone with this link can view your map.' });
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
      await navigator.clipboard.writeText(shareUrl);

      setIsCopiedMapId(map.id);
      setTimeout(() => setIsCopiedMapId(null), 2000);
      toast({ title: 'Sharing Enabled!', description: 'Unlisted link copied to clipboard. Share it with anyone!' });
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

  useEffect(() => {
    const currentUser = user;
    const currentSupabase = supabase;
    if (!currentUser || !currentSupabase) return;
    const sb = currentSupabase;
    const u = currentUser;
    async function fetchMaps() {
      const { data, error } = await sb
        .from('mindmaps')
        .select('*')
        .eq('user_id', u.id)
        .is('parent_map_id', null)
        .order('updated_at', { ascending: false })
        .limit(50);

      if (error) {
        console.error('Failed to fetch library mindmaps:', error);
        setIsMindMapsLoading(false);
        return;
      }

      const normalizedMaps = (data || []).map((m: any) => ({
        ...m,
        ...(mapMindMapRow(m) || {}),
        isPublic: Boolean(m.is_public),
      }));
      setSavedMaps(normalizedMaps);
      setIsMindMapsLoading(false);
    }
    fetchMaps();
  }, [user, supabase]);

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
    const finalMapId = mapId.startsWith('share_') || mapId.startsWith('public_') ? mapId : mapId;
    router.push(`/canvas?mapId=${finalMapId}`);
  };

  const persistMapThumbnail = async (mapId: string, finalImageUrl: string, isPublic?: boolean) => {
    if (!supabase || !user) return;
    const nowIso = new Date().toISOString();
    const { error: thumbErr } = await supabase
      .from('mindmaps')
      .update({
        thumbnail_url: finalImageUrl,
        updated_at: nowIso,
      })
      .eq('id', mapId)
      .eq('user_id', user.id);

    if (thumbErr) throw thumbErr;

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

  const handleGenerateThumbnail = async (mapToUpdate: SavedMindMap) => {
    if (!user || regeneratingMapIds.has(mapToUpdate.id)) return;

    const mapId = mapToUpdate.id;
    setRegeneratingMapIds(prev => new Set(prev).add(mapId));
    setImageErrorMapIds(prev => {
      const next = new Set(prev);
      next.delete(mapId);
      return next;
    });

    toast({
      title: 'Generating AI Thumbnail...',
      description: `Creating topic-specific thumbnail for ${mapToUpdate.topic}`,
    });

    try {
      const { imageUrl, error } = await generateThumbnailAction({
        topic: mapToUpdate.topic,
        context: mapToUpdate.summary,
        width: 512,
        height: 288,
      }, {
        userId: user.id,
      });

      if (error || !imageUrl) {
        throw new Error(error || 'Thumbnail generation returned no image');
      }

      const finalImageUrl = imageUrl;

      await persistMapThumbnail(mapId, finalImageUrl, (mapToUpdate as any).isPublic);

      if (selectedMapForPreview?.id === mapId) {
        setSelectedMapForPreview(prev => prev ? ({ ...prev, thumbnailUrl: finalImageUrl }) : null);
      }
      setSavedMaps(prev => prev.map(m => m.id === mapId ? { ...m, thumbnailUrl: finalImageUrl } : m));

      toast({
        title: "Thumbnail Updated!",
        description: "Your AI-crafted topic-specific thumbnail is ready.",
      });
    } catch (err: any) {
      setImageErrorMapIds(prev => new Set(prev).add(mapId));
      toast({
        variant: "destructive",
        title: "Generation Failed",
        description: err.message || "Failed to generate thumbnail."
      });
    } finally {
      setRegeneratingMapIds(prev => {
        const next = new Set(prev);
        next.delete(mapId);
        return next;
      });
    }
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

  const handleRegenerateImageWithSettings = async (settings: ImageSettings) => {
    if (!user || !mapForImageLab || regeneratingMapIds.has(mapForImageLab.id)) return;

    const mapId = mapForImageLab.id;
    setRegeneratingMapIds(prev => new Set(prev).add(mapId));
    setImageErrorMapIds(prev => {
      const next = new Set(prev);
      next.delete(mapId);
      return next;
    });

    try {
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: settings.enhancedPrompt,
          model: settings.model,
          style: settings.style,
          composition: settings.composition,
          mood: settings.mood,
          colorPalette: settings.colorPalette,
          lighting: settings.lighting,
          width: settings.width,
          height: settings.height,
          userId: user.id,
          userApiKey: config.pollinationsApiKey
        })
      });

      if (!response.ok) {
        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const errorData = await response.json();
          throw new Error(errorData.error || `Generation failed: ${response.status}`);
        } else {
          const errorText = await response.text();
          console.error('Non-JSON error response:', errorText.substring(0, 200));
          throw new Error(`Image generation failed (HTTP ${response.status}). Please try again.`);
        }
      }

      const data = await response.json();
      const finalImageUrl = data.imageUrl;

      await persistMapThumbnail(mapId, finalImageUrl, (mapForImageLab as any).isPublic);

      if (selectedMapForPreview?.id === mapId) {
        setSelectedMapForPreview(prev => prev ? ({ ...prev, thumbnailUrl: finalImageUrl }) : null);
      }
      setSavedMaps(prev => prev.map(m => m.id === mapId ? { ...m, thumbnailUrl: finalImageUrl } : m));

      toast({
        title: "Thumbnail Updated!",
        description: "Your new AI-crafted thumbnail is ready.",
      });
    } catch (err: any) {
      console.error("Regeneration failed:", err);
      setImageErrorMapIds(prev => new Set(prev).add(mapId));
      
      const isRateLimit = err.message.includes('429') || err.message.toLowerCase().includes('rate limit');
      
      toast({
        variant: "destructive",
        title: isRateLimit ? "Provider Busy" : "Regeneration Failed",
        description: isRateLimit 
          ? "The AI image provider is currently rate-limiting requests. Please wait about 60 seconds and try again."
          : (err.message || "Failed to regenerate thumbnail.")
      });
    } finally {
      setRegeneratingMapIds(prev => {
        const next = new Set(prev);
        next.delete(mapId);
        return next;
      });
      setIsImageLabOpen(false);
      setMapForImageLab(null);
    }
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
                  const thumbSrc = map.thumbnailUrl || `https://gen.pollinations.ai/image/${encodeURIComponent(buildThumbnailPrompt(map.topic))}?width=512&height=288&nologo=true&private=true&model=flux&enhance=false`;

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
                              alt={map.topic}
                              fill
                              unoptimized
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                              className={cn(
                                "object-cover transition-all duration-500 group-hover:scale-105",
                                (regeneratingMapIds.has(map.id) || imageErrorMapIds.has(map.id)) && "opacity-40 grayscale blur-[2px]"
                              )}
                              onError={() => setImageErrorMapIds(prev => new Set(prev).add(map.id))}
                            />
                          </button>

                          {regeneratingMapIds.has(map.id) && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm z-30">
                              <Loader2 className="h-7 w-7 text-accent animate-spin mb-2" aria-hidden="true" />
                              <p className="text-[11px] font-bold uppercase tracking-wider text-violet-200">Generating...</p>
                            </div>
                          )}

                          {!regeneratingMapIds.has(map.id) && imageErrorMapIds.has(map.id) && (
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

                            <DropdownMenu>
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
                                  disabled={regeneratingMapIds.has(map.id)}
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
                            </DropdownMenu>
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
                      src={selectedMapForPreview.thumbnailUrl || `https://gen.pollinations.ai/image/${encodeURIComponent(buildThumbnailPrompt(selectedMapForPreview.topic))}?width=512&height=288&nologo=true&private=true&model=flux&enhance=false`}
                      alt={selectedMapForPreview.topic}
                      fill
                      unoptimized
                      sizes="(max-width: 640px) 100vw, 400px"
                      className={cn(
                        "object-cover transition-all duration-500 ease-out group-hover/preview:scale-105",
                        (regeneratingMapIds.has(selectedMapForPreview.id) || isFullDataLoading) ? "blur-md opacity-30 grayscale" : "opacity-70 group-hover/preview:opacity-100"
                      )}
                    />
                    
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

                    {regeneratingMapIds.has(selectedMapForPreview.id) ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm">
                        <Loader2 className="h-8 w-8 text-accent animate-spin mb-2" aria-hidden="true" />
                        <p className="text-xs font-bold uppercase tracking-wider text-violet-200">Generating thumbnail...</p>
                      </div>
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center gap-3 opacity-0 group-hover/preview:opacity-100 transition-all duration-300">
                        <Button
                          className="rounded-full bg-white text-black hover:bg-zinc-200 text-xs h-10 px-6 font-bold uppercase tracking-wider shadow-lg flex items-center gap-2"
                          onClick={() => handleMindMapClick(selectedMapForPreview.id)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Open Canvas
                        </Button>
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label="Regenerate thumbnail"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGenerateThumbnail(selectedMapForPreview);
                          }}
                          className="rounded-full h-10 w-10 bg-black/60 backdrop-blur-xl border border-white/20 hover:bg-white/20 text-white"
                        >
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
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
                          Related Topics to Explore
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
         <AlertDialogContent className="z-[400] sm:max-w-[450px] p-0 overflow-hidden shadow-[0_0_50px_rgba(139,92,246,0.15)] animate-in zoom-in-95 duration-300">
          <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 via-transparent to-emerald-500/5 pointer-events-none" />

          <div className="relative p-8 space-y-6">
            <AlertDialogHeader className="space-y-4">
              <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center shadow-xl shadow-purple-500/20 rotate-3 transition-transform duration-500">
                <Sparkles className="h-8 w-8 text-white animate-pulse" />
              </div>
              <div className="space-y-2 text-center">
                <AlertDialogTitle className="text-2xl font-black tracking-tight font-orbitron text-foreground">
                  Create Related <span className="text-accent">Map</span>
                </AlertDialogTitle>
                <AlertDialogDescription className="text-muted-foreground text-sm leading-relaxed px-4">
                  How would you like to build the mind map for &ldquo;<span className="text-violet-300 font-semibold italic">{selectedIdeaForAction}</span>&rdquo;?
                </AlertDialogDescription>
              </div>
            </AlertDialogHeader>

            <div className="grid grid-cols-1 gap-4">
              <button
                type="button"
                onClick={() => handleRecommendationAction('background')}
                className="group relative clay-btn flex items-center gap-4 p-5 rounded-2xl transition-all duration-300 text-left overflow-hidden min-h-[88px]"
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
                className="group relative clay-btn flex items-center gap-4 p-5 rounded-2xl transition-all duration-300 text-left overflow-hidden min-h-[88px]"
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
          nodeName={mapForImageLab.topic}
          nodeDescription={`Updating thumbnail for your mind map: ${mapForImageLab.topic}`}
          initialPrompt={`${mapForImageLab.topic}${mapForImageLab.summary ? `: ${mapForImageLab.summary}` : ''}`}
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
