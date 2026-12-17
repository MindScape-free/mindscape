'use client';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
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
  Music,
  List,
  AlignLeft,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useTextToSpeech, speakWhenVoicesReady } from '@/hooks/use-text-to-speech';
import { useXP } from '@/contexts/xp-context';
import { useAIConfig } from '@/contexts/ai-config-context';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

function VoiceWaveform({ isPlaying }: { isPlaying: boolean }) {
  const [bars] = useState(() =>
    [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({
      height: `${Math.random() * 80 + 20}%`,
      animationDelay: `${i * 0.1}s`,
      animationDuration: `${0.5 + Math.random()}s`,
    }))
  );

  return (
    <div className="flex items-end gap-[3px] h-6 px-2">
      {bars.map((bar, i) => (
        <div
          key={i}
          className={cn(
            "w-[3px] bg-gradient-to-t from-purple-500 to-pink-500 rounded-full transition-all duration-300",
            isPlaying ? "animate-pulse" : "h-1 opacity-30"
          )}
          style={{
            height: isPlaying ? bar.height : '4px',
            animationDelay: bar.animationDelay,
            animationDuration: isPlaying ? bar.animationDuration : '0s',
          }}
        />
      ))}
    </div>
  );
}

const VOICE_OPTIONS = [
  { value: 'alloy', label: 'Alloy', description: 'Neutral & Clear' },
  { value: 'echo', label: 'Echo', description: 'Warm & Friendly' },
  { value: 'fable', label: 'Fable', description: 'British Accent' },
  { value: 'onyx', label: 'Onyx', description: 'Deep & Professional' },
  { value: 'nova', label: 'Nova', description: 'Bright & Energetic' },
  { value: 'shimmer', label: 'Shimmer', description: 'Soft & Smooth' },
];

interface SummaryDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  summary: string;
  isLoading?: boolean;
  onReload?: () => void;
}

