'use client';

import { useState, useEffect, useMemo, useRef, useCallback, type ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Button } from './ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  X,
  Download,
  Loader2,
  AudioLines,
  List,
  AlignLeft,
  Gauge,
  Pause,
  Play,
  RotateCcw
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useTextToSpeech } from '@/hooks/use-text-to-speech';
import { useSummaryVoicePack } from '@/hooks/use-summary-voice-pack';
import { PACK_VOICES, splitSummaryIntoSpeechChunks, type PackVoice } from '@/lib/summary-voice-pack';
import { getCachedSummary, setCachedSummary } from '@/lib/summary-cache';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

function SummaryAction({ label, icon, children, disabled, portalContainer, open, onOpenChange }: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  portalContainer: HTMLElement | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={label}
          title={label}
          disabled={disabled}
          className="text-muted-foreground data-[state=open]:border-primary/40 data-[state=open]:bg-primary/15 data-[state=open]:text-primary"
        >
          {icon}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        portalContainer={portalContainer}
        side="left"
        align="start"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          onOpenChange(false);
        }}
        sideOffset={8}
        collisionPadding={12}
        className="z-[220] w-52 max-w-[calc(100vw-5rem)] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto motion-reduce:animate-none"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface SummaryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  summary: string;
  cacheKey?: string;
  isLoading?: boolean;
  isRefreshing?: boolean;
  onReload?: () => void;
}

