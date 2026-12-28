'use client';

import { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Sparkles,
  Bot,
  Paperclip,
  List,
  Gauge,
  Globe,
  Zap,
  Loader2,
  UserRound,
  Palette,
  Brain,
  X,
  FastForward,
  Scale,
  BookOpen,
  Network,
  ArrowUp,
  ArrowRight,
  UploadCloud,
  SlidersHorizontal,
  PenLine,
} from 'lucide-react';
import Link from 'next/link';
import { classifySingleMapFile, MULTI_MAP_FILE_ACCEPT, SINGLE_MAP_FILE_ACCEPT } from '@/lib/home-map-files';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { safeSetItem } from '@/lib/storage';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { languages } from '@/lib/languages';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { useAccountMapPreferences } from '@/hooks/use-account-map-preferences';
import { normalizeMapDepth, normalizeMapPersona, resolveSelectedDepth, type MapDepth, type MapDepthPreference, type MapPersona } from '@/lib/map-preferences';
import { useAuth } from '@/lib/auth-context';
import { CategoryAgentPicker } from '@/components/agents/CategoryAgentPicker';
import { useAIConfig } from '@/contexts/ai-config-context';
import { AI_PROVIDER_META, AI_PROVIDER_ORDER, getProviderMeta, resolveActiveProviderApiKey, resolveActiveProviderTextModel } from '@/lib/ai-provider-helpers';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { trackGenerationStart } from '@/lib/tracker';
import { analytics } from '@/lib/tracker';
import { ErrorBoundary } from '@/components/error-boundary';

import { DeferredChatPanel } from '@/components/chat/deferred-chat-panel';
import { detectInputType } from '@/lib/detect-source-type';
import { mergeSourceContents } from '@/lib/source-merger';
import { useMultiSource } from '@/hooks/use-multi-source';
import { MultiSourceInput } from '@/components/mind-map/MultiSourceInput';
import { AnimatedComposerInput } from '@/components/mind-map/animated-composer-input';
import { SourcePillList } from '@/components/mind-map/SourcePillList';
import {
  COMPOSER_WELL_CLASS,
  COMPOSER_FIELD_CLASS,
  COMPOSER_CONTROL_CLASS,
  COMPOSER_CHIP_CLASS,
  COMPOSER_CTA_CLASS,
} from '@/components/mind-map/composer-styles';
import { resolveDepthWithConfidence } from '@/lib/depth-analysis';
import { SectionContainer } from '@/components/home/section-container';
import { ProcessStep } from '@/components/home/process-step';

// #6 — Source-type depth presets
const SOURCE_DEPTH_PRESETS: Record<string, 'quick' | 'balanced' | 'detailed'> = {
  pdf:     'detailed',
  youtube: 'balanced',
  image:   'quick',
  website: 'balanced',
  text:    'balanced',
  multi:   'detailed',
};

const getTrackerDepth = (d: string): 'low' | 'medium' | 'deep' => {
  if (d === 'quick' || d === 'low') return 'low';
  if (d === 'detailed' || d === 'deep') return 'deep';
  return 'medium';
};

// Home page section components
import { QuickStartGrid } from '@/components/home/quick-start-grid';
import { RecentMaps } from '@/components/home/recent-maps';
import { StatsCounter } from '@/components/home/stats-counter';
import { SourceTypeCards } from '@/components/home/source-type-cards';
import { FAQSection } from '@/components/home/faq-section';



const PERSONAS = [
  { id: 'teacher', label: 'Teacher', icon: UserRound, color: 'text-blue-400', description: 'Explains concepts with detailed examples and educational step-by-step guidance.' },
  { id: 'concise', label: 'Concise', icon: Zap, color: 'text-amber-400', description: 'Provides direct, short, and to-the-point answers without fluff.' },
  { id: 'creative', label: 'Creative', icon: Palette, color: 'text-pink-400', description: 'Uses imaginative and out-of-the-box thinking for brainstorming.' },
  { id: 'sage', label: 'Cognitive Sage', icon: Brain, color: 'text-purple-400', description: 'Deep, philosophical, and analytical thinker for complex problems.' }
];

const DEPTHS = [
  { id: 'quick', label: 'Quick', icon: FastForward, color: 'text-green-400', description: 'Brief and fast overview.' },
  { id: 'balanced', label: 'Balanced', icon: Scale, color: 'text-blue-400', description: 'Optimal mix of detail and brevity.' },
  { id: 'detailed', label: 'Detailed', icon: BookOpen, color: 'text-purple-400', description: 'Comprehensive, in-depth exploration.' },
  { id: 'auto', label: 'Auto', icon: Sparkles, color: 'text-pink-400', description: 'AI decides the best depth based on topic complexity.' }
];

const subscribeNoop = () => () => {};
const getServerMounted = () => false;

const HERO_CONTENT_OPTIONS = [
  {
    headlineLine1: "Turn complex topics into",
    headlineLine2: "clear mind maps.",
    subheadline: "Convert PDFs, videos, websites, and notes into interactive mind maps you can explore with AI."
  },
  {
    headlineLine1: "Turn scattered notes into",
    headlineLine2: "visual clarity.",
    subheadline: "Upload dense documents and let MindScape build clear, clickable study maps in seconds."
  },
  {
    headlineLine1: "Organize big ideas",
    headlineLine2: "at a glance.",
    subheadline: "Extract key concepts accurately and see how every subtopic connects without the guesswork."
  },
  {
    headlineLine1: "Don't just read notes—",
    headlineLine2: "explore them.",
    subheadline: "MindScape turns your study material into interactive maps, quizzes, and visual guides."
  },
  {
    headlineLine1: "See the bigger picture,",
    headlineLine2: "instantly.",
    subheadline: "Start with any topic or file and master hard subjects faster through visual learning."
  }
];

// ---------- HERO ----------
const MOBILE_CREATE_EXAMPLES = ['Try: How do stars form?', 'Why do bees dance?', 'What makes a city walkable?'] as const;
const CREATE_EXAMPLES = ['Try: Why do stars explode?', 'How do bees find flowers?', 'What makes a city walkable?'] as const;

// Only save an explicitly submitted guest draft for the sign-in round trip.
// Never store an attachment, its extracted content, or provider/account settings here.
const GUEST_HOME_DRAFT_KEY = 'mindscape:guest-home-draft:v1';
type HomeMode = 'single' | 'multi';
type GuestHomeDraft = {
  topic: string;
  notesMode: boolean;
  mode: HomeMode;
  needsAttachment: boolean;
};