export function SummaryDialog({
  isOpen,
  onClose,
  title,
  summary,
  isLoading = false,
  onReload,
}: SummaryDialogProps) {
  const { toast } = useToast();
  const { awardXP } = useXP();
  const { pollenBalance } = useAIConfig();
  const balanceExhausted = pollenBalance !== null && pollenBalance <= 0;
  const [viewMode, setViewMode] = useState<'paragraph' | 'bullets'>('bullets');
  const [speechRate, setSpeechRate] = useState(1);
  const [selectedVoice, setSelectedVoice] = useState('alloy');
  const [isDownloading, setIsDownloading] = useState(false);
  const [useAdvancedTTS, setUseAdvancedTTS] = useState(true);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const currentCharIndex = useRef(0);
  const isInternalCancel = useRef(false);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedNativeVoice, setSelectedNativeVoice] = useState<string>('male');
  const [isNativePlaying, setIsNativePlaying] = useState(false);

  // Cancels any pending (deferred) native-speech utterance.
  const clearPendingNativeSpeak = useCallback(() => {
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
  }, []);

  const { generateAndPlay, stop, downloadAudio, isGenerating, isPlaying } = useTextToSpeech({
    onError: (error: string, isFallback?: boolean, isQuota?: boolean) => {
      if (isFallback) {
        setUseAdvancedTTS(false);
      }
      setIsNativePlaying(false);
      toast({
        variant: isQuota || isFallback ? "default" : "destructive",
        title: isQuota
          ? "Voice Credits Exhausted"
          : isFallback
            ? "Using Browser Voice"
            : "Audio Generation Failed",
        description: error,
      });
    },
    onEnd: () => {
      setIsNativePlaying(false);
      if (!balanceExhausted) setUseAdvancedTTS(true);
    },
    onGenerated: () => awardXP('AUDIO_GENERATED').catch((err) => console.error("[XP] Failed:", err)),
  });

  const effectiveIsPlaying = isPlaying || isNativePlaying;

  useEffect(() => {
    const loadVoices = () => {
      const allVoices = window.speechSynthesis?.getVoices() || [];
      const filteredVoices = allVoices.filter(v => v.lang.includes('en')).sort((a, b) => a.name.localeCompare(b.name));
      setVoices(filteredVoices);
      if (filteredVoices.length > 0 && selectedNativeVoice === 'male') {
        setSelectedNativeVoice(filteredVoices[0].name);
      }
    };

    loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, [selectedNativeVoice]);

  useEffect(() => {
    return () => {
      clearPendingNativeSpeak();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      stop();
      setIsNativePlaying(false);
    };
  }, [stop, clearPendingNativeSpeak]);

  useEffect(() => {
    if (!isOpen) {
      clearPendingNativeSpeak();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      stop();
      // Deferred to avoid the set-state-in-effect cascade warning
      const id = setTimeout(() => setIsNativePlaying(false), 0);
      return () => clearTimeout(id);
    }
  }, [isOpen, stop, clearPendingNativeSpeak]);

  // Force the free Browser Voice when the Pollinations balance is exhausted
  // (setState deferred to avoid cascading renders)
  useEffect(() => {
    if (balanceExhausted && useAdvancedTTS) {
      const id = setTimeout(() => setUseAdvancedTTS(false), 0);
      return () => clearTimeout(id);
    }
  }, [balanceExhausted, useAdvancedTTS]);

  const bulletPoints = summary
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith('- ') || line.startsWith('* ') || line.match(/^\d+\./))
    .map(line => line.replace(/^[-*\d.]+\s+/, ''))
    .concat(
      summary.split(/\n/).every(line => !line.startsWith('- ') && !line.startsWith('* '))
        ? summary.split(/[.!?]/).map(s => s.trim()).filter(s => s.length > 20)
        : []
    )
    .filter(s => s.length > 0);

  const cleanSummary = useMemo(() => {
    return summary.replace(/\*\*|\*|_|#/g, '');
  }, [summary]);

  const startSpeech = useCallback((startIndex: number = 0) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !cleanSummary) return;

    const remainingText = cleanSummary.substring(startIndex);
    if (!remainingText.trim()) return;

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(remainingText);
    const selectedVoiceObj = voices.find(v => v.name === selectedNativeVoice);
    if (selectedVoiceObj) {
      utterance.voice = selectedVoiceObj;
    }
    utterance.rate = speechRate;

    utterance.onboundary = (event) => {
      if (event.name === 'word') {
        currentCharIndex.current = startIndex + event.charIndex;
      }
    };

    utterance.onend = () => {
      setIsNativePlaying(false);
    };

    utterance.onerror = () => {
      // A preempted older utterance erroring is noise — the newer one owns
      // the playback state.
      if (utteranceRef.current !== utterance) return;
      setIsNativePlaying(false);
    };

    utteranceRef.current = utterance;
    setIsNativePlaying(true);

    const applyVoice = () => {
      // Re-match in case the voice list finished loading while we waited.
      const latest = synth.getVoices?.() || [];
      const latestVoice = latest.find(v => v.name === selectedNativeVoice);
      const voice = latestVoice || selectedVoiceObj;
      if (voice) {
        utterance.voice = voice;
      }
    };

    const speakNow = () => {
      applyVoice();
      // Defer speak() by a tick — Chrome (notably on Windows) can silently
      // swallow an utterance queued synchronously in the same frame as
      // cancel(), leaving the UI stuck at "playing" with no audio.
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
      speakTimerRef.current = setTimeout(() => {
        speakTimerRef.current = null;
        synth.speak(utterance);
      }, 50);
    };

    speakWhenVoicesReady(
      synth,
      () => isInternalCancel.current || utteranceRef.current !== utterance,
      speakNow
    );
  }, [cleanSummary, voices, selectedNativeVoice, speechRate]);

  const handleToggleSpeech = useCallback(() => {
    if (effectiveIsPlaying) {
      isInternalCancel.current = true;
      clearPendingNativeSpeak();
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      stop();
      setIsNativePlaying(false);
      return;
    }

    if (isGenerating) return;

    // Credits exhausted → premium AI voice is unavailable; always use browser speech
    const canUsePremium = useAdvancedTTS && !balanceExhausted;
    if (canUsePremium) {
      generateAndPlay(cleanSummary, selectedVoice);
    } else {
      isInternalCancel.current = false;
      startSpeech(0);
    }
  }, [effectiveIsPlaying, isGenerating, useAdvancedTTS, balanceExhausted, generateAndPlay, cleanSummary, selectedVoice, startSpeech, stop, clearPendingNativeSpeak]);

  const handleDownloadMp3 = async () => {
    if (!summary) return;
    setIsDownloading(true);

    try {
      if (useAdvancedTTS) {
        const success = await downloadAudio(cleanSummary, `${title.replace(/\s+/g, '_')}_Summary`);
        if (success) {
          toast({
            title: "Audio Saved",
            description: "Your summary audio has been downloaded as MP3.",
          });
        }
      } else {
        const blob = new Blob([summary], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title.replace(/\s+/g, '_')}_Summary.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast({
          title: "Summary Saved",
          description: "Your text summary has been downloaded.",
        });
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Download Failed",
        description: "Could not save the summary.",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] sm:max-w-5xl rounded-[2rem] p-0 shadow-2xl shadow-purple-900/40 overflow-hidden outline-none ring-0 max-h-[94vh] overflow-y-auto" showCloseButton={false}>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" aria-label="Close dialog" className="rounded-full absolute top-5 right-5 z-20 hover:bg-white/10 text-zinc-400">
            <X className="h-4 w-4" />
          </Button>
        </DialogClose>

        <div className="relative pt-8 pb-4 px-8 text-center bg-gradient-to-b from-purple-500/10 via-transparent to-transparent">
          <div className="flex items-center justify-center gap-2 mb-2">
            <div className="h-[1px] w-8 bg-gradient-to-r from-transparent to-purple-500/50" />
            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-purple-400/80">AI Synthesis</span>
            <div className="h-[1px] w-8 bg-gradient-to-l from-transparent to-purple-500/50" />
          </div>
          <DialogTitle className="text-2xl md:text-3xl font-black bg-clip-text text-transparent bg-gradient-to-r from-white via-purple-200 to-white tracking-tight leading-none uppercase italic">
            {title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            AI-generated summary of {title}
          </DialogDescription>
        </div>

        <div className="px-6 pb-6">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center space-y-4">
              <div className="relative">
                <div className="absolute inset-0 bg-purple-500 blur-2xl opacity-20 animate-pulse" />
                <Loader2 className="h-12 w-12 text-purple-500 animate-spin relative z-10" />
              </div>
              <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest animate-pulse">Distilling Intelligence...</p>
            </div>
          ) : (
            <>
              <div className="grid gap-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                {/* LEFT — 60%: the synthesis itself */}
                <div className="flex min-w-0 flex-col gap-3 md:h-[478px]">
                  <div className="flex justify-start">
                    <div className="flex p-1 bg-white/5 rounded-full border border-white/5">
                      <button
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
                  </div>

                  <div className="relative group h-[320px] min-h-0 md:h-auto md:flex-1">
                    <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 to-pink-500/10 blur-xl opacity-20 group-hover:opacity-40 transition-opacity" />
                    <div className="relative h-full w-full bg-[#0B0B12]/80 rounded-3xl border border-white/10 shadow-[inset_0_2px_20px_rgba(0,0,0,0.4)] overflow-hidden">
                      <ScrollArea className="h-full">
                        <div className="p-6 lg:p-7">
                          {viewMode === 'bullets' ? (
                            <ul className="space-y-4 pr-2">
                              {bulletPoints.map((point, i) => (
                                <li key={i} className="flex gap-3 text-zinc-300 text-[14px] leading-relaxed group/item">
                                  <div className="mt-2 w-1.5 h-1.5 rounded-full bg-gradient-to-br from-purple-400 to-pink-500 shadow-[0_0_8px_rgba(168,85,247,0.5)] shrink-0" />
                                  <span className="group-hover/item:text-white transition-colors">{point}.</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[15px] leading-[1.8] text-zinc-300 font-medium font-space-grotesk tracking-wide">
                              {summary}
                            </p>
                          )}
                        </div>
                      </ScrollArea>
                    </div>
                  </div>
                </div>

                {/* RIGHT — 40%: playback + export actions */}
                <aside className="flex flex-col gap-4 rounded-[1.75rem] bg-white/5 p-5 border border-white/10 shadow-inner backdrop-blur-xl md:h-[478px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-purple-400 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2">
                      <Sparkles className="w-3 h-3" /> AI Audio
                    </span>
                    <div className="flex items-center gap-2 text-[9px]">
                      <span className={cn("text-zinc-500", useAdvancedTTS && !isPlaying && !isGenerating ? "text-purple-400" : "", balanceExhausted && "opacity-40")}>AI Voice</span>
                      <div
                        className={cn("w-8 h-4 bg-black/40 rounded-full p-0.5 transition-opacity", balanceExhausted ? "opacity-40 cursor-not-allowed" : "cursor-pointer")}
                        onClick={() => { if (!balanceExhausted) setUseAdvancedTTS(!useAdvancedTTS); }}
                        title={balanceExhausted ? "Voice credits exhausted — add credits to unlock AI Voice" : undefined}
                      >
                        <div className={cn(
                          "w-3 h-3 rounded-full bg-purple-500 transition-all shadow-lg",
                          useAdvancedTTS ? "translate-x-4" : "translate-x-0"
                        )} />
                      </div>
                      <span className={cn("text-zinc-500", !useAdvancedTTS ? "text-purple-400" : "")}>Browser</span>
                    </div>
                  </div>

                  {balanceExhausted && (
                    <p className="text-[9px] text-amber-500/90 leading-relaxed">
                      Voice credits exhausted — using Browser Voice. Add credits in Profile → Lab to unlock AI Voice &amp; MP3.
                    </p>
                  )}

                  <div className="space-y-2">
                    <span className="px-1 text-purple-400 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2">
                      <Music className="w-3 h-3" /> Voice
                    </span>
                    <Select value={useAdvancedTTS ? selectedVoice : selectedNativeVoice} onValueChange={(v) => useAdvancedTTS ? setSelectedVoice(v) : setSelectedNativeVoice(v)}>
                      <SelectTrigger className="h-10 bg-black/40 border-white/5 rounded-xl text-[11px] text-zinc-300 hover:bg-black/60 transition-all border-none ring-1 ring-white/10 shadow-2xl">
                        <SelectValue placeholder="Select Voice" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl max-h-[250px] shadow-2xl">
                        {useAdvancedTTS ? (
                          VOICE_OPTIONS.map((voice) => (
                            <SelectItem key={voice.value} value={voice.value} className="text-[11px] text-zinc-300 py-2.5 focus:bg-purple-500/20">
                              {voice.label}
                              <span className="ml-2 opacity-50 text-[9px]">({voice.description})</span>
                            </SelectItem>
                          ))
                        ) : (
                          voices.map((voice) => (
                            <SelectItem key={voice.name} value={voice.name} className="text-[11px] text-zinc-300 py-2.5 focus:bg-purple-500/20">
                              {voice.name.split(' - ')[0]}
                              <span className="ml-2 opacity-30 text-[9px] uppercase tracking-tighter">({voice.lang.split('-')[0]})</span>
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <span className="px-1 text-pink-400 text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2">
                      <FastForward className="w-3 h-3" /> Speed
                    </span>
                    <div className="flex bg-black/40 rounded-xl p-1 gap-1 ring-1 ring-white/10 h-10">
                      {[0.75, 1, 1.25].map(rate => (
                        <button
                          key={rate}
                          onClick={() => setSpeechRate(rate)}
                          className={cn(
                            "flex-1 rounded-lg text-[11px] font-black transition-all",
                            speechRate === rate
                              ? "bg-gradient-to-br from-purple-500/20 to-pink-500/20 text-white shadow-lg ring-1 ring-white/20"
                              : "text-zinc-500 hover:text-zinc-300"
                          )}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-auto space-y-3">
                    <Button
                      className={cn(
                        "w-full h-14 rounded-2xl text-[13px] font-black uppercase tracking-[0.2em] transition-all active:scale-[0.98] shadow-xl border-none group relative overflow-hidden",
                        effectiveIsPlaying || isGenerating
                          ? "bg-zinc-900 border border-white/5 text-purple-400 shadow-[0_0_20px_rgba(168,85,247,0.1)]"
                          : "bg-gradient-to-r from-[#9333EA] via-[#A855F7] to-[#EC4899] text-white hover:brightness-110 shadow-[0_0_30px_rgba(168,85,247,0.4)]"
                      )}
                      onClick={handleToggleSpeech}
                      disabled={isLoading || isGenerating}
                    >
                      <div className="relative z-10 flex items-center justify-center gap-2.5">
                        {isGenerating ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : effectiveIsPlaying ? (
                          <Pause className="h-5 w-5 fill-current" />
                        ) : (
                          <Play className="h-5 w-5 fill-current" />
                        )}
                        <span>{isGenerating ? 'Generating...' : effectiveIsPlaying ? 'Stop' : 'Listen'}</span>
                        {(effectiveIsPlaying || isGenerating) && <VoiceWaveform isPlaying={effectiveIsPlaying || isGenerating} />}
                      </div>
                      <div className="absolute inset-0 w-1/2 h-full bg-gradient-to-r from-transparent via-white/10 to-transparent skew-x-[45deg] -translate-x-full group-hover:animate-[shine_1.5s_infinite]" />
                    </Button>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        className="h-11 rounded-xl border-white/5 bg-black/40 hover:bg-black/60 transition-all active:scale-95 text-[10px] font-bold gap-2 ring-1 ring-white/10 text-zinc-300 hover:text-purple-300"
                        onClick={handleDownloadMp3}
                        disabled={isDownloading || isGenerating || balanceExhausted}
                        title={balanceExhausted ? "MP3 download requires voice credits" : undefined}
                      >
                        {isDownloading ? (
                          <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                        {useAdvancedTTS ? 'Save MP3' : 'Save TXT'}
                      </Button>

                      {onReload && (
                        <Button
                          variant="outline"
                          className="h-11 rounded-xl border-white/5 bg-black/40 hover:bg-black/60 transition-all active:scale-95 text-[10px] font-bold gap-2 ring-1 ring-white/10 text-zinc-300 hover:text-blue-300"
                          onClick={onReload}
                          disabled={isLoading}
                          title="Regenerate summary"
                        >
                          <RotateCcw className={cn("h-4 w-4", isLoading && "animate-spin")} />
                          Regenerate
                        </Button>
                      )}
                    </div>
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