export function SummaryDialog({
  isOpen,
  onClose,
  title,
  summary,
  cacheKey,
  isLoading = false,
  isRefreshing = false,
  onReload,
}: SummaryDialogProps) {
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(null);
  const [openAction, setOpenAction] = useState<string | null>(null);
  const actionProps = (action: string) => ({
    portalContainer: menuContainer,
    open: openAction === action,
    onOpenChange: (open: boolean) => setOpenAction((current) => open ? action : current === action ? null : current),
  });
  const { toast } = useToast();
  const [viewMode, setViewMode] = useState<'paragraph' | 'bullets'>('bullets');
  const [speechRate, setSpeechRate] = useState(1);
  const [selectedVoice, setSelectedVoice] = useState<PackVoice>('af_heart');
  const [isDownloading, setIsDownloading] = useState(false);
  const [browserOnly, setBrowserOnly] = useState(false);
  const [isPreparingLocal, setIsPreparingLocal] = useState(false);
  const [cachedSummaryText, setCachedSummaryText] = useState('');
  const narrationRequest = useRef(0);
  const onChunkEndRef = useRef<(() => void) | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedNativeVoice, setSelectedNativeVoice] = useState('');
  const pack = useSummaryVoicePack(isOpen);
  const usePack = !browserOnly && pack.status === 'ready';
  const effectiveCacheKey = (cacheKey || title || '').trim();
  const displaySummary = summary.trim() ? summary : cachedSummaryText;

  const { generateAndPlay, playAudioBlob, stop, isPlaying, isPaused, pause, resume, setPlaybackRate } = useTextToSpeech({
    onEnd: () => onChunkEndRef.current?.(),
    onError: (error) => toast({ variant: 'destructive', title: 'Audio unavailable', description: error }),
  });

  const stopNarration = useCallback(() => {
    narrationRequest.current++;
    onChunkEndRef.current = null;
    stop();
  }, [stop]);

  useEffect(() => {
    if (!isOpen) {
      stopNarration();
      return;
    }
    const synth = window.speechSynthesis;
    if (!synth) return;
    const loadVoices = () => setVoices(
      synth.getVoices().filter((voice) => voice.lang.startsWith('en'))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
    loadVoices();
    synth.addEventListener('voiceschanged', loadVoices);
    return () => synth.removeEventListener('voiceschanged', loadVoices);
  }, [isOpen, stopNarration]);

  const bulletPoints = displaySummary
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith('- ') || line.startsWith('* ') || line.match(/^\d+\./))
    .map(line => line.replace(/^[-*\d.]+\s+/, ''))
    .concat(
      displaySummary.split(/\n/).every(line => !line.startsWith('- ') && !line.startsWith('* '))
        ? displaySummary.split(/[.!?]/).map(s => s.trim()).filter(s => s.length > 20)
        : []
    )
    .filter(s => s.length > 0);

  const cleanSummary = useMemo(() => {
    return displaySummary.replace(/\*\*|\*|_|#/g, '');
  }, [displaySummary]);

  // Persist fresh summary text into IndexedDB; show cached text immediately if still loading.
  useEffect(() => {
    if (!isOpen || !effectiveCacheKey) return;
    if (summary.trim()) {
      void setCachedSummary(effectiveCacheKey, summary);
      return;
    }
    let cancelled = false;
    void getCachedSummary(effectiveCacheKey).then((text) => {
      if (!cancelled && text) setCachedSummaryText(text);
    });
    return () => { cancelled = true; };
  }, [isOpen, effectiveCacheKey, summary]);

  // Check audio cache status & silently warm chunk 0 when the voice pack is ready.
  useEffect(() => {
    if (!isOpen || !cleanSummary.trim() || !usePack) return;
    void pack.checkCache?.(cleanSummary, selectedVoice);
    void pack.prefetchFirstChunk?.(cleanSummary, selectedVoice);
  }, [isOpen, cleanSummary, usePack, selectedVoice, pack]);

  const handleToggleSpeech = async () => {
    if (isPaused) return resume();
    if (isPlaying) return pause();
    if (!usePack) {
      return generateAndPlay(cleanSummary, undefined, { mode: 'browser', browserVoice: selectedNativeVoice, rate: speechRate });
    }
    const id = ++narrationRequest.current;
    onChunkEndRef.current = null;
    setIsPreparingLocal(true);
    try {
      if (typeof pack.generateChunk !== 'function') {
        const blob = await pack.generate(cleanSummary, selectedVoice);
        if (id === narrationRequest.current) await playAudioBlob(blob, speechRate);
        return;
      }
      const chunks = splitSummaryIntoSpeechChunks(cleanSummary);
      if (chunks.length === 0) return;

      const playFromIndex = async (index: number) => {
        if (id !== narrationRequest.current || index >= chunks.length) {
          onChunkEndRef.current = null;
          return;
        }
        if (index === 0) setIsPreparingLocal(true);
        const blob = await pack.generateChunk(cleanSummary, selectedVoice, index, chunks[index], chunks.length);
        if (id !== narrationRequest.current) return;
        if (index === 0) setIsPreparingLocal(false);

        // Pre-warm the next chunk in the background while the current chunk plays.
        if (index + 1 < chunks.length) {
          void pack.generateChunk(cleanSummary, selectedVoice, index + 1, chunks[index + 1], chunks.length).catch(() => {});
          onChunkEndRef.current = () => {
            if (id !== narrationRequest.current) return;
            void playFromIndex(index + 1).catch(() => {
              if (id === narrationRequest.current) {
                onChunkEndRef.current = null;
                toast({ variant: 'destructive', title: 'Free voice could not play', description: 'Try again or choose Browser voice in the Voice menu.' });
              }
            });
          };
        } else {
          onChunkEndRef.current = null;
        }
        await playAudioBlob(blob, speechRate);
      };

      await playFromIndex(0);
    } catch {
      if (id === narrationRequest.current) {
        onChunkEndRef.current = null;
        toast({ variant: 'destructive', title: 'Free voice could not play', description: 'Try again or choose Browser voice in the Voice menu.' });
      }
    } finally {
      setIsPreparingLocal(false);
    }
  };
  const playbackLabel = isPreparingLocal ? 'Preparing audio' : isPaused ? 'Resume' : isPlaying ? 'Pause' : 'Listen';

  const handleDownload = async (format: 'mp3' | 'txt') => {
    if (!displaySummary) return;
    setIsDownloading(true);
    const id = narrationRequest.current;
    try {
      let blob: Blob;
      if (format === 'mp3') {
        if (typeof pack.generateChunk === 'function') {
          const chunks = splitSummaryIntoSpeechChunks(cleanSummary);
          const ordered: Blob[] = [];
          for (let i = 0; i < chunks.length; i++) {
            ordered.push(await pack.generateChunk(cleanSummary, selectedVoice, i, chunks[i], chunks.length));
            if (id !== narrationRequest.current) return;
          }
          blob = new Blob(ordered, { type: 'audio/mpeg' });
        } else {
          blob = await pack.generate(cleanSummary, selectedVoice);
        }
      } else {
        blob = new Blob([displaySummary], { type: 'text/plain' });
      }
      if (id !== narrationRequest.current) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = title.trim().replace(/\s+/g, '_') + '_Summary.' + format;
      document.body.appendChild(link);
      link.click();
      link.remove();
      const release = URL.revokeObjectURL.bind(URL);
      setTimeout(() => release(url), 1000);
      toast({ title: format === 'mp3' ? 'MP3 saved' : 'Summary saved' });
    } catch {
      if (id === narrationRequest.current) {
        toast({ variant: 'destructive', title: 'Download failed', description: 'Try again or save the text summary.' });
      }
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) { stopNarration(); setOpenAction(null); onClose(); } }}>
      <DialogContent className="w-[95vw] sm:max-w-5xl rounded-[2rem] p-0 shadow-2xl shadow-purple-900/40 overflow-hidden outline-none ring-0 max-h-[94vh] overflow-y-auto" showCloseButton={false}
        onEscapeKeyDown={(event) => {
          if (!openAction) return;
          event.preventDefault();
          setOpenAction(null);
        }}
      >
        <DialogClose asChild>
          <Button variant="ghost" size="icon" aria-label="Close dialog" className="rounded-full absolute top-2 right-2 sm:top-5 sm:right-5 z-20 hover:bg-white/10 text-zinc-400">
            <X className="h-4 w-4" />
          </Button>
        </DialogClose>

        <div className="relative pt-8 pb-4 px-12 text-center bg-gradient-to-b from-purple-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-center gap-2 mb-2">
            <div className="h-[1px] w-8 bg-gradient-to-r from-transparent to-purple-500/50" />
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-purple-400/80">AI Synthesis</span>
            <div className="h-[1px] w-8 bg-gradient-to-l from-transparent to-purple-500/50" />
          </div>
          <DialogTitle className="text-2xl md:text-3xl font-black bg-clip-text text-transparent bg-gradient-to-r from-white via-purple-200 to-white tracking-tight leading-none break-words">
            {title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            AI-generated summary of {title}
          </DialogDescription>
        </div>

        <div className="px-3 pb-5 sm:px-6 sm:pb-6">
          {isLoading && !displaySummary ? (
            <div className="py-20 flex flex-col items-center space-y-4">
              <div className="relative">
                <div className="absolute inset-0 bg-purple-500 blur-2xl opacity-20 animate-pulse" />
                <Loader2 className="h-12 w-12 text-purple-500 animate-spin relative z-10" />
              </div>
              <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest animate-pulse">Distilling Intelligence...</p>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-3 sm:gap-x-4">
              <div className="col-span-2 flex flex-wrap items-center gap-2">
                <div className="flex p-1 bg-white/5 rounded-full border border-white/5">
                  <button
                    aria-pressed={viewMode === 'bullets'}
                    onClick={() => setViewMode('bullets')}
                    className={cn(
                      "flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[10px] font-bold transition-all",
                      viewMode === 'bullets' ? "bg-white/10 text-white shadow-lg" : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    <List className="w-3 h-3" />
                    Key Points
                  </button>
                  <button
                    aria-pressed={viewMode === 'paragraph'}
                    onClick={() => setViewMode('paragraph')}
                    className={cn(
                      "flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[10px] font-bold transition-all",
                      viewMode === 'paragraph' ? "bg-white/10 text-white shadow-lg" : "text-zinc-500 hover:text-zinc-300"
                    )}
                  >
                    <AlignLeft className="w-3 h-3" />
                    Narrative
                  </button>
                </div>
                {(isRefreshing || (isLoading && Boolean(displaySummary))) && <p role="status" className="text-xs text-muted-foreground">Refreshing summary…</p>}
                {usePack && pack.cacheState === 'ready' && (
                  <span className="inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                    Cached
                  </span>
                )}
              </div>

              <div className="relative group h-[min(25rem,55dvh)] min-h-0">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-pink-500/10 blur-xl opacity-20 group-hover:opacity-40 transition-opacity" />
                <div className="relative h-full w-full bg-[#0B0B12]/80 rounded-3xl border border-white/10 shadow-[inset_0_2px_20px_rgba(0,0,0,0.4)] overflow-hidden">
                  <ScrollArea className="h-full">
                    <div className="p-4 sm:p-6 lg:p-7">
                      {viewMode === 'bullets' ? (
                        <ul className="space-y-4 pr-2">
                          {bulletPoints.map((point, i) => (
                            <li key={i} className="flex gap-3 text-zinc-300 text-[14px] leading-relaxed group/item">
                              <div className="mt-2 w-1.5 h-1.5 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 shadow-[0_0_8px_rgba(168,85,247,0.5)] shrink-0" />
                              <span className="group-hover/item:text-white transition-colors">{/[.!?\u2026\u3002\uff01\uff1f][\x22\x27\u2019\u201d)\]]*$/u.test(point) ? point : point + '.'}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[15px] leading-[1.8] text-zinc-300 font-medium font-space-grotesk tracking-wide">
                          {displaySummary}
                        </p>
                      )}
                    </div>
                  </ScrollArea>
                </div>
              </div>

              <div role="group" aria-label="Summary actions" className="relative flex flex-col items-center gap-2 pt-1">
                <SummaryAction {...actionProps("voice")} label="Voice" icon={<AudioLines className="size-4" />}>
                  <DropdownMenuLabel>Voice</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={usePack ? 'pack' : 'browser'}
                    onValueChange={(value) => {
                      stopNarration();
                      setBrowserOnly(value === 'browser');
                    }}
                    aria-label="Voice source"
                  >
                    <DropdownMenuRadioItem value="browser">Browser voice</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="pack" disabled={pack.status !== 'ready'}>Free Voice Pack</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  {pack.status === 'loading' && (
                    <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
                      Downloading voice pack (~92 MB){pack.progress === null ? '…' : ' · ' + pack.progress + '%'}
                    </p>
                  )}
                  {(pack.status === 'error' || pack.status === 'idle') && (
                    <DropdownMenuItem onSelect={pack.preload}>{pack.status === 'error' ? 'Retry voice pack' : 'Download voice pack'}</DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  {usePack ? (
                    <>
                      <DropdownMenuRadioGroup
                        value={selectedVoice}
                        onValueChange={(value) => {
                          stopNarration();
                          setSelectedVoice(value as PackVoice);
                        }}
                        aria-label="English pack voices"
                      >
                        {PACK_VOICES.map(({ value, label }) => (
                          <DropdownMenuRadioItem key={value} value={value}>{label}</DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                      {typeof pack.clearCache === 'function' && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => {
                              void pack.clearCache().then(() => {
                                toast({ title: 'Audio cache cleared' });
                              });
                            }}
                          >
                            Clear audio cache
                          </DropdownMenuItem>
                        </>
                      )}
                    </>
                  ) : (
                    <DropdownMenuRadioGroup value={selectedNativeVoice} onValueChange={setSelectedNativeVoice} aria-label="Browser voice">
                      <DropdownMenuRadioItem value="">System default</DropdownMenuRadioItem>
                      {voices.map((voice) => (
                        <DropdownMenuRadioItem key={voice.voiceURI ?? voice.name} value={voice.name}>
                          <span className="truncate">{voice.name}</span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  )}
                </SummaryAction>

                <SummaryAction {...actionProps("speed")} label="Playback speed" icon={<Gauge className="size-4" />}>
                  <DropdownMenuLabel>Playback speed</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={String(speechRate)}
                    onValueChange={(value) => {
                      const rate = Number(value);
                      setSpeechRate(rate);
                      setPlaybackRate(rate);
                    }}
                    aria-label="Playback speed"
                  >
                    {[0.75, 1, 1.25].map((rate) => (
                      <DropdownMenuRadioItem key={rate} value={String(rate)}>{rate}×</DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  {!usePack && isPlaying && (
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Applies on the next browser reading.</DropdownMenuLabel>
                  )}
                </SummaryAction>

                <Button
                  size="icon"
                  aria-label={playbackLabel}
                  title={playbackLabel}
                  disabled={!cleanSummary.trim() || isPreparingLocal || isDownloading}
                  onClick={() => void handleToggleSpeech()}
                >
                  {isPreparingLocal ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    : isPlaying && !isPaused ? <Pause className="size-4 fill-current" />
                      : <Play className="size-4 fill-current" />}
                </Button>

                <SummaryAction
                  {...actionProps("save")}
                  label="Save summary"
                  icon={isDownloading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Download className="size-4" />}
                  disabled={!displaySummary || isDownloading || isPreparingLocal}
                >
                  <DropdownMenuLabel>Save summary</DropdownMenuLabel>
                  <DropdownMenuItem disabled={pack.status !== 'ready'} onSelect={() => void handleDownload('mp3')}>
                    <Download /> Save MP3
                  </DropdownMenuItem>
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    {pack.status === 'ready' ? 'Uses the selected pack voice at its original speed.' : 'MP3 is available when the free voice pack is ready.'}
                  </p>
                  <DropdownMenuItem onSelect={() => void handleDownload('txt')}>
                    <Download /> Save TXT
                  </DropdownMenuItem>
                </SummaryAction>

                {onReload && (
                  <SummaryAction {...actionProps("regenerate")} label="Regenerate summary" icon={<RotateCcw className="size-4" />} disabled={isRefreshing}>
                    <DropdownMenuLabel>Regenerate summary</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => { stopNarration(); onReload(); }}>
                      <RotateCcw />
                      Generate again
                    </DropdownMenuItem>
                  </SummaryAction>
                )}
              </div>
            </div>
          )}
        </div>
        <div ref={setMenuContainer} className="absolute inset-0 pointer-events-none [&_[role=menu]]:pointer-events-auto" />
      </DialogContent>
    </Dialog>
  );
}
