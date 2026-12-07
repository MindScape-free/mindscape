'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useAIConfig } from '@/contexts/ai-config-context';

interface UseTextToSpeechOptions {
  onError?: (error: string, isFallback?: boolean, isQuota?: boolean) => void;
  onStart?: () => void;
  onEnd?: () => void;
  onGenerated?: () => void; // called once after successful generation
}

/** Shown when the Pollinations TTS endpoint returns 402 (balance exhausted). */
const TTS_QUOTA_MESSAGE =
  'Your Pollinations voice credits are exhausted. Add credits at pollinations.ai, or switch to the free Browser Voice.';

function isQuotaTtsError(message: string): boolean {
  // Note: deliberately excludes 'limit' so 429 rate-limit errors aren't
  // mislabeled as balance-exhausted.
  return message.includes('402') || /quota|balance|credit/i.test(message);
}

/**
 * Resolves once SpeechSynthesis voices are available, or after a short
 * timeout. Chrome loads voices asynchronously — calling speak() before the
 * `voiceschanged` event can be silently dropped (no audio, no error), so
 * callers wait on this before speaking when getVoices() is still empty.
 *
 * Any existing `onvoiceschanged` handler is chained, not replaced.
 */
function waitForSpeechVoices(synth: SpeechSynthesis): Promise<void> {
  if (!synth.getVoices || synth.getVoices().length > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const prevHandler = synth.onvoiceschanged as (() => void) | null;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      // Only restore if it's still ours (a newer waiter may have chained on).
      // With concurrent waiters the chain can briefly hold an already-settled
      // handler — harmless, it still forwards to the real handler.
      if (synth.onvoiceschanged === onVoices) {
        synth.onvoiceschanged = prevHandler;
      }
      clearTimeout(fallback);
      resolve();
    };
    const onVoices = () => {
      prevHandler?.();
      finish();
    };
    const fallback = setTimeout(finish, 1500);
    synth.onvoiceschanged = onVoices;
  });
}

/**
 * Speaks via `speakNow` once SpeechSynthesis voices are ready. Chrome loads
 * voices asynchronously and can silently drop an utterance that starts before
 * `voiceschanged` fires, so when getVoices() is still empty we wait (bounded
 * by waitForSpeechVoices) and re-check `isCancelled` before retrying — a stop
 * or a newer utterance must never start audio.
 */
export function speakWhenVoicesReady(
  synth: SpeechSynthesis,
  isCancelled: () => boolean,
  speakNow: () => void
): void {
  if (synth.getVoices && synth.getVoices().length === 0) {
    waitForSpeechVoices(synth).then(() => {
      if (isCancelled()) return;
      speakNow();
    });
    return;
  }
  speakNow();
}

