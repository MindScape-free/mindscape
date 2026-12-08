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
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ghostGetMapCount } from '@/lib/ghost-storage';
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
import { Badge } from '@/components/ui/badge';
import { useAuth, useUser } from '@/lib/auth-context';
import { useAIConfig } from '@/contexts/ai-config-context';
import { AI_PROVIDER_META, AI_PROVIDER_ORDER, getProviderMeta } from '@/lib/ai-provider-helpers';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TRIGGER_ONBOARDING_EVENT } from '@/components/onboarding-wizard';
import { trackGenerationStart } from '@/lib/tracker';
import { analytics } from '@/lib/tracker';
import { ErrorBoundary } from '@/components/error-boundary';

import dynamic from 'next/dynamic';
import { useMultiSource } from '@/hooks/use-multi-source';
import { MultiSourceInput } from '@/components/mind-map/MultiSourceInput';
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

const ChatPanel = dynamic(() => import('@/components/chat-panel').then(mod => mod.ChatPanel), {
  ssr: false,
  loading: () => null
});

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
const getClientMounted = () => true;
const getServerMounted = () => false;
const getClientGhostCount = () => ghostGetMapCount();
const getServerGhostCount = () => 0;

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
function Hero({
  onGenerate,
  onCompare,
  onMultiGenerate,
  lang,
  setLang,
  isGenerating,
  fileInputRef,
  depth,
  setDepth,
  persona,
  setPersona,
  onActiveModeChange,
  topic,
  setTopic,
  selectedSource,
  onScrollToInput,
}: {
  onGenerate: (
    topic: string,
    fileInfo?: { name: string; type: string; content: string; originalContent?: string },
    urlInfo?: { name: string; type: 'youtube' | 'website'; url: string } | null
  ) => void;
  onCompare: (topic1: string, topic2: string, file1?: any, file2?: any) => void;
  onMultiGenerate: (mergedContent: string, topic: string) => void;
  lang: string;
  setLang: (lang: string) => void;
  isGenerating: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  depth: string;
  setDepth: (depth: string) => void;
  persona: string;
  setPersona: (persona: string) => void;
  onActiveModeChange: (mode: 'single' | 'compare' | 'multi') => void;
  topic: string;
  setTopic: (topic: string) => void;
  selectedSource: { type: string; timestamp: number } | null;
  onScrollToInput?: () => void;
}) {
  const [topic2, setTopic2] = useState('');
  const [activeMode, setActiveMode] = useState<'single' | 'compare' | 'multi'>('single');
  const [contentIndex, setContentIndex] = useState(0);
  const shouldReduceMotion = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeNoop, getClientMounted, getServerMounted);
  const topicInputRef = useRef<HTMLInputElement>(null);
  const [uploadedUrl, setUploadedUrl] = useState<{ name: string; type: 'youtube' | 'website'; url: string } | null>(null);
  const [uploadedFile, setUploadedFile] = useState<any>(null);
  const [uploadedFile2, setUploadedFile2] = useState<any>(null);
  const [uploadTarget, setUploadTarget] = useState<'file1' | 'file2'>('file1');
  const [, setPdfProgress] = useState<any>(null);
  const { user } = useAuth();
  const storedGhostCount = useSyncExternalStore(subscribeNoop, getClientGhostCount, getServerGhostCount);
  const ghostCount = user ? 0 : storedGhostCount;
  const [ghostDismissed, setGhostDismissed] = useState<boolean>(false);
  const { toast } = useToast();
  const { config, updateConfig } = useAIConfig();
  const isSetupComplete = !!user && !!(config?.pollinationsApiKey || config?.openrouterApiKey || config?.nvidiaApiKey || config?.freellmapiApiKey || config?.provider === 'freellmapi');
  // Ghost mode: unauthenticated users can still generate via ghost-actions
  const isGhostUser = !user;

  const { sources, addSource, addFile, removeSource, buildPayload, contextUsage, canGenerate, clearSources } = useMultiSource({
    apiKey: config.pollinationsApiKey || config.openrouterApiKey || config.nvidiaApiKey || config.freellmapiApiKey,
    userId: user?.id
  });

  useEffect(() => {
    if (!selectedSource) return;
    const { type } = selectedSource;
    
    // Delay state change and trigger focus/file input until scroll completes (600ms)
    const scrollTimer = setTimeout(() => {
      if (type === 'pdf') {
        setActiveMode('single');
        onActiveModeChange('single');
        setUploadTarget('file1');
        setTimeout(() => {
          fileInputRef.current?.click();
        }, 50);
      } else if (type === 'image') {
        setActiveMode('single');
        onActiveModeChange('single');
        setUploadTarget('file1');
        setTimeout(() => {
          fileInputRef.current?.click();
        }, 50);
      } else if (type === 'youtube') {
        setActiveMode('single');
        onActiveModeChange('single');
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 50);
      } else if (type === 'website') {
        setActiveMode('single');
        onActiveModeChange('single');
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 50);
      } else if (type === 'text') {
        setActiveMode('single');
        onActiveModeChange('single');
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 50);
      } else if (type === 'multi') {
        setActiveMode('multi');
        onActiveModeChange('multi');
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

  const isCompareMode = activeMode === 'compare';

  // Mode = context (quiet). Hint copy explains each mode in plain language.
  const MODES = [
    { id: 'single', label: 'Create Map', hint: 'Topic, link, or file' },
    { id: 'compare', label: 'Compare Topics', hint: 'Two topics, side by side' },
    { id: 'multi', label: 'Combine Sources', hint: 'Merge PDFs, links & notes' },
  ] as const;

  const handleModeChange = (mode: 'single' | 'compare' | 'multi') => {
    setActiveMode(mode);
    onActiveModeChange(mode);
  };

  const handleInternalSubmit = () => {
    // Ghost mode: let unauthenticated users generate maps
    if (!isSetupComplete && !isGhostUser) {
      window.dispatchEvent(new CustomEvent(TRIGGER_ONBOARDING_EVENT));
      return;
    }
    // Track ghost generation attempt
    if (isGhostUser) {
      analytics.trackGenerationAttempted(
        uploadedFile?.type || (uploadedUrl?.type) || 'text',
        true
      );
    }
    if (isCompareMode) {
      if (!topic.trim() && !uploadedFile && !topic2.trim() && !uploadedFile2) {
        toast({ variant: 'destructive', title: 'Topics Required', description: 'Please enter topics or attach files.' });
        return;
      }

      // Input validation for text topics
      const TOPIC_MIN_LEN = 2;
      const TOPIC_MAX_LEN = 200;
      const SPECIAL_CHAR_RE = /[!@#$%^&*()_+=\[\]{};':"\\|,.<>\/?`~]/;

      const validateTopic = (t: string, label: string): boolean => {
        if (!t.trim()) return true; // empty is OK if file attached
        const trimmed = t.trim();
        if (trimmed.length < TOPIC_MIN_LEN) {
          toast({ variant: 'destructive', title: `${label} Too Short`, description: `Must be at least ${TOPIC_MIN_LEN} characters.` });
          return false;
        }
        if (trimmed.length > TOPIC_MAX_LEN) {
          toast({ variant: 'destructive', title: `${label} Too Long`, description: `Must be under ${TOPIC_MAX_LEN} characters.` });
          return false;
        }
        if (SPECIAL_CHAR_RE.test(trimmed)) {
          toast({ variant: 'destructive', title: `Invalid ${label}`, description: 'Avoid special characters like !@#$%^&*().' });
          return false;
        }
        return true;
      };

      if (!validateTopic(topic, 'Topic A') || !validateTopic(topic2, 'Topic B')) return;
      
      const cleanName = (t: string, f?: any) => {
        if (t.trim()) return t.trim();
        if (f?.name) return f.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, ' ');
        return 'Topic';
      };

      onCompare(cleanName(topic, uploadedFile), cleanName(topic2, uploadedFile2), uploadedFile, uploadedFile2);
    } else {
      if (!topic && !uploadedFile && !uploadedUrl) return;
      onGenerate(topic, uploadedFile, uploadedUrl);
    }
  };

  const handleFileIconClick = (target: 'file1' | 'file2' = 'file1') => {
    setUploadTarget(target);
    fileInputRef.current?.click();
  };

  const processFiles = async (fileList: File[]) => {
    if (!fileList.length) return;
    if (activeMode === 'multi') {
      fileList.forEach(f => addFile(f));
      onScrollToInput?.();
      return;
    }
    const file = fileList[0];
    try {
      let content = '';
      let type: 'text' | 'pdf' | 'image' = 'text';
      if (file.type.startsWith('image/')) {
        if (file.size > 20 * 1024 * 1024) {
          toast({ title: "Image Too Large", description: "Max 20MB", variant: "destructive" });
          return;
        }
        type = 'image';
        const rawBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });

        // Resize before storage to stay under sessionStorage limits
        try {
          const { resizeImage } = await import('@/lib/image-processor');
          content = await resizeImage(rawBase64, 2048, 0.8);
        } catch (resizeErr) {
          console.warn('Image resize failed, using original:', resizeErr);
          content = rawBase64;
        }
      } else if (file.type === 'application/pdf') {
        type = 'pdf';
        const arrayBuffer = await file.arrayBuffer();
        const { parsePdfContent } = await import('@/lib/pdf-processor');
        const { content: text } = await parsePdfContent(arrayBuffer, (p) => setPdfProgress(p));
        content = text;
      } else {
        content = await file.text();
      }
      const data = { name: file.name, type, content };
      if (uploadTarget === 'file2') {
        setUploadedFile2(data);
      } else {
        setUploadedFile(data);
        // Focus the text input so user can type prompt immediately
        setTimeout(() => {
          topicInputRef.current?.focus();
        }, 100);
      }
      onScrollToInput?.();
    } catch {
      toast({
        title: "Couldn't read that file",
        description: "Please try another PDF, image, or text file.",
        variant: "destructive"
      });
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

    const files = Array.from(event.dataTransfer.files || []);
    if (files.length) {
      await processFiles(files);
      return;
    }

    const raw = event.dataTransfer.getData('text/plain') || event.dataTransfer.getData('text/uri-list');
    const dropped = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith('#')) || '';
    if (!dropped) return;

    if (activeMode === 'multi') {
      addSource(dropped);
      onScrollToInput?.();
      return;
    }
    if (activeMode === 'compare') {
      if (!topic.trim()) setTopic(dropped);
      else setTopic2(dropped);
      return;
    }
    setTopic(dropped);
    setTimeout(() => topicInputRef.current?.focus(), 100);
  };

  return (
    <section className="relative mx-auto max-w-7xl px-4 sm:px-6 pt-10 sm:pt-[58px] pb-16 sm:pb-24">
      <motion.div
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="flex flex-col items-center text-center"
      >
        <Badge variant="outline" className="mb-5 px-4 py-1.5 border-primary/30 bg-primary/10 text-violet-200 backdrop-blur-md">
          <Sparkles className="w-3.5 h-3.5 mr-2 text-accent" aria-hidden="true" />
          AI Visual Learning Engine
        </Badge>

        <h1 className="grid text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-4 sm:mb-6 min-h-[100px] md:min-h-[140px] w-full items-center justify-center">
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

        <div className="grid min-h-[60px] mb-8 sm:mb-12 max-w-2xl mx-auto w-full items-center justify-center">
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

        {/* Unauthenticated Ghost Map Recovery Prompt */}
        {mounted && !user && ghostCount > 0 && !ghostDismissed && (
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl mx-auto mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4 text-amber-200"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-300 shrink-0">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-foreground">You have {ghostCount} unsaved mind map{ghostCount > 1 ? 's' : ''} in this browser</p>
                <p className="text-xs text-amber-200/90">Resume working on your map or create a free account to save it.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link href="/canvas" className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors">
                Resume Canvas
              </Link>
              <Link href="/login?redirect=/canvas" className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-foreground text-xs font-medium border border-white/15 transition-colors">
                Sign Up to Save
              </Link>
              <button
                type="button"
                onClick={() => setGhostDismissed(true)}
                className="p-2 text-muted-foreground hover:text-foreground rounded-lg min-h-[36px] min-w-[36px] flex items-center justify-center"
                aria-label="Dismiss unsaved maps notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        <div
          className="w-full max-w-3xl mx-auto relative rounded-[1.75rem] clay-card-hero-permanent p-2.5 sm:p-3.5"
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
            <div className="flex items-center justify-between gap-3 px-1.5 pb-2.5 mb-1 border-b border-white/[0.06]">
              <div role="tablist" aria-label="Mind map mode" className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto">
                {MODES.map((m) => (
                  <Button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={activeMode === m.id}
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "shrink-0 rounded-lg px-3 sm:px-3.5 h-8 text-xs font-semibold whitespace-nowrap transition-all duration-200",
                      activeMode === m.id
                        ? "bg-primary/20 text-violet-100 ring-1 ring-inset ring-primary/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-muted-foreground hover:text-foreground hover:bg-white/[0.05]"
                    )}
                    onClick={() => handleModeChange(m.id as 'single' | 'compare' | 'multi')}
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
              <div className="flex items-center gap-1 shrink-0">
                <Select value={depth} onValueChange={setDepth}>
                  <SelectTrigger aria-label="Select map depth" className="w-auto h-8 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50">
                    <List className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span>{DEPTHS.find(d => d.id === depth)?.label || 'Depth'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {DEPTHS.map(d => (
                      <SelectItem key={d.id} value={d.id} className="text-xs font-medium py-2.5">{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={persona} onValueChange={setPersona}>
                  <SelectTrigger aria-label="Select AI persona" className="w-auto h-8 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50">
                    <Bot className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span>{PERSONAS.find(p => p.id === persona)?.label || 'Persona'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {PERSONAS.map(p => (
                      <SelectItem key={p.id} value={p.id} className="text-xs font-medium py-2.5">{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={lang} onValueChange={setLang}>
                  <SelectTrigger aria-label="Select output language" className="w-auto h-8 gap-1.5 border-0 bg-transparent text-[11px] font-semibold text-muted-foreground rounded-lg hover:bg-white/[0.06] hover:text-foreground px-2 transition-colors focus:ring-1 focus:ring-primary/50">
                    <Globe className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
                    <span>{languages.find(l => l.code === lang)?.name || 'Language'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {languages.map(l => (
                      <SelectItem key={l.code} value={l.code} className="text-xs">{l.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              )}
            </div>

            <div className="relative pt-2.5">
              {activeMode === 'multi' ? (
                <>
                  <div className={COMPOSER_WELL_CLASS}>
                    <MultiSourceInput 
                        onAdd={addSource} 
                        isGenerating={isGenerating} 
                        onGenerate={async () => {
                            const p = await buildPayload();
                            if (p) onMultiGenerate(p, topic);
                        }} 
                        onAttachFile={() => handleFileIconClick('file1')}
                        canGenerate={canGenerate}
                        sourceCount={sources.length}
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
                  {isCompareMode ? (
                    <div className={COMPOSER_WELL_CLASS}>
                      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-1">
                        <div className="relative">
                          <label htmlFor="hero-topic-input" className="sr-only">First topic to compare</label>
                          <input
                            id="hero-topic-input"
                            ref={topicInputRef}
                            placeholder="First topic..."
                            value={topic}
                            onChange={(e) => setTopic(e.target.value)}
                            className={cn(COMPOSER_FIELD_CLASS, 'pr-10')}
                            onKeyDown={(e) => e.key === 'Enter' && handleInternalSubmit()}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleFileIconClick('file1')}
                            aria-label="Attach file for first topic"
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                          >
                            <Paperclip className="h-4 w-4" />
                          </Button>
                        </div>

                        <span aria-hidden="true" className="hidden md:flex items-center justify-center h-6 w-6 mx-auto rounded-full bg-white/[0.05] border border-white/[0.08] font-orbitron text-[8px] font-black tracking-wider text-muted-foreground">
                          VS
                        </span>

                        <div className="relative">
                          <label htmlFor="hero-topic-2-input" className="sr-only">Second topic to compare</label>
                          <input
                            id="hero-topic-2-input"
                            placeholder="Second topic..."
                            value={topic2}
                            onChange={(e) => setTopic2(e.target.value)}
                            className={cn(COMPOSER_FIELD_CLASS, 'pr-10')}
                            onKeyDown={(e) => e.key === 'Enter' && handleInternalSubmit()}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleFileIconClick('file2')}
                            aria-label="Attach file for second topic"
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                          >
                            <Paperclip className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {uploadedFile && (
                            <span className={COMPOSER_CHIP_CLASS}>
                              <span className="truncate">A · {uploadedFile.name}</span>
                              <button type="button" aria-label="Remove attached file for first topic" onClick={() => setUploadedFile(null)} className="p-0.5 rounded hover:bg-white/10">
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                          {uploadedFile2 && (
                            <span className={COMPOSER_CHIP_CLASS}>
                              <span className="truncate">B · {uploadedFile2.name}</span>
                              <button type="button" aria-label="Remove attached file for second topic" onClick={() => setUploadedFile2(null)} className="p-0.5 rounded hover:bg-white/10">
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          )}
                        </div>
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
                                    <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                                    {meta.label}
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
                        <Button
                          type="button"
                          onClick={handleInternalSubmit}
                          disabled={isGenerating || (!topic && !uploadedFile && !topic2 && !uploadedFile2)}
                          className={cn(COMPOSER_CTA_CLASS, 'ml-auto w-full sm:w-auto')}
                          aria-label="Compare Topics"
                        >
                          {isGenerating ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Generating...</span>
                            </>
                          ) : (
                            <>
                              <span>Compare</span>
                              <ArrowRight className="w-4 h-4 text-white" aria-hidden="true" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className={COMPOSER_WELL_CLASS}>
                      <label htmlFor="hero-topic-input" className="sr-only">
                        Enter a topic, PDF, or URL
                      </label>
                      <input
                        id="hero-topic-input"
                        ref={topicInputRef}
                        placeholder="What do you want to understand?"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        className={COMPOSER_FIELD_CLASS}
                        onKeyDown={(e) => e.key === 'Enter' && handleInternalSubmit()}
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleFileIconClick('file1')}
                          title="Attach a PDF, image, or text file"
                          className={COMPOSER_CONTROL_CLASS}
                        >
                          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          Add file
                        </button>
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
                                    <span className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} aria-hidden="true" />
                                    {meta.label}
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
                        <Button
                          type="button"
                          onClick={handleInternalSubmit}
                          disabled={isGenerating || (!topic && !uploadedFile && !uploadedUrl)}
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
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        <input type="file" ref={fileInputRef} aria-label="Upload file for mind map" className="hidden" multiple onChange={handleFileUpload} />
      </motion.div>
    </section>
  );
}

// ---------- ROOT COMPONENT ----------
export default function Home() {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const router = useRouter();
  const [isGenerating, setIsGenerating] = useState(false);
  const [lang, setLang] = useState('en');
  const [depth, setDepth] = useState('auto');
  const [persona, setPersona] = useState('teacher');
  const [, setActiveMode] = useState<'single' | 'compare' | 'multi'>('single');
  const [topic, setTopic] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const { user } = useUser();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedSource, setSelectedSource] = useState<{ type: string; timestamp: number } | null>(null);

  const [showScrollTop, setShowScrollTop] = useState(false);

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

  const handleGenerate = async (topic: string, fileInfo?: any, urlInfo?: any) => {
    setIsGenerating(true);
    // Ghost mode: force quick depth, concise persona
    const isGhost = !user;
    let resolvedDepth = isGhost ? 'quick' : (depth === 'auto' ? resolveDepthWithConfidence(topic).depth : depth);
    if (!isGhost && fileInfo?.type && SOURCE_DEPTH_PRESETS[fileInfo.type]) resolvedDepth = SOURCE_DEPTH_PRESETS[fileInfo.type];
    if (!isGhost && urlInfo?.type && SOURCE_DEPTH_PRESETS[urlInfo.type]) resolvedDepth = SOURCE_DEPTH_PRESETS[urlInfo.type];
    const effectivePersona = isGhost ? 'concise' : persona;
    const ghostParam = isGhost ? '&ghost=true' : '';

    const websiteRegex = /^(https?:\/\/)?(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)$/;
    const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/;
    const trimmed = topic.trim();

    if (urlInfo) {
      if (urlInfo.type === 'youtube') {
        const sessionId = `yt-${Date.now()}`;
        trackGenerationStart(sessionId, {
          sourceType: 'youtube',
          mode: 'single',
          depth: getTrackerDepth(SOURCE_DEPTH_PRESETS.youtube),
          persona: effectivePersona,
          userId: user?.id
        });
        safeSetItem(`session-type-${sessionId}`, 'youtube');
        safeSetItem(`session-content-${sessionId}`, { file: urlInfo.url, text: topic });
        router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${isGhost ? 'quick' : SOURCE_DEPTH_PRESETS.youtube}&persona=${effectivePersona}${ghostParam}`);
        return;
      }
      if (urlInfo.type === 'website') {
        const sessionId = `web-${Date.now()}`;
        trackGenerationStart(sessionId, {
          sourceType: 'website',
          mode: 'single',
          depth: getTrackerDepth(SOURCE_DEPTH_PRESETS.website),
          persona: effectivePersona,
          userId: user?.id
        });
        safeSetItem(`session-type-${sessionId}`, 'website');
        safeSetItem(`session-content-${sessionId}`, { file: urlInfo.url, text: topic });
        router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${isGhost ? 'quick' : SOURCE_DEPTH_PRESETS.website}&persona=${effectivePersona}${ghostParam}`);
        return;
      }
    }

    if (youtubeRegex.test(trimmed)) {
      const normalizedYt = (trimmed.startsWith('http://') || trimmed.startsWith('https://')) ? trimmed : `https://${trimmed}`;
      const sessionId = `yt-${Date.now()}`;
      trackGenerationStart(sessionId, {
        sourceType: 'youtube',
        mode: 'single',
        depth: getTrackerDepth(SOURCE_DEPTH_PRESETS.youtube),
        persona: effectivePersona,
        userId: user?.id
      });
      safeSetItem(`session-type-${sessionId}`, 'youtube');
      safeSetItem(`session-content-${sessionId}`, { file: normalizedYt, text: '' });
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${isGhost ? 'quick' : SOURCE_DEPTH_PRESETS.youtube}&persona=${effectivePersona}${ghostParam}`);
      return;
    }

    if (websiteRegex.test(trimmed)) {
      const normalizedWeb = (trimmed.startsWith('http://') || trimmed.startsWith('https://')) ? trimmed : `https://${trimmed}`;
      const sessionId = `web-${Date.now()}`;
      trackGenerationStart(sessionId, {
        sourceType: 'website',
        mode: 'single',
        depth: getTrackerDepth(SOURCE_DEPTH_PRESETS.website),
        persona: effectivePersona,
        userId: user?.id
      });
      safeSetItem(`session-type-${sessionId}`, 'website');
      safeSetItem(`session-content-${sessionId}`, { file: normalizedWeb, text: '' });
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${isGhost ? 'quick' : SOURCE_DEPTH_PRESETS.website}&persona=${effectivePersona}${ghostParam}`);
      return;
    }

    if (fileInfo) {
      const sessionId = `vision-${Date.now()}`;
      
      trackGenerationStart(sessionId, {
        sourceType: fileInfo.type as any,
        mode: 'single',
        depth: getTrackerDepth(resolvedDepth),
        persona: effectivePersona,
        userId: user?.id
      });

      safeSetItem(`session-type-${sessionId}`, fileInfo.type);
      safeSetItem(`session-content-${sessionId}`, { file: fileInfo.content, text: topic, originalFile: fileInfo.originalContent });
      router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${ghostParam}`);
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

    router.push(`/canvas?topic=${encodeURIComponent(topic)}&lang=${lang}&depth=${resolvedDepth}&persona=${effectivePersona}${ghostParam}`);
  };

  const handleCompare = (t1: string, t2: string, f1?: any, f2?: any) => {
    setIsGenerating(true);
    const genId = `comp-${Date.now()}`;
    
    // Resolve depth: if 'auto', use 'balanced' as default for compare mode
    const resolvedDepth = depth === 'auto' ? 'balanced' : depth;
    
    trackGenerationStart(genId, {
      sourceType: (f1 || f2) ? 'image' : 'text', // simplified for tracking
      mode: 'compare',
      depth: getTrackerDepth(resolvedDepth),
      persona,
      userId: user?.id
    });

    if (f1 || f2) {
      // Use session storage for comparison with files
      safeSetItem(`session-type-${genId}`, 'compare');
      safeSetItem(`session-content-${genId}`, { 
        topic1: t1, 
        topic2: t2, 
        file1: f1?.content, 
        file2: f2?.content,
        file1Type: f1?.type,
        file2Type: f2?.type
      });
      router.push(`/canvas?sessionId=${genId}&lang=${lang}&depth=${resolvedDepth}&persona=${persona}`);
    } else {
      router.push(`/canvas?topic1=${encodeURIComponent(t1)}&topic2=${encodeURIComponent(t2)}&lang=${lang}&depth=${resolvedDepth}&persona=${persona}`);
    }
  };

  const handleMultiGenerate = (merged: string, t: string) => {
    setIsGenerating(true);
    const sessionId = `multi-${Date.now()}`;
    trackGenerationStart(sessionId, {
      sourceType: 'multi',
      mode: 'multi',
      depth: 'deep',
      persona,
      userId: user?.id
    });
    safeSetItem(`session-type-${sessionId}`, 'multi');
    safeSetItem(`session-content-${sessionId}`, { file: merged, text: t });
    router.push(`/canvas?sessionId=${sessionId}&lang=${lang}&depth=detailed&persona=${persona}`);
  };

  return (
    <div ref={scrollRef} className="min-h-screen flex flex-col bg-background overflow-y-auto overflow-x-hidden relative">
      <Hero 
        onGenerate={handleGenerate} 
        onCompare={handleCompare} 
        onMultiGenerate={handleMultiGenerate}
        lang={lang} setLang={setLang} depth={depth} setDepth={setDepth}
        persona={persona} setPersona={setPersona} isGenerating={isGenerating}
        fileInputRef={fileInputRef}
        onActiveModeChange={setActiveMode} topic={topic} setTopic={setTopic}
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
              explanation="Click any node to learn more, chat with AI, take practice quizzes, or expand sub-maps."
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
        <ChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} topic={topic} />
      </ErrorBoundary>
    </div>
  );
}
