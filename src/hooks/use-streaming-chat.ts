'use client';

import { useState, useCallback, useRef, useEffect } from 'react';

import type { ChatAnswerLength } from '@/lib/chat-answer-length';
import { parseStreamChunk } from '@/lib/stream-parser';

interface StreamingChatOptions {
  onChunk?: (chunk: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (error: string) => void;
}

interface StreamingChatResult {
  text: string;
  isStreaming: boolean;
  error: string | null;
  reasoning: string;
  toolCalls: { name: string; args: any; result?: any; status: 'calling' | 'completed' }[];
  startStream: (input: StreamInput) => void;
  stopStream: () => void;
  reset: () => void;
}

interface StreamInput {
  question: string;
  answerLength?: ChatAnswerLength;
  topic: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  persona?: string;
  attachments?: { type: 'text' | 'pdf' | 'image'; name: string; content: string }[];
  pdfContext?: { summary: string; concepts: { title: string; description: string }[] };
  usePdfContext?: boolean;
  sessionId?: string;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  provider?: string;
  token?: string;
  /**
   * The full mind map data so the AI can contextualize answers within
   * the canvas structure (subTopics, categories, relationships, etc.).
   * A compact structural summary is built from this on the server side.
   */
  mindMapData?: unknown;
}

export function useStreamingChat(options: StreamingChatOptions = {}): StreamingChatResult {
  const [text, setText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState('');
  const [toolCalls, setToolCalls] = useState<StreamingChatResult['toolCalls']>([]);
  
  const abortControllerRef = useRef<AbortController | null>(null);
  const fullTextRef = useRef('');
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const startStream = useCallback((input: StreamInput) => {
    // Clean up any existing stream
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Reset state
    setText('');
    setError(null);
    setReasoning('');
    setToolCalls([]);
    fullTextRef.current = '';
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const isCurrentStream = () =>
      abortControllerRef.current === controller && !controller.signal.aborted;

    // Separate auth concerns: token goes in Authorization header (Supabase JWT),
    // apiKey stays in the request body (Pollinations API key for AI calls).
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    if (input.token) {
      headers['Authorization'] = `Bearer ${input.token}`;
    }

    // Remove token from body so it's not sent twice; keep apiKey in body
    const { token: _token, ...bodyPayload } = input;

    fetch('/api/chat/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    })
    .then(async (response) => {
      if (!isCurrentStream()) return;
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Stream failed' }));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('No response body');
      }

      const decoder = new TextDecoder();
      let accumulatedText = '';

      const processChunk = (chunk: string) => {
        if (!chunk) return;
        // Check for error markers
        if (chunk.startsWith('[ERROR]')) {
          throw new Error(chunk.replace('[ERROR]', '').trim());
        }

        // Universal prefixed event parsing — lossless by design, see
        // src/lib/stream-parser.ts. Text containing A:/S:/H:/C:/O: is never
        // dropped: unparseable C:/O: segments fall through to onText.
        parseStreamChunk(chunk, {
          onText: (delta) => {
            accumulatedText += delta;
            fullTextRef.current = accumulatedText;
            setText(accumulatedText);
            optionsRef.current.onChunk?.(delta);
          },
          onReasoning: (rText) => {
            setReasoning(prev => prev + rText);
          },
          onToolCall: ({ name, args }) => {
            setToolCalls(prev => [...prev, { name, args, status: 'calling' }]);
          },
          onToolResult: ({ result }) => {
            setToolCalls(prev => {
              const last = prev[prev.length - 1];
              if (last && last.status === 'calling') {
                return [...prev.slice(0, -1), { ...last, result, status: 'completed' }];
              }
              return prev;
            });
          },
        });
      };

      try {
        while (true) {
          if (!isCurrentStream()) {
            await reader.cancel().catch(() => {});
            return;
          }

          const { done, value } = await reader.read();

          if (!isCurrentStream()) {
            await reader.cancel().catch(() => {});
            return;
          }

          if (done) {
            const tail = decoder.decode();
            if (tail) processChunk(tail);
            break;
          }

          const chunk = decoder.decode(value, { stream: true });
          processChunk(chunk);
        }
      } finally {
        reader.releaseLock();
      }

      if (!isCurrentStream()) return;
      setIsStreaming(false);
      optionsRef.current.onComplete?.(accumulatedText);
    })
    .catch((err) => {
      if (err.name === 'AbortError' || !isCurrentStream()) {
        // User cancelled or superseded by a newer stream; only clear streaming
        // flag if this stream is still the active one.
        if (abortControllerRef.current === controller) {
          setIsStreaming(false);
        }
        return;
      }

      const errorMessage = err.message || 'Stream failed';
      setError(errorMessage);
      setIsStreaming(false);
      optionsRef.current.onError?.(errorMessage);
    });
  }, []);

  const stopStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    
    // Keep the partial text
    if (fullTextRef.current) {
      setText(fullTextRef.current);
    }
  }, []);

  const reset = useCallback(() => {
    stopStream();
    setText('');
    setError(null);
    setReasoning('');
    setToolCalls([]);
    fullTextRef.current = '';
  }, [stopStream]);

  return {
    text,
    isStreaming,
    error,
    reasoning,
    toolCalls,
    startStream,
    stopStream,
    reset,
  };
}
