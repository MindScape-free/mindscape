'use client';

import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ghostGetMapCount } from '@/lib/ghost-storage';
import { cn } from '@/lib/utils';
import { parsePdfContent } from '@/lib/pdf-processor';
import { safeSetItem } from '@/lib/storage';
import { resizeImage } from '@/lib/image-processor';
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
import { OnboardingWizard, TRIGGER_ONBOARDING_EVENT } from '@/components/onboarding-wizard';
import { trackGenerationStart } from '@/lib/tracker';
import { analytics } from '@/lib/tracker';
import { ErrorBoundary } from '@/components/error-boundary';

import dynamic from 'next/dynamic';
import { useMultiSource } from '@/hooks/use-multi-source';
import { MultiSourceInput } from '@/components/mind-map/MultiSourceInput';
import { SourcePillList } from '@/components/mind-map/SourcePillList';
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

const HERO_CONTENT_OPTIONS = [
  {
    headlineLine1: "Turn complex data into",
    headlineLine2: "structured knowledge.",
    subheadline: "Convert PDFs, videos, websites, and text into interactive mind maps using deterministic analysis + AI."
  },
  {
    headlineLine1: "Synthesize chaos into",
    headlineLine2: "visual clarity.",
    subheadline: "Ingest dense documents and leverage deterministic AI to instantly generate interactive, explorable knowledge graphs."
  },
  {
    headlineLine1: "Structure the",
    headlineLine2: "unstructured.",
    subheadline: "Combine strict structural extraction with AI synthesis to prevent hallucinations and accelerate deep learning."
  },
  {
    headlineLine1: "Don't just read data—",
    headlineLine2: "explore it.",
    subheadline: "MindScape maps the hidden structures within your content to create interactive, visual learning graphs."
  },
  {
    headlineLine1: "See the bigger picture,",
    headlineLine2: "instantly.",
    subheadline: "Turn any source into an accurate mind map. Master complex topics faster through interactive visual learning."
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
  fileInputRef: React.RefObject<HTMLInputElement>;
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
  const [mounted, setMounted] = useState(false);
  const topicInputRef = useRef<HTMLInputElement>(null);
  const [uploadedUrl, setUploadedUrl] = useState<{ name: string; type: 'youtube' | 'website'; url: string } | null>(null);
  const [uploadedFile, setUploadedFile] = useState<any>(null);
  const [uploadedFile2, setUploadedFile2] = useState<any>(null);
  const [uploadTarget, setUploadTarget] = useState<'file1' | 'file2'>('file1');
  const [, setPdfProgress] = useState<any>(null);
  const { user, supabase } = useAuth();
  const [ghostCount, setGhostCount] = useState<number>(0);
  const [ghostDismissed, setGhostDismissed] = useState<boolean>(false);

  useEffect(() => {
    if (!user) {
      setGhostCount(ghostGetMapCount());
    }
  }, [user]);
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
    // Defer state updates to avoid cascading render warning
    const id = setTimeout(() => {
      setContentIndex(Math.floor(Math.random() * HERO_CONTENT_OPTIONS.length));
      setMounted(true);
    }, 0);

    const interval = setInterval(() => {
      setContentIndex((prev) => (prev + 1) % HERO_CONTENT_OPTIONS.length);
    }, 60000);
    return () => {
      clearTimeout(id);
      clearInterval(interval);
    };
  }, []);

  const currentContent = HERO_CONTENT_OPTIONS[contentIndex];

  const isCompareMode = activeMode === 'compare';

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

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (activeMode === 'multi') {
      Array.from(event.target.files || []).forEach(f => addFile(f));
      event.target.value = '';
      onScrollToInput?.();
      return;
    }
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
          content = await resizeImage(rawBase64, 2048, 0.8);
        } catch (resizeErr) {
          console.warn('Image resize failed, using original:', resizeErr);
          content = rawBase64;
        }
      } else if (file.type === 'application/pdf') {
        type = 'pdf';
        const arrayBuffer = await file.arrayBuffer();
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
    } catch (err) {
      toast({ title: "Upload Failed", variant: "destructive" });
    }
  };

  return (
    <section className="relative mx-auto max-w-7xl px-6 pt-[58px] pb-24">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center text-center">
        <Badge variant="outline" className="mb-6 px-4 py-1.5 border-primary/30 bg-primary/5 text-primary-foreground backdrop-blur-md">
          <Sparkles className="w-3.5 h-3.5 mr-2" />
          Visual Intelligence Engine
        </Badge>

        <motion.h1 className="grid text-3xl sm:text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-bold tracking-tight mb-6 min-h-[120px] md:min-h-[160px] w-full items-center justify-center [perspective:1200px]">
          <AnimatePresence>
            <motion.div
              key={`headline-${contentIndex}`}
              initial={{ opacity: 0, y: 30, scale: 0.95, filter: 'blur(12px)', rotateX: 8 }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', rotateX: 0 }}
              exit={{ opacity: 0, y: -30, scale: 1.03, filter: 'blur(12px)', rotateX: -5 }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              style={{ gridArea: '1 / 1', transformStyle: 'preserve-3d' }}
              className="flex flex-col justify-center items-center w-full"
            >
              <div className="bg-clip-text text-transparent bg-gradient-to-b from-white to-white/60 leading-tight py-2 px-4">
                {currentContent.headlineLine1} <br />
                <span className="text-primary whitespace-nowrap">{currentContent.headlineLine2}</span>
              </div>
            </motion.div>
          </AnimatePresence>
        </motion.h1>

        <div className="grid min-h-[100px] md:min-h-[60px] mb-12 max-w-2xl mx-auto w-full items-center justify-center [perspective:800px]">
          <AnimatePresence>
            {mounted && (
              <motion.p
                key={`subhead-${contentIndex}`}
                initial={{ opacity: 0, y: 20, filter: 'blur(8px)', rotateX: 5 }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)', rotateX: 0 }}
                exit={{ opacity: 0, y: -20, filter: 'blur(8px)', rotateX: -3 }}
                transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
                style={{ gridArea: '1 / 1', transformStyle: 'preserve-3d' }}
                className="flex items-center justify-center text-zinc-400 text-lg md:text-xl leading-relaxed text-center w-full px-4"
              >
                {currentContent.subheadline}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Unauthenticated Ghost Map Recovery Prompt */}
        {mounted && !user && ghostCount > 0 && !ghostDismissed && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-4xl mx-auto mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4 text-amber-200"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-white">You have {ghostCount} unsaved mind map{ghostCount > 1 ? 's' : ''} in this browser</p>
                <p className="text-xs text-amber-300/80">Resume working on your map or create a free account to save permanently.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link href="/canvas" className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all">
                Resume Canvas
              </Link>
              <Link href="/login?redirect=/canvas" className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium border border-white/10 transition-all">
                Sign Up to Save
              </Link>
              <button onClick={() => setGhostDismissed(true)} className="p-1.5 text-zinc-400 hover:text-white" title="Dismiss">
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}



        <div className="w-full max-w-4xl mx-auto relative rounded-[2.75rem] clay-card-hero-permanent p-3.5 md:p-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col md:flex-row items-center justify-between gap-3 px-2 pt-1 pb-1">
              <div className="flex items-center gap-1.5 p-1.5 clay-inset rounded-full">
                {[
                  { id: 'single', label: 'Create Map' },
                  { id: 'compare', label: 'Compare Topics' },
                  { id: 'multi', label: 'Combine Sources' }
                ].map((m) => (
                  <Button
                    key={m.id}
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "rounded-full text-[10px] font-orbitron font-extrabold tracking-wider uppercase px-4 h-8 transition-all duration-300",
                      activeMode === m.id ? "clay-pill-active text-white shadow-md" : "text-zinc-400 hover:text-zinc-200"
                    )}
                    onClick={() => handleModeChange(m.id as any)}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>

              {/* Advanced options — hidden for ghost users to reduce cognitive load */}
              {user && (
              <div className="flex items-center gap-2">
                <Select value={depth} onValueChange={setDepth}>
                  <SelectTrigger className="w-auto h-9 border border-white/10 bg-black/40 text-[10px] font-orbitron font-extrabold uppercase tracking-widest text-zinc-300 rounded-full hover:bg-black/60 px-4">
                    <List className="w-3.5 h-3.5 mr-2" />
                    <span>{DEPTHS.find(d => d.id === depth)?.label || 'Depth'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {DEPTHS.map(d => (
                      <SelectItem key={d.id} value={d.id} className="text-[11px] font-bold uppercase py-3">{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={persona} onValueChange={setPersona}>
                  <SelectTrigger className="w-auto h-9 border border-white/10 bg-black/40 text-[10px] font-orbitron font-extrabold uppercase tracking-widest text-zinc-300 rounded-full hover:bg-black/60 px-4">
                    <Bot className="w-3.5 h-3.5 mr-2" />
                    <span>{PERSONAS.find(p => p.id === persona)?.label || 'Persona'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {PERSONAS.map(p => (
                      <SelectItem key={p.id} value={p.id} className="text-[11px] font-bold uppercase py-3">{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={lang} onValueChange={setLang}>
                  <SelectTrigger className="w-auto h-9 border border-white/10 bg-black/40 text-[10px] font-orbitron font-extrabold uppercase tracking-widest text-zinc-300 rounded-full hover:bg-black/60 px-4">
                    <Globe className="w-3.5 h-3.5 mr-2" />
                    <span>{languages.find(l => l.code === lang)?.name || 'Language'}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {languages.map(l => (
                      <SelectItem key={l.code} value={l.code} className="text-[10px] font-bold uppercase">{l.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              )}
            </div>

            <div className="p-2 relative">
              {activeMode === 'multi' ? (
                <>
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
                </>
              ) : (
                <div className="relative flex items-center gap-2">
                  <div className={cn("relative flex-1 flex", isCompareMode ? "flex-col sm:flex-row gap-3" : "flex-row")}>
                    <div className="relative flex-1">
                      {/* Provider Selector on the Left — hidden for ghost users */}
                      {user && (
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10 flex items-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            {(() => {
                              const meta = getProviderMeta(config.provider);
                              return (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className={cn(
                                    "h-9 px-3 rounded-full text-xs font-orbitron font-extrabold gap-1.5 transition-all border select-none",
                                    meta.badgeClass
                                  )}
                                  title={`Active Provider: ${meta.label}. Click to switch.`}
                                >
                                  <div className={cn("w-2 h-2 rounded-full", meta.dotGlowClass)} />
                                  <span className="font-orbitron tracking-wider">
                                    {meta.shortCode}
                                  </span>
                                </Button>
                              );
                            })()}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-40 z-[110]">
                            {AI_PROVIDER_ORDER.map((providerId) => {
                              const meta = AI_PROVIDER_META[providerId];
                              const isActive = config.provider === providerId;
                              return (
                                <DropdownMenuItem
                                  key={providerId}
                                  onClick={() => updateConfig({ provider: providerId })}
                                  className={cn(
                                    "text-xs font-bold font-orbitron uppercase tracking-wider gap-2 px-3 py-2 cursor-pointer",
                                    isActive ? meta.menuActiveClass : "text-zinc-400"
                                  )}
                                >
                                  <div className={cn("w-1.5 h-1.5 rounded-full", meta.dotClass)} />
                                  {meta.label}
                                </DropdownMenuItem>
                              );
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      )}
                      <input
                        ref={topicInputRef}
                        placeholder={isCompareMode ? 'First topic...' : 'Enter topic or URL...'}
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        className={cn(
                          "w-full h-16 rounded-full clay-inset pr-14 text-zinc-100 outline-none placeholder:text-zinc-500 text-base md:text-lg font-medium transition-all",
                          user ? "pl-20" : "pl-6"
                        )}
                        onKeyDown={(e) => e.key === 'Enter' && handleInternalSubmit()}
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                        {uploadedFile && (
                          <Badge variant="secondary" className="clay-btn bg-primary/20 text-primary-foreground border-primary/30 h-9 px-3 rounded-xl">
                            <span className="max-w-[80px] truncate text-[10px] font-bold uppercase">{uploadedFile.name}</span>
                            <X className="h-3 w-3 ml-2 cursor-pointer" onClick={(e) => { e.stopPropagation(); setUploadedFile(null); }} />
                          </Badge>
                        )}
                        {uploadedUrl && (
                          <Badge variant="secondary" className="clay-btn bg-primary/20 text-primary-foreground border-primary/30 h-9 px-3 rounded-xl">
                            <span className="max-w-[120px] truncate text-[10px] font-bold uppercase">{uploadedUrl.name}</span>
                            <X className="h-3 w-3 ml-2 cursor-pointer" onClick={(e) => { e.stopPropagation(); setUploadedUrl(null); }} />
                          </Badge>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => handleFileIconClick('file1')} className="clay-btn rounded-xl text-zinc-400 hover:text-white h-10 w-10 border border-white/10 bg-white/5 flex items-center justify-center">
                          <Paperclip className="h-5 w-5" />
                        </Button>
                      </div>
                    </div>

                    {isCompareMode && (
                      <div className="relative flex-1">
                        <input
                          placeholder="Second topic..."
                          value={topic2}
                          onChange={(e) => setTopic2(e.target.value)}
                          className="w-full h-16 rounded-full clay-inset px-8 text-zinc-100 outline-none placeholder:text-zinc-500 text-base md:text-lg font-medium transition-all"
                          onKeyDown={(e) => e.key === 'Enter' && handleInternalSubmit()}
                        />
                         <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                            {uploadedFile2 && (
                              <Badge variant="secondary" className="clay-btn bg-primary/20 text-primary-foreground border-primary/30 h-9 px-3 rounded-xl">
                                <span className="max-w-[80px] truncate text-[10px] font-bold uppercase">{uploadedFile2.name}</span>
                                <X className="h-3 w-3 ml-2 cursor-pointer" onClick={(e) => { e.stopPropagation(); setUploadedFile2(null); }} />
                              </Badge>
                            )}
                            <Button variant="ghost" size="icon" onClick={() => handleFileIconClick('file2')} className="clay-btn rounded-xl text-zinc-400 hover:text-white h-10 w-10 border border-white/10 bg-white/5 flex items-center justify-center">
                              <Paperclip className="h-5 w-5" />
                            </Button>
                          </div>
                      </div>
                    )}
                  </div>
                  <Button
                    onClick={handleInternalSubmit}
                    disabled={isGenerating || (isCompareMode ? (!topic && !uploadedFile && !topic2 && !uploadedFile2) : (!topic && !uploadedFile && !uploadedUrl))}
                    className="clay-btn-primary h-16 px-8 rounded-full md:rounded-[2rem] text-white font-orbitron font-extrabold text-xs md:text-sm uppercase tracking-wider flex items-center gap-2.5 shrink-0 select-none cursor-pointer"
                    aria-label="Generate Mind Map"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Generating...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-5 h-5 text-white" />
                        <span className="hidden sm:inline">{isCompareMode ? 'Compare Topics' : 'Generate Mind Map'}</span>
                        <span className="sm:hidden">{isCompareMode ? 'Compare' : 'Generate'}</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
        <input type="file" ref={fileInputRef} className="hidden" multiple onChange={handleFileUpload} />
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
    <div ref={scrollRef} className="min-h-screen flex flex-col bg-[#0A0A0A] overflow-y-auto overflow-x-hidden relative">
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

        {/* How It Works - 4-Step Intelligence Pipeline */}
        <SectionContainer
          className="bg-white/[0.01] border-y border-white/5"
          badge={
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full clay-pill text-zinc-300 text-xs font-mono tracking-wider uppercase backdrop-blur-md shadow-sm">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span>4-Step Intelligence Pipeline</span>
            </div>
          }
          title={
            <span>
              From raw media to{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-violet-400 to-fuchsia-400">
                explorable knowledge
              </span>
            </span>
          }
          subtitle="A deterministic cognitive engine that parses, synthesizes, and maps your media into interconnected mental landscapes."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 items-stretch [perspective:1000px]">
            <ProcessStep
              stepNumber={1}
              icon={Paperclip}
              tag="INPUT"
              title="Multi-Source Ingestion"
              explanation="Ingest and merge research papers, lecture recordings, articles, diagrams, and text into a unified knowledge stream."
              microDetail="PDFs · Videos · URLs · OCR"
              clayClass="clay-card-cyan"
              bubbleBg="bg-cyan-500/20 border-cyan-400/30 text-cyan-300"
              bubbleColor="shadow-[0_8px_20px_-4px_rgba(6,182,212,0.5)]"
              glowColor="bg-cyan-500/20"
              beadBg="bg-gradient-to-br from-cyan-400 to-blue-600"
              accentColor="text-cyan-400"
              floatClass="animate-clay-float-1"
            />
            <ProcessStep
              stepNumber={2}
              icon={Gauge}
              tag="PARSING"
              title="Cognitive Parsing"
              explanation="Deterministic algorithms extract foundational concepts, key definitions, core keywords, and hierarchical structures."
              microDetail="Entity & Hierarchy Mapping"
              clayClass="clay-card-violet"
              bubbleBg="bg-violet-500/20 border-violet-400/30 text-violet-300"
              bubbleColor="shadow-[0_8px_20px_-4px_rgba(139,92,246,0.5)]"
              glowColor="bg-violet-500/20"
              beadBg="bg-gradient-to-br from-violet-400 to-indigo-600"
              accentColor="text-violet-400"
              floatClass="animate-clay-float-2"
            />
            <ProcessStep
              stepNumber={3}
              icon={Sparkles}
              tag="REASONING"
              title="Neural Synthesis"
              explanation="High-reasoning AI models construct multi-layered concept schemas, prerequisite dependencies, and deep explanations."
              microDetail="Streaming Schema Engine"
              clayClass="clay-card-pink"
              bubbleBg="bg-pink-500/20 border-pink-400/30 text-pink-300"
              bubbleColor="shadow-[0_8px_20px_-4px_rgba(236,72,153,0.5)]"
              glowColor="bg-pink-500/20"
              beadBg="bg-gradient-to-br from-pink-400 to-rose-600"
              accentColor="text-pink-400"
              floatClass="animate-clay-float-3"
            />
            <ProcessStep
              stepNumber={4}
              icon={Network}
              tag="EXPLORATION"
              title="Interactive Exploration"
              explanation="Navigate your mental landscape in dynamic 2D canvas, metro roadmaps, deep-dive node inspectors, or 3D celestial cosmos."
              microDetail="Infinite Canvas & Subgraphs"
              clayClass="clay-card-amber"
              bubbleBg="bg-amber-500/20 border-amber-400/30 text-amber-300"
              bubbleColor="shadow-[0_8px_20px_-4px_rgba(245,158,11,0.5)]"
              glowColor="bg-amber-500/20"
              beadBg="bg-gradient-to-br from-amber-400 to-orange-600"
              accentColor="text-amber-400"
              floatClass="animate-clay-float-1"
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
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} className="fixed bottom-28 right-8 z-[100]">
            <Button onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} className="group flex flex-col items-center gap-1 h-20 w-14 rounded-full bg-primary text-white shadow-2xl p-0">
              <ArrowUp className="w-5 h-5 group-hover:-translate-y-1 transition-transform" />
              <span className="text-[9px] font-black uppercase tracking-tighter">GO TOP</span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <button onClick={() => setIsChatOpen(true)} className="fixed bottom-6 right-6 rounded-full bg-primary p-4 text-white shadow-2xl transition-transform hover:scale-110 active:scale-95 z-50">
        <Sparkles className="h-6 w-6" />
      </button>

      <ErrorBoundary sectionName="Chat Panel">
        <ChatPanel isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} topic={topic} />
      </ErrorBoundary>
      <OnboardingWizard />
    </div>
  );
}