function consumeGuestHomeDraft(): GuestHomeDraft | null {
  try {
    const raw = sessionStorage.getItem(GUEST_HOME_DRAFT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(GUEST_HOME_DRAFT_KEY);
    const draft = JSON.parse(raw);
    if (!draft || typeof draft.topic !== 'string' || typeof draft.notesMode !== 'boolean' ||
        (draft.mode !== 'single' && draft.mode !== 'multi') || typeof draft.needsAttachment !== 'boolean') return null;
    return { topic: draft.topic, notesMode: draft.notesMode, mode: draft.mode, needsAttachment: draft.needsAttachment };
  } catch {
    return null;
  }
}

function getSourcesPreview() {
  const mode = new URLSearchParams(window.location.search).get('mode');
  return mode === 'sources' || mode === 'multi';
}

function Hero({
  onGenerate,
  onMultiGenerate,
  lang,
  setLang,
  isGenerating,
  fileInputRef,
  depth,
  setDepth,
  persona,
  setPersona,
  mapAgent,
  topic,
  setTopic,
  selectedMode,
  setActiveMode,
  notesMode,
  setNotesMode,
  needsAttachment,
  clearNeedsAttachment,
  onSignInForMulti,
  selectedSource,
  onScrollToInput,
}: {
  onGenerate: (
    topic: string,
    fileInfo?: { name: string; type: string; content: string; originalContent?: string; originalPdf?: File },
    urlInfo?: { name: string; type: 'youtube' | 'website'; url: string } | null,
    forceTextSource?: boolean
  ) => void;
  onMultiGenerate: (mergedContent: string, sourceCount: number) => void;
  lang: string;
  setLang: (lang: string) => void;
  isGenerating: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  depth: string;
  setDepth: (depth: string) => void;
  persona: string;
  setPersona: (persona: string) => void;
  mapAgent?: { id?: string; select: (id: string | undefined) => void };
  topic: string;
  setTopic: (topic: string) => void;
  selectedMode: HomeMode | null;
  setActiveMode: (mode: HomeMode) => void;
  notesMode: boolean;
  setNotesMode: (notesMode: boolean) => void;
  needsAttachment: boolean;
  clearNeedsAttachment: () => void;
  onSignInForMulti: () => void;
  selectedSource: { type: string; timestamp: number } | null;
  onScrollToInput?: () => void;
}) {
  const sourcesPreview = useSyncExternalStore(subscribeNoop, getSourcesPreview, getServerMounted);
  const activeMode = selectedMode ?? (sourcesPreview ? 'multi' : 'single');
  const [isPreparingSources, setIsPreparingSources] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mobileSettingsOpen) return;
    function isInOptions(target: EventTarget | null) {
      return target instanceof Element && Boolean(target.closest('[data-home-setting-options]'));
    }
    function closeOnOutsidePress(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || isInOptions(target) || settingsButtonRef.current?.contains(target) || settingsPanelRef.current?.contains(target)) return;
      setMobileSettingsOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || isInOptions(event.target)) return;
      setMobileSettingsOpen(false);
      if (settingsButtonRef.current?.offsetWidth) settingsButtonRef.current.focus();
    }
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileSettingsOpen]);
  const preparingSourcesRef = useRef(false);
  const [contentIndex, setContentIndex] = useState(0);
  const shouldReduceMotion = useReducedMotion();
  const topicInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLTextAreaElement>(null);
  const [uploadedUrl, setUploadedUrl] = useState<{ name: string; type: 'youtube' | 'website'; url: string } | null>(null);
  const [uploadedFile, setUploadedFile] = useState<any>(null);
  const [preparingFile, setPreparingFile] = useState<string | null>(null);
  const { user } = useAuth();
  const { toast } = useToast();
  const { config, updateConfig } = useAIConfig();

  const { sources, addSource, addFile, removeSource, contextUsage, clearSources } = useMultiSource({
    apiKey: resolveActiveProviderApiKey(config),
    provider: config.provider,
    baseUrl: config.provider === "freellmapi" ? config.freellmapiBaseUrl : undefined,
    model: resolveActiveProviderTextModel(config),
    userId: user?.id
  });

  useEffect(() => {
    if (!selectedSource) return;
    const { type } = selectedSource;
    
    // Delay state change and trigger focus/file input briefly while scroll begins
    const scrollTimer = setTimeout(() => {
      if (type === 'pdf') {
        setActiveMode('single');
        setNotesMode(false);
        setTimeout(() => {
          fileInputRef.current?.click();
        }, 50);
      } else if (type === 'image') {
        setActiveMode('single');
        setNotesMode(false);
        setTimeout(() => {
          fileInputRef.current?.click();
        }, 50);
      } else if (type === 'youtube') {
        setActiveMode('single');
        setNotesMode(false);
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 50);
      } else if (type === 'website') {
        setActiveMode('single');
        setNotesMode(false);
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 50);
      } else if (type === 'text') {
        setActiveMode('single');
        setNotesMode(true);
        setTimeout(() => {
          notesInputRef.current?.focus();
        }, 50);
      } else if (type === 'multi') {
        setNotesMode(false);
        setActiveMode('multi');
      }
    }, 600);

    return () => clearTimeout(scrollTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSource]);

  useEffect(() => {
    if (shouldReduceMotion) return;
    const interval = setInterval(() => {
      setContentIndex((prev) => (prev + 1) % HERO_CONTENT_OPTIONS.length);
    }, 60000);
    return () => {
      clearInterval(interval);
    };
  }, [shouldReduceMotion]);

  const currentContent = HERO_CONTENT_OPTIONS[contentIndex];


  // Mode = context (quiet). Hint copy explains each mode in plain language.
  const MODES = [
    { id: 'single', label: 'Create Map', hint: 'Topic, link, or file' },
    { id: 'multi', label: 'Combine Sources', hint: 'One source or several' },
  ] as const;

  const handleModeChange = (mode: 'single' | 'multi') => {
    setMobileSettingsOpen(false);
    setActiveMode(mode);
  };

  const handleInternalSubmit = () => {
    if (isGenerating || preparingFile || needsAttachment || (!topic.trim() && !uploadedFile && !uploadedUrl)) return;
    onGenerate(topic, uploadedFile, uploadedUrl, notesMode);
  };

  const handleCombinedSubmit = async (draft: string) => {
    if (!user || isGenerating || preparingSourcesRef.current || sources.some(source => source.status !== 'ready')) return;
    const value = draft.trim();
    const type = detectInputType(value);
    if (type === 'image') {
      toast({ title: 'Upload the image instead', description: 'Download the image and use Add file to analyze it.' });
      return;
    }
    if (!sources.length && value && (value.length <= 500 || type !== 'text')) {
      onGenerate(type === 'text' || /^https?:\/\//i.test(value) ? value : 'https://' + value);
      return;
    }

    preparingSourcesRef.current = true;
    setIsPreparingSources(true);
    try {
      const added = value ? await addSource(value) : undefined;
      if (value && !added) return;
      const ready = added ? [...sources, added] : sources;
      const payload = mergeSourceContents(ready);
      if (!payload) return Boolean(added);
      if (payload.length > 500_000) {
        toast({ variant: 'destructive', title: 'Sources are too long', description: 'Remove a source or paste shorter excerpts.' });
        return Boolean(added);
      }
      if (mapAgent?.id && ready.some(source => source.type === 'image')) {
        toast({ title: 'Image preparation uses Standard mode', description: 'Remove the combined image or switch to Standard. For one image, use Create Map with a vision-capable provider.', variant: 'destructive' });
        return false;
      }
      onMultiGenerate(payload, ready.length);
      return Boolean(added);
    } finally {
      preparingSourcesRef.current = false;
      setIsPreparingSources(false);
    }
  };

  const handleFileIconClick = () => {
    fileInputRef.current?.click();
  };

  const fileSelectionIdRef = useRef(0);

  const processFiles = async (fileList: File[]) => {
    if (isGenerating || preparingSourcesRef.current || !fileList.length || (!user && activeMode !== 'single')) return;
    if (activeMode === 'multi') {
      for (const file of fileList) {
        if (mapAgent?.id && file.type.startsWith('image/')) {
          toast({ title: 'Image preparation uses Standard mode', description: 'Switch to Standard for combined images, or use Create Map with a vision-capable provider.', variant: 'destructive' });
          continue;
        }
        void addFile(file);
      }
      onScrollToInput?.();
      return;
    }
    const selectionId = ++fileSelectionIdRef.current;
    setPreparingFile(null);
    if (fileList.length > 1) {
      toast({ title: "Choose one file", description: "Create Map accepts one file. Use Combine Sources to add several.", variant: "destructive" });
      return;
    }
    const file = fileList[0];
    const type = classifySingleMapFile(file);
    if (!type) {
      toast({ title: "Unsupported file", description: "Choose a PDF, image, or plain-text file.", variant: "destructive" });
      return;
    }
    if (type === 'image' && file.size > 20 * 1024 * 1024) {
      toast({ title: "Image Too Large", description: "Max 20MB", variant: "destructive" });
      return;
    }
    setUploadedFile(null);
    setPreparingFile(file.name);
    try {
      let content = '';
      if (type === 'image') {
        const rawBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.onabort = () => reject(new Error('File read cancelled'));
          reader.readAsDataURL(file);
        });
        if (fileSelectionIdRef.current !== selectionId) return;

        // Resize before storage to stay under sessionStorage limits
        try {
          const { resizeImage } = await import('@/lib/image-processor');
          content = await resizeImage(rawBase64, 2048, 0.8);
        } catch (resizeErr) {
          console.warn('Image resize failed, using original:', resizeErr);
          content = rawBase64;
        }
      } else if (type === 'pdf') {
        const arrayBuffer = await file.arrayBuffer();
        if (fileSelectionIdRef.current !== selectionId) return;
        const { parsePdfContent } = await import('@/lib/pdf-processor');
        const { content: text } = await parsePdfContent(arrayBuffer);
        content = text;
      } else {
        content = await file.text();
      }
      if (fileSelectionIdRef.current !== selectionId) return;
      if (!content.trim()) throw new Error('The attachment has no readable content.');
      setUploadedFile({ name: file.name, type, content, ...(type === 'pdf' ? { originalPdf: file } : {}) });
      clearNeedsAttachment();
      setTimeout(() => topicInputRef.current?.focus(), 100);
      onScrollToInput?.();
    } catch {
      if (fileSelectionIdRef.current !== selectionId) return;
      toast({
        title: "Couldn't read that file",
        description: "Please try another PDF, image, or text file.",
        variant: "destructive"
      });
    } finally {
      if (fileSelectionIdRef.current === selectionId) setPreparingFile(null);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    await processFiles(files);
  };

  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.length) return;
    dragDepth.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.length) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);

    if (!user && activeMode !== 'single') return;
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length) {
      await processFiles(files);
      return;
    }

    const plainText = event.dataTransfer.getData('text/plain').trim();
    const uriList = event.dataTransfer.getData('text/uri-list');
    const dropped = plainText || uriList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#')) || '';
    if (!dropped) return;

    if (activeMode === 'multi') {
      addSource(dropped);
      onScrollToInput?.();
      return;
    }
    const pasteNotes = notesMode || dropped.includes('\n');
    setTopic(dropped);
    if (pasteNotes) setNotesMode(true);
    setTimeout(() => (pasteNotes ? notesInputRef.current : topicInputRef.current)?.focus(), 100);
  };

  const mapSettingsFields = (
    <>
      <span className="text-left text-xs font-semibold text-muted-foreground sm:hidden">Depth</span>
      <Select value={depth} onValueChange={setDepth}>
        <SelectTrigger aria-label="Select map depth" className="w-auto max-w-full h-10 sm:h-8 pointer-coarse:min-h-11 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50 max-sm:h-11 max-sm:w-full max-sm:border max-sm:border-white/10 max-sm:bg-white/[0.035] max-sm:text-foreground max-sm:[&>svg:first-child]:hidden max-sm:[&>span]:min-w-0 max-sm:[&>span]:flex-1 max-sm:[&>span]:text-left">
          <List className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
          <span>{DEPTHS.find(d => d.id === depth)?.label || 'Depth'}</span>
        </SelectTrigger>
        <SelectContent data-home-setting-options>
          {DEPTHS.map(d => (
            <SelectItem key={d.id} value={d.id} className="text-xs font-medium py-2.5">{d.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <span className="text-left text-xs font-semibold text-muted-foreground sm:hidden">Persona</span>
      {mapAgent ? (
        <CategoryAgentPicker category="mindmap" value={mapAgent.id} onChange={mapAgent.select} />
      ) : (
        <Select value={persona} onValueChange={setPersona}>
          <SelectTrigger aria-label="Select AI persona" title={PERSONAS.find(p => p.id === persona)?.description} className="w-auto max-w-full h-10 sm:h-8 pointer-coarse:min-h-11 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50 max-sm:h-11 max-sm:w-full max-sm:border max-sm:border-white/10 max-sm:bg-white/[0.035] max-sm:text-foreground max-sm:[&>svg:first-child]:hidden max-sm:[&>span]:min-w-0 max-sm:[&>span]:flex-1 max-sm:[&>span]:text-left">
            <Bot className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
            <span>{PERSONAS.find(p => p.id === persona)?.label || 'Persona'}</span>
          </SelectTrigger>
          <SelectContent data-home-setting-options>
            {PERSONAS.map(p => (
              <SelectItem key={p.id} value={p.id} title={p.description} className="text-xs font-medium py-2.5">{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <span className="text-left text-xs font-semibold text-muted-foreground sm:hidden">Language</span>
      <Select value={lang} onValueChange={setLang}>
        <SelectTrigger aria-label="Select output language" className="w-auto max-w-full h-10 sm:h-8 pointer-coarse:min-h-11 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50 max-sm:h-11 max-sm:w-full max-sm:border max-sm:border-white/10 max-sm:bg-white/[0.035] max-sm:text-foreground max-sm:[&>svg:first-child]:hidden max-sm:[&>span]:min-w-0 max-sm:[&>span]:flex-1 max-sm:[&>span]:text-left">
          <Globe className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
          <span>{languages.find(l => l.code === lang)?.name || 'Language'}</span>
        </SelectTrigger>
        <SelectContent data-home-setting-options>
          {languages.map(l => (
            <SelectItem key={l.code} value={l.code} className="text-xs">{l.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
  const mobileSettingsControl = user && (
    <div className="relative ml-auto shrink-0 sm:hidden">
      <button
        type="button"
        ref={settingsButtonRef}
        aria-label="Map settings"
        title="Map settings"
        aria-expanded={mobileSettingsOpen}
        aria-controls="home-map-settings"
        onClick={() => setMobileSettingsOpen(open => !open)}
        className="flex size-11 items-center justify-center rounded-xl border border-white/[0.08] bg-black/25 text-zinc-300 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 aria-expanded:border-primary/35 aria-expanded:bg-primary/15 aria-expanded:text-violet-200"
      >
        <SlidersHorizontal className="size-[18px]" aria-hidden="true" />
      </button>
      <div
        id="home-map-settings"
        ref={settingsPanelRef}
        className={cn("absolute bottom-full right-0 z-40 mb-2 grid w-[min(18rem,calc(100vw-3.75rem))] grid-cols-[auto,minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-2xl border border-white/10 bg-popover p-3 shadow-xl", !mobileSettingsOpen && "!hidden")}
      >
        {mobileSettingsOpen && mapSettingsFields}
      </div>
    </div>
  );

  return (
    <section className="relative mx-auto max-w-7xl px-4 sm:px-6 pt-10 sm:pt-[58px] pb-16 sm:pb-24">
      <motion.div
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="flex flex-col items-center text-center"
      >
        <h1 className="grid text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-4 sm:mb-6 min-h-[120px] sm:min-h-[112px] md:min-h-[140px] lg:min-h-[164px] w-full items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`headline-${contentIndex}`}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -12 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              style={{ gridArea: '1 / 1' }}
              className="flex flex-col justify-center items-center w-full"
            >
              <span className="bg-clip-text text-transparent bg-gradient-to-b from-foreground to-foreground/75 leading-tight py-1 px-2">
                {currentContent.headlineLine1} <br />
                <span className="text-accent sm:whitespace-nowrap">{currentContent.headlineLine2}</span>
              </span>
            </motion.div>
          </AnimatePresence>
        </h1>

        <div className="grid min-h-[84px] sm:min-h-[64px] md:min-h-[72px] mb-8 sm:mb-12 max-w-2xl mx-auto w-full items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={`subhead-${contentIndex}`}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              style={{ gridArea: '1 / 1' }}
              className="flex items-center justify-center text-muted-foreground text-base sm:text-lg md:text-xl leading-relaxed text-center w-full px-2"
            >
              {currentContent.subheadline}
            </motion.p>
          </AnimatePresence>
        </div>

        <div
          className="w-full max-w-3xl mx-auto relative rounded-[1.75rem] clay-card-hero-permanent p-2.5 max-sm:rounded-[1.4rem] max-sm:p-3 sm:p-3.5"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {isDragging && (
            <div className="pointer-events-none absolute inset-1 z-30 flex flex-col items-center justify-center gap-1 rounded-[1.4rem] border-2 border-dashed border-primary/60 bg-background/80 text-center backdrop-blur-sm">
              <UploadCloud className="h-6 w-6 text-violet-300" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">Drop to add</p>
              <p className="text-[11px] text-muted-foreground">PDF, image, text file, or a link</p>
            </div>
          )}
          <div className="flex flex-col">
            <div className="mb-1 flex flex-col items-stretch gap-2 border-b border-white/[0.06] px-1.5 pb-2.5 max-sm:mb-0 max-sm:gap-0 max-sm:border-0 max-sm:px-0 max-sm:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div role="tablist" aria-label="Mind map mode" className="flex min-w-0 flex-wrap items-center gap-1 max-sm:grid max-sm:grid-cols-2 max-sm:rounded-xl max-sm:bg-black/30 max-sm:p-1"
                onKeyDown={event => {
                  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
                  const index = tabs.indexOf(event.target as HTMLButtonElement);
                  if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
                    : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                  handleModeChange(MODES[target].id);
                  tabs[target].focus();
                }}>
                {MODES.map((m) => (
                  <Button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={activeMode === m.id}
                    id={`create-mode-${m.id}`}
                    aria-controls={`create-panel-${m.id}`}
                    tabIndex={activeMode === m.id ? 0 : -1}
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "shrink-0 rounded-lg px-3 sm:px-3.5 h-10 sm:h-8 pointer-coarse:min-h-11 max-sm:h-11 max-sm:px-1 max-sm:whitespace-normal max-sm:leading-tight text-xs font-semibold whitespace-nowrap transition-all duration-200",
                      activeMode === m.id
                        ? "bg-primary/20 text-violet-100 ring-1 ring-inset ring-primary/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-muted-foreground hover:text-foreground hover:bg-white/[0.05]"
                    )}
                    onClick={() => handleModeChange(m.id as 'single' | 'multi')}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>

              {/* Guests get a plain-language mode hint where tuning controls would be */}
              {!user && activeMode !== 'multi' && (
                <span className="hidden md:flex items-center gap-2 shrink-0 text-[11px] font-medium text-muted-foreground">
                  {MODES.find((m) => m.id === activeMode)?.hint}
                  <kbd className="px-1.5 py-0.5 rounded-md border border-white/10 bg-white/[0.04] font-orbitron text-[9px] leading-none text-muted-foreground">
                    ↵
                  </kbd>
                </span>
              )}

              {/* Advanced options — hidden for ghost users to reduce cognitive load */}
              {user && (
                <div className="hidden min-w-0 flex-wrap items-center gap-1 sm:flex sm:shrink-0">{mapSettingsFields}</div>
              )}
            </div>

            <div hidden role="tabpanel" id={`create-panel-${activeMode === "single" ? "multi" : "single"}`} aria-labelledby={`create-mode-${activeMode === "single" ? "multi" : "single"}`} />
            <div role="tabpanel" id={`create-panel-${activeMode}`} aria-labelledby={`create-mode-${activeMode}`} className="relative min-w-0 pt-2.5 max-sm:pt-3">
              {!user && activeMode !== 'single' ? (
                <div className={cn(COMPOSER_WELL_CLASS, "space-y-3 text-left")}>
                  <h2 className="text-base font-semibold text-foreground">
                    Use one source or combine several
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Sign in to get your first 5 mind maps free — no API key required.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" onClick={onSignInForMulti}>Sign in to combine sources</Button>
                    <Button type="button" variant="ghost" onClick={() => handleModeChange('single')}>
                      Back to Create Map
                    </Button>
                  </div>
                </div>
              ) : activeMode === 'multi' ? (
                <>
                  <div className={COMPOSER_WELL_CLASS}>
                    <MultiSourceInput
                      onAdd={addSource}
                      isGenerating={isGenerating || isPreparingSources}
                      onGenerate={handleCombinedSubmit}
                      onAttachFile={handleFileIconClick}
                      mobileSettingsControl={mobileSettingsControl}
                      agentManaged={Boolean(mapAgent?.id)}
                      readyCount={sources.filter(source => source.status === 'ready').length}
                      sourceCount={sources.length}
                      isProcessing={sources.some(source => source.status === 'loading')}
                      hasErrors={sources.some(source => source.status === 'error')}
                    />
                    <SourcePillList 
                        sources={sources} 
                        onRemove={removeSource} 
                        onClearAll={clearSources} 
                        contextUsage={contextUsage} 
                    />
                  </div>
                </>
              ) : (
                <div className="relative">
                    <div className={COMPOSER_WELL_CLASS}>
                      <label htmlFor={notesMode ? 'hero-notes-input' : 'hero-topic-input'} className="sr-only">
                        {notesMode ? 'Type or paste your raw notes' : 'Enter a topic, PDF, or URL'}
                      </label>
                      {notesMode ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 px-0.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                              Raw Notes
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setNotesMode(false);
                                setTimeout(() => topicInputRef.current?.focus(), 0);
                              }}
                              className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                            >
                              Switch to topic
                            </button>
                          </div>
                          <textarea
                            id="hero-notes-input"
                            ref={notesInputRef}
                            rows={4}
                            value={topic}
                            onChange={(e) => setTopic(e.target.value)}
                            placeholder="Type or paste your brainstorm notes, bullet points, or a short paragraph…"
                            className={cn(COMPOSER_FIELD_CLASS, 'block min-h-[112px] h-auto py-3 resize-y leading-relaxed')}
                            onKeyDown={(e) => {
                              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                handleInternalSubmit();
                              }
                            }}
                          />
                          <p className="px-0.5 text-left text-[11px] text-muted-foreground">
                            Notes are structured directly as source text. Press Ctrl/Cmd + Enter to generate.
                          </p>
                        </div>
                      ) : (
                        <>
                          <p aria-hidden="true" className="mb-2 pl-0.5 text-left text-sm font-semibold text-foreground sm:hidden">Topic or link</p>
                          <AnimatedComposerInput
                            id="hero-topic-input"
                            ref={topicInputRef}
                            examples={CREATE_EXAMPLES}
                            mobileExamples={MOBILE_CREATE_EXAMPLES}
                            value={topic}
                            onChange={(e) => setTopic(e.target.value)}
                            onPaste={(e) => {
                              const pasted = e.clipboardData.getData('text/plain');
                              if (!pasted.includes('\n') || detectInputType(pasted.trim()) !== 'text') return;
                              e.preventDefault();
                              setTopic(topic ? `${topic}\n${pasted}` : pasted);
                              setNotesMode(true);
                              setTimeout(() => notesInputRef.current?.focus(), 0);
                            }}
                            className={COMPOSER_FIELD_CLASS}
                            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && handleInternalSubmit()}
                          />
                        </>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 max-sm:gap-y-1.5">
                        <div className="flex min-w-0 items-center gap-1.5 max-sm:w-full max-sm:flex-nowrap max-sm:gap-1 sm:contents">
                          <div className="flex min-w-0 items-center gap-1.5 max-sm:flex-1 max-sm:gap-1 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden sm:contents">
                            <button
                              type="button"
                              onClick={() => handleFileIconClick()}
                              title="Attach a PDF, image, or text file"
                              className={COMPOSER_CONTROL_CLASS}
                            >
                              <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Add file
                            </button>
                            <button
                              type="button"
                              aria-pressed={notesMode}
                              onClick={() => {
                                const next = !notesMode;
                                setNotesMode(next);
                                setTimeout(() => (next ? notesInputRef.current : topicInputRef.current)?.focus(), 0);
                              }}
                              title="Switch to multi-line raw notes input"
                              className={cn(
                                COMPOSER_CONTROL_CLASS,
                                notesMode && 'bg-primary/20 text-violet-100 ring-1 ring-inset ring-primary/35'
                              )}
                            >
                              <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Notes
                            </button>
                            {user && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  {(() => {
                                    const meta = getProviderMeta(config.provider);
                                    return (
                                      <button
                                        type="button"
                                        className={COMPOSER_CONTROL_CLASS}
                                        aria-label={`Active AI provider: ${meta.label}. Click to switch.`}
                                        title={`Active provider: ${meta.label}. Click to switch.`}
                                      >
                                        <Bot className="size-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                                        <span className="truncate">{meta.label}</span>
                                      </button>
                                    );
                                  })()}
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-44 z-[110]">
                                  {AI_PROVIDER_ORDER.map((providerId) => {
                                    const meta = AI_PROVIDER_META[providerId];
                                    const isActive = config.provider === providerId;
                                    return (
                                      <DropdownMenuItem
                                        key={providerId}
                                        onClick={() => updateConfig({ provider: providerId })}
                                        className={cn(
                                          "text-xs font-medium gap-2 px-3 py-2.5 cursor-pointer",
                                          isActive ? meta.menuActiveClass : "text-muted-foreground"
                                        )}
                                      >
                                        <div className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                                        {meta.label}
                                      </DropdownMenuItem>
                                    );
                                  })}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </div>
                          {mobileSettingsControl}
                        </div>
                        {needsAttachment && (
                          <div role="status" className="flex w-full flex-wrap items-center justify-between gap-2 text-left text-xs text-muted-foreground">
                            <span>Reattach your file to continue with this draft.</span>
                            <button type="button" onClick={clearNeedsAttachment} className="text-violet-200 underline underline-offset-2">
                              Continue without file
                            </button>
                          </div>
                        )}
                        {preparingFile && (
                          <span className={COMPOSER_CHIP_CLASS}>
                            <Loader2 className="h-3 w-3 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                            <span role="status" className="truncate">Preparing {preparingFile}…</span>
                            <button type="button" aria-label="Cancel file preparation" onClick={() => {
                              ++fileSelectionIdRef.current;
                              setPreparingFile(null);
                            }} className="p-0.5 rounded hover:bg-white/10">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        )}
                        {uploadedFile && (
                          <span className={COMPOSER_CHIP_CLASS}>
                            <span className="truncate">{uploadedFile.name}</span>
                            <button type="button" aria-label="Remove attached file" onClick={() => setUploadedFile(null)} className="p-0.5 rounded hover:bg-white/10">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        )}
                        {uploadedUrl && (
                          <span className={COMPOSER_CHIP_CLASS}>
                            <span className="truncate">{uploadedUrl.name}</span>
                            <button type="button" aria-label="Remove attached URL" onClick={() => setUploadedUrl(null)} className="p-0.5 rounded hover:bg-white/10">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        )}
                        <Button
                          type="button"
                          onClick={handleInternalSubmit}
                          disabled={isGenerating || Boolean(preparingFile) || needsAttachment || (!topic.trim() && !uploadedFile && !uploadedUrl)}
                          className={cn(COMPOSER_CTA_CLASS, 'ml-auto w-full sm:w-auto')}
                          aria-label="Generate Mind Map"
                        >
                          {isGenerating ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Generating...</span>
                            </>
                          ) : (
                            <>
                              <span>Generate</span>
                              <ArrowRight className="w-4 h-4 text-white" aria-hidden="true" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="mt-4 flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-2 gap-y-2 text-sm text-muted-foreground">
          {!user && <span className="text-zinc-400">Sign in to get your first 5 maps free — no API key required, or</span>}
          <Link href={MINDSCAPE_TOUR_URL} className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-violet-200 underline underline-offset-4 hover:text-white">
            Explore MindScape in Canvas <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <input type="file" ref={fileInputRef} aria-label="Upload file for mind map" className="hidden" multiple={activeMode === 'multi'} accept={activeMode === 'multi' ? MULTI_MAP_FILE_ACCEPT : SINGLE_MAP_FILE_ACCEPT} onChange={handleFileUpload} />
      </motion.div>
    </section>
  );
}

// ---------- ROOT COMPONENT ----------
export default function Home() {
  const { toast } = useToast();
  const [isChatOpen, setIsChatOpen] = useState(false);
  const router = useRouter();
  const [isGenerating, setIsGenerating] = useState(false);
  const [topic, setTopic] = useState('');
  const [notesMode, setNotesMode] = useState(false);
  const [selectedMode, setActiveMode] = useState<HomeMode | null>(null);
  const [needsAttachment, setNeedsAttachment] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { user, supabase } = useAuth();
  const { defaultDepth, defaultAIPersona, preferredLanguage, defaultMapAgentId, defaultMapAgentName } = useAccountMapPreferences(supabase, user?.id);
  const [languageOverride, setLanguageOverride] = useState<{ account?: string; value: string }>();
  const lang = languageOverride && languageOverride.account === user?.id ? languageOverride.value : preferredLanguage;
  const setLang = (value: string) => setLanguageOverride({ account: user?.id, value });
  const [personaOverride, setPersonaOverride] = useState<{ account?: string; value: MapPersona }>();
  const persona = personaOverride && personaOverride.account === user?.id ? personaOverride.value : defaultAIPersona;
  const setPersona = (value: string) => setPersonaOverride({ account: user?.id, value: normalizeMapPersona(value) });
  const [agentChoice, setAgentChoice] = useState<{ account: string; id?: string; name?: string }>();
  const agentEnabled = !!user;
  const hasAgentOverride = agentEnabled && agentChoice?.account === user?.id;
  const agentId = agentEnabled
    ? (hasAgentOverride ? agentChoice?.id : defaultMapAgentId)
    : undefined;
  const agentName = agentEnabled
    ? (hasAgentOverride ? agentChoice?.name : defaultMapAgentName)
    : undefined;
  const agentParam = agentId
    ? `&mapAgentId=${encodeURIComponent(agentId)}${agentName ? `&mapAgentName=${encodeURIComponent(agentName)}` : ''}`
    : '';
  const mapAgent = agentEnabled && user
    ? { id: agentId, select: (id: string | undefined, name?: string) => setAgentChoice({ account: user.id, id, name }) }
    : undefined;
  const [depthOverride, setDepthOverride] = useState<{ account?: string; value: MapDepthPreference }>();
  const depth = depthOverride && depthOverride.account === user?.id ? depthOverride.value : defaultDepth;
  const setDepth = (value: string) => setDepthOverride({ account: user?.id, value: normalizeMapDepth(value) });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedSource, setSelectedSource] = useState<{ type: string; timestamp: number } | null>(null);

  const [showScrollTop, setShowScrollTop] = useState(false);

  // Restore once, after hydration. Delay consumption until the effect actually runs
  // so React Strict Mode's setup/cleanup probe cannot discard the pending draft.
  useEffect(() => {
    const id = setTimeout(() => {
      const draft = consumeGuestHomeDraft();
      if (!draft) return;
      setTopic(draft.topic);
      setNotesMode(draft.notesMode);
      setActiveMode(draft.mode);
      setNeedsAttachment(draft.needsAttachment);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const redirectGuestToLogin = (draft: GuestHomeDraft) => {
    try {
      if (draft.topic || draft.needsAttachment) {
        sessionStorage.setItem(GUEST_HOME_DRAFT_KEY, JSON.stringify(draft));
      } else {
        sessionStorage.removeItem(GUEST_HOME_DRAFT_KEY);
      }
    } catch {
      if (draft.topic || draft.needsAttachment) {
        toast({ variant: 'destructive', title: 'Could not keep your draft', description: 'Your draft is still here. Allow browser session storage before signing in.' });
        return;
      }
    }
    router.push(draft.mode === 'multi' ? '/login?redirect=%2F%3Fmode%3Dmulti' : '/login?redirect=%2F');
  };

  // Track landing page view
  useEffect(() => {
    analytics.trackLandingPageViewed(!!user);
  }, [user]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const handleScroll = () => setShowScrollTop(container.scrollTop > 400);
    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  const writeSourceSession = (sessionId: string, sourceType: string, content: { file: string; text: string; originalFile?: string; pdfDraft?: boolean }) => {
    try {
      if (safeSetItem(`session-type-${sessionId}`, sourceType).success &&
          safeSetItem(`session-content-${sessionId}`, content).success) return true;
    } catch {
      // A browser can deny access to session storage outright.
    }
    setIsGenerating(false);
    toast({ variant: 'destructive', title: 'Could not prepare this map', description: 'Allow browser storage, or try a smaller file or shorter sources.' });
    return false;
  };

  const handleGenerate = async (topic: string, fileInfo?: any, urlInfo?: any, forceTextSource?: boolean) => {
    if (!user) {
      redirectGuestToLogin({ topic, notesMode: Boolean(forceTextSource), mode: 'single', needsAttachment: Boolean(fileInfo || urlInfo) });
      return;
    }
    setIsGenerating(true);

    const effectivePersona = persona;

    const trimmed = topic.trim();
    const detected = forceTextSource ? 'text' : detectInputType(trimmed);
    const automaticSource: MapDepth | undefined = SOURCE_DEPTH_PRESETS[fileInfo?.type || urlInfo?.type]
      || (detected === 'youtube' ? SOURCE_DEPTH_PRESETS.youtube : detected === 'website' || detected === 'image' ? SOURCE_DEPTH_PRESETS.website : undefined);
    const resolvedDepth = resolveSelectedDepth(depth, () => automaticSource
      || resolveSelectedDepth(normalizeMapDepth(resolveDepthWithConfidence(topic).depth), () => 'quick'));

    if (urlInfo) {
      if (urlInfo.type === 'youtube') {
        const sessionId = `yt-${Date.now()}`;
        trackGenerationStart(sessionId, {
          sourceType: 'youtube',
          mode: 'single',
          depth: getTrackerDepth(resolvedDepth),
          persona: effectivePersona,
          userId: user?.id
        });
        if (!writeSourceSession(sessionId, 'youtube', { file: urlInfo.url, text: topic })) return;
        router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
        return;
      }
      if (urlInfo.type === 'website') {
        const sessionId = `web-${Date.now()}`;
        trackGenerationStart(sessionId, {
          sourceType: 'website',
          mode: 'single',
          depth: getTrackerDepth(resolvedDepth),
          persona: effectivePersona,
          userId: user?.id
        });
        if (!writeSourceSession(sessionId, 'website', { file: urlInfo.url, text: topic })) return;
        router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
        return;
      }
    }

    if (!fileInfo && detected === 'youtube') {
      const normalizedYt = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const sessionId = `yt-${Date.now()}`;
      trackGenerationStart(sessionId, {
        sourceType: 'youtube',
        mode: 'single',
        depth: getTrackerDepth(resolvedDepth),
        persona: effectivePersona,
        userId: user?.id
      });
      if (!writeSourceSession(sessionId, 'youtube', { file: normalizedYt, text: '' })) return;
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
      return;
    }

    if (!fileInfo && detected === 'image') {
      toast({
        title: 'Upload the image instead',
        description: 'Direct image URLs cannot be fetched here. Upload or drag-and-drop the image file.',
        variant: 'destructive',
      });
      setIsGenerating(false);
      return;
    }

    if (!fileInfo && detected === 'website') {
      const normalizedWeb = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const sessionId = `web-${Date.now()}`;
      trackGenerationStart(sessionId, {
        sourceType: 'website',
        mode: 'single',
        depth: getTrackerDepth(resolvedDepth),
        persona: effectivePersona,
        userId: user?.id
      });
      if (!writeSourceSession(sessionId, 'website', { file: normalizedWeb, text: '' })) return;
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
      return;
    }

    if (fileInfo) {
      const sessionId = `vision-${crypto.randomUUID()}`;
      
      trackGenerationStart(sessionId, {
        sourceType: fileInfo.type as any,
        mode: 'single',
        depth: getTrackerDepth(resolvedDepth),
        persona: effectivePersona,
        userId: user?.id
      });

      // Keep PDF bytes out of sessionStorage, which can be smaller than a valid upload.
      const pdfDraft = Boolean(fileInfo.originalPdf);
      if (pdfDraft) {
        try {
          const { stagePdfUpload } = await import('@/lib/pdf-upload-draft');
          await stagePdfUpload(sessionId, fileInfo.originalPdf);
        } catch {
          setIsGenerating(false);
          toast({ variant: 'destructive', title: 'Could not keep the original PDF', description: 'Allow browser storage and try again.' });
          return;
        }
      }
      if (!writeSourceSession(sessionId, fileInfo.type, { file: fileInfo.content, text: topic, originalFile: fileInfo.originalContent, pdfDraft })) {
        if (pdfDraft) void import('@/lib/pdf-upload-draft').then(module => module.removePdfUpload(sessionId)).catch(console.warn);
        return;
      }
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
      return;
    }

    const genId = `text-${Date.now()}`;
    trackGenerationStart(genId, {
      sourceType: 'text',
      mode: 'single',
      depth: getTrackerDepth(resolvedDepth),
      persona: effectivePersona,
      userId: user?.id
    });

    if (forceTextSource || trimmed.length > 200 || trimmed.includes('\n')) {
      if (!writeSourceSession(genId, 'text', { file: trimmed, text: '' })) return;
      router.push(`/canvas?sessionId=${genId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
      return;
    }

    router.push(`/canvas?topic=${encodeURIComponent(trimmed)}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${agentParam}`);
  };

  const handleMultiGenerate = (merged: string, sourceCount: number) => {
    if (!user || !merged.trim()) return;
    setIsGenerating(true);
    const sessionId = `multi-${Date.now()}`;
    const resolvedDepth = resolveSelectedDepth(depth, () => sourceCount === 1 ? 'balanced' : 'detailed');
    trackGenerationStart(sessionId, {
      sourceType: 'multi',
      mode: 'multi',
      depth: getTrackerDepth(resolvedDepth),
      persona,
      userId: user?.id
    });
    if (!writeSourceSession(sessionId, 'multi', { file: merged, text: '' })) return;
    router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${persona}${agentParam}`);
  };

  return (
    <div ref={scrollRef} className="min-h-screen flex flex-col bg-background overflow-y-auto overflow-x-hidden relative">
      <Hero 
        onGenerate={handleGenerate} 
        onMultiGenerate={handleMultiGenerate}
        lang={lang} setLang={setLang} depth={depth} setDepth={setDepth}
        persona={persona} setPersona={setPersona} mapAgent={mapAgent} isGenerating={isGenerating}
        fileInputRef={fileInputRef}
        topic={topic} setTopic={setTopic}
        selectedMode={selectedMode} setActiveMode={setActiveMode}
        notesMode={notesMode} setNotesMode={setNotesMode}
        needsAttachment={needsAttachment} clearNeedsAttachment={() => setNeedsAttachment(false)}
        onSignInForMulti={() => redirectGuestToLogin({ topic, notesMode, mode: 'multi', needsAttachment })}
        selectedSource={selectedSource}
        onScrollToInput={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
      />

      <div className="relative z-10 pb-24">

        {/* Quick Start Grid - Clickable topic suggestions */}
        <QuickStartGrid onSelectTopic={handleGenerate} />

        {/* Recent Maps - For logged-in returning users */}
        {user && <RecentMaps />}


        {/* Source Type Cards - Action-oriented entry points */}
        <SourceTypeCards 
          onSourceSelect={(type) => setSelectedSource({ type, timestamp: Date.now() })}
          onScrollToInput={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} 
        />

        {/* How It Works - 4-Step Learning Pipeline */}
        <SectionContainer
          className="bg-white/[0.01] border-y border-white/5"
          badge={
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full clay-pill text-foreground text-xs font-mono tracking-wider uppercase backdrop-blur-md">
              <Sparkles className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>How MindScape Works</span>
            </div>
          }
          title={
            <h2>
              From raw notes to{' '}
              <span className="text-accent">
                clear knowledge maps
              </span>
            </h2>
          }
          subtitle="Four simple steps that turn files, videos, and topics into interactive visual maps."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 items-stretch">
            <ProcessStep
              stepNumber={1}
              icon={Paperclip}
              tag="STEP 1"
              title="Add Your Sources"
              explanation="Start with a topic, or add PDFs, videos, web links, and images into one place."
              microDetail="PDFs · Videos · Links · Text"
              clayClass="clay-card-cyan"
              bubbleBg="bg-cyan-500/15 border-cyan-400/25 text-cyan-300"
              bubbleColor="shadow-none"
              glowColor="bg-cyan-500/10"
              beadBg="bg-gradient-to-br from-cyan-500 to-blue-600"
              accentColor="text-cyan-300"
              floatClass=""
            />
            <ProcessStep
              stepNumber={2}
              icon={Gauge}
              tag="STEP 2"
              title="Find Key Ideas"
              explanation="MindScape reads your content and pulls out main ideas, terms, and subtopics."
              microDetail="Key Concepts & Structure"
              clayClass="clay-card-violet"
              bubbleBg="bg-violet-500/15 border-violet-400/25 text-violet-300"
              bubbleColor="shadow-none"
              glowColor="bg-violet-500/10"
              beadBg="bg-gradient-to-br from-violet-500 to-purple-700"
              accentColor="text-violet-300"
              floatClass=""
            />
            <ProcessStep
              stepNumber={3}
              icon={Sparkles}
              tag="STEP 3"
              title="Build the Map"
              explanation="AI connects related ideas into clear branches with helpful explanations."
              microDetail="Connected Subtopics"
              clayClass="clay-card-pink"
              bubbleBg="bg-fuchsia-500/15 border-fuchsia-400/25 text-fuchsia-300"
              bubbleColor="shadow-none"
              glowColor="bg-fuchsia-500/10"
              beadBg="bg-gradient-to-br from-fuchsia-500 to-purple-700"
              accentColor="text-fuchsia-300"
              floatClass=""
            />
            <ProcessStep
              stepNumber={4}
              icon={Network}
              tag="STEP 4"
              title="Explore & Practice"
              explanation="Click any node to explore concepts — sign in free to chat with AI, take practice quizzes, or expand sub-maps."
              microDetail="Canvas · Chat · Quizzes"
              clayClass="clay-card-emerald"
              bubbleBg="bg-emerald-500/15 border-emerald-400/25 text-emerald-300"
              bubbleColor="shadow-none"
              glowColor="bg-emerald-500/10"
              beadBg="bg-gradient-to-br from-emerald-500 to-teal-700"
              accentColor="text-emerald-300"
              floatClass=""
              isLast={true}
            />
          </div>
        </SectionContainer>

        {/* FAQ Section - Common questions */}
        <FAQSection />

        {/* Stats Counter - Animated platform metrics */}
        <StatsCounter />
      </div>

      <AnimatePresence>
        {showScrollTop && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="fixed bottom-24 right-6 z-[100]">
            <Button
              type="button"
              onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Scroll back to top"
              className="group flex flex-col items-center justify-center gap-0.5 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg p-0"
            >
              <ArrowUp className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" aria-hidden="true" />
              <span className="text-[10px] font-bold uppercase tracking-tight">Top</span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setIsChatOpen(true)}
        aria-label="Open AI chat assistant"
        className="fixed bottom-6 right-6 rounded-full clay-btn-primary p-4 text-white shadow-lg transition-transform hover:scale-105 active:scale-95 z-50"
      >
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </button>

      <ErrorBoundary sectionName="Chat Panel">
        <DeferredChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} topic={topic} />
      </ErrorBoundary>
    </div>
  );
}