export function useTextToSpeech(options: UseTextToSpeechOptions = {}) {
  const { config } = useAIConfig();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const isStoppingRef = useRef(false);
  const isMountedRef = useRef(true);
  const speakTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the latest options/config in refs so the returned callbacks stay
  // referentially stable across renders. Consumers pass an inline options
  // object (see SummaryDialog), which would otherwise give every callback a
  // fresh identity on each render — and any consumer effect keyed on `stop`
  // (e.g. a cleanup that cancels speech) would then run after EVERY render,
  // killing playback the instant it starts.
  const optionsRef = useRef(options);
  const configRef = useRef(config);
  useEffect(() => {
    optionsRef.current = options;
    configRef.current = config;
  });

  // Clear any pending deferred speak and active audio on unmount so audio
  // never fires or leaks after the consuming component is gone.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isStoppingRef.current = true;
      if (speakTimeoutRef.current) {
        clearTimeout(speakTimeoutRef.current);
        speakTimeoutRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        if (audioRef.current.src && audioRef.current.src.startsWith('blob:')) {
          URL.revokeObjectURL(audioRef.current.src);
        }
        audioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const playBrowserSpeech = useCallback((text: string, voice: string = 'alloy') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    optionsRef.current.onStart?.();
    setIsPlaying(true);

    try {
      isStoppingRef.current = false;
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utteranceRef.current = utterance;

      const applyVoice = () => {
        if (!synth.getVoices) return;
        const voices = synth.getVoices();
        const isFemaleVoice = ['nova', 'shimmer', 'fable'].includes(voice.toLowerCase());
        const matchedVoice = voices.find(v => {
          const langMatch = v.lang.startsWith('en');
          if (!langMatch) return false;
          const name = v.name.toLowerCase();
          if (isFemaleVoice) {
            return name.includes('female') || name.includes('zira') || name.includes('samantha') || name.includes('google us english');
          } else {
            return name.includes('male') || name.includes('david') || name.includes('google uk english male');
          }
        }) || voices.find(v => v.lang.startsWith('en'));

        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
      };

      const speakNow = () => {
        // Re-match the voice in case it finished loading while we waited.
        applyVoice();
        // Defer speak() by a tick — Chrome (notably on Windows) can silently
        // swallow an utterance queued synchronously in the same frame as
        // cancel(), leaving the UI stuck at "playing" with no audio.
        if (speakTimeoutRef.current) clearTimeout(speakTimeoutRef.current);
        speakTimeoutRef.current = setTimeout(() => {
          speakTimeoutRef.current = null;
          synth.speak(utterance);
        }, 50);
      };

      utterance.onend = () => {
        setIsPlaying(false);
        optionsRef.current.onEnd?.();
        optionsRef.current.onGenerated?.();
      };

      utterance.onerror = (err) => {
        // 'canceled' / 'interrupted' fire when stop() or a newer utterance
        // preempts this one — benign noise from the app's own cancel() calls.
        const errorType = (err as SpeechSynthesisErrorEvent)?.error;
        const isBenign = errorType === 'canceled' || errorType === 'interrupted';
        // A preempted older utterance erroring is noise — the newer one owns
        // the playback state.
        if (isBenign && utteranceRef.current !== utterance) return;
        // stop() already reset the state itself.
        if (isBenign && isStoppingRef.current) return;
        // A real failure (or a benign error on the current utterance with
        // nothing queued) — reset so the UI never gets stuck "playing".
        setIsPlaying(false);
        optionsRef.current.onEnd?.();
        if (!isBenign) console.warn('Browser SpeechSynthesis error:', errorType || err);
      };

      speakWhenVoicesReady(
        synth,
        () => isStoppingRef.current || utteranceRef.current !== utterance,
        speakNow
      );
    } catch (err) {
      setIsPlaying(false);
      optionsRef.current.onEnd?.();
      console.error('Browser SpeechSynthesis exception:', err);
    }
  }, []);

  // Server-side generation fallback helper
  const generateAndPlayServer = useCallback(async (text: string, voice: string) => {
    setIsGenerating(true);
    optionsRef.current.onStart?.();

    try {
      const apiKey = configRef.current.pollinationsApiKey || configRef.current.apiKey;
      
      const response = await fetch('/api/generate-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice, apiKey }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: `Server error (${response.status})` }));
        throw new Error(errorData.error || `Failed to generate audio (${response.status})`);
      }

      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);

      if (audioRef.current) {
        audioRef.current.pause();
        if (audioRef.current.src) {
          URL.revokeObjectURL(audioRef.current.src);
        }
      }

      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onended = () => {
        setIsPlaying(false);
        optionsRef.current.onEnd?.();
        URL.revokeObjectURL(audioUrl);
      };

      audio.onerror = () => {
        setIsPlaying(false);
        optionsRef.current.onEnd?.();
        URL.revokeObjectURL(audioUrl);
      };

      setIsPlaying(true);
      await audio.play();

      optionsRef.current.onGenerated?.();
    } catch (error: any) {
      console.error('Server TTS Error:', error);
      const message = error?.message || 'AI Voice service unavailable';
      const isQuota = isQuotaTtsError(message);

      // If the user stopped playback while the server request was in flight,
      // honor the stop — don't start fallback audio after they asked for silence.
      const wasStopped = isStoppingRef.current;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && !wasStopped) {
        console.warn('Falling back to Browser SpeechSynthesis due to server TTS failure');
        optionsRef.current.onError?.(isQuota ? TTS_QUOTA_MESSAGE : `${message}. Switched to Browser Voice.`, true, isQuota);
        playBrowserSpeech(text, voice);
        return;
      }

      optionsRef.current.onError?.(isQuota ? TTS_QUOTA_MESSAGE : message, false, isQuota);
    } finally {
      if (isMountedRef.current) {
        setIsGenerating(false);
      }
    }
  }, [playBrowserSpeech]);

  const generateAndPlay = useCallback(async (text: string, voice: string = 'alloy') => {
    if (!text) return;

    // Check if we can use native browser SpeechSynthesis (completely free, zero latency, offline-capable)
    const hasBrowserSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
    const usePremiumVoice = (configRef.current as any).usePremiumVoice === true;

    if (hasBrowserSpeech && !usePremiumVoice) {
      playBrowserSpeech(text, voice);
      return;
    }

    // Fallback/Premium execution helper
    generateAndPlayServer(text, voice);
  }, [generateAndPlayServer, playBrowserSpeech]);

  const stop = useCallback(() => {
    if (speakTimeoutRef.current) {
      clearTimeout(speakTimeoutRef.current);
      speakTimeoutRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      isStoppingRef.current = true;
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    optionsRef.current.onEnd?.();
  }, []);

  const downloadAudio = useCallback(async (text: string, filename: string, voice: string = 'alloy') => {
    setIsGenerating(true);

    try {
      const apiKey = configRef.current.pollinationsApiKey || configRef.current.apiKey;
      
      const response = await fetch('/api/generate-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice, apiKey }),
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: `Server error (${response.status})` }));
        throw new Error(error.error || 'Failed to generate audio');
      }

      const audioBlob = await response.blob();
      const url = URL.createObjectURL(audioBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      return true;
    } catch (error: any) {
      console.error('Download Error:', error);
      const message = error?.message || 'Failed to download audio';
      const isQuota = isQuotaTtsError(message);
      optionsRef.current.onError?.(isQuota ? TTS_QUOTA_MESSAGE : message, false, isQuota);
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsGenerating(false);
      }
    }
  }, []);

  return {
    generateAndPlay,
    stop,
    downloadAudio,
    isGenerating,
    isPlaying,
  };
}
