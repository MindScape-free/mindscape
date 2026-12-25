'use client';

import { useState, useCallback, useRef, useEffect } from 'react';

import type { ChatAnswerLength } from '@/lib/chat-answer-length';
import { readChatStream } from '@/lib/stream-parser';
import type { MindMapProposal } from '@/lib/mind-map-proposals';

function isValidProposal(value: unknown): value is MindMapProposal {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof (value as Record<string, unknown>).id === 'string' &&
    'type' in value &&
    typeof (value as Record<string, unknown>).type === 'string'
  );
}

interface StreamingChatOptions {
  onChunk?: (chunk: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (error: string) => void;
  onProposal?: (proposal: MindMapProposal) => void;
}

interface StreamingChatResult {
  text: string;
  isStreaming: boolean;
  error: string | null;
  reasoning: string;
  toolCalls: { name: string; args: any; result?: any; status: 'calling' | 'completed' }[];
  proposals: MindMapProposal[];
  dismissProposal: (proposalId: string) => void;
  startStream: (input: StreamInput) => void;
  stopStream: () => void;
  reset: () => void;
}

interface StreamInput {
  question: string;
  answerLength?: ChatAnswerLength;
  regenerate?: boolean;
  topic: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  attachments?: { type: 'text' | 'pdf' | 'image'; name: string; content: string }[];
  pdfContext?: { summary: string; concepts: { title: string; description: string }[] };
  usePdfContext?: boolean;
  sessionId?: string;
  agentId?: string;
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

/** Serialize standard settings only when the request has no Agent. */
export async function requestChatStream(input: StreamInput, signal: AbortSignal) {
  const { token, apiKey, baseUrl, provider, model, ...payload } = input;
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload.agentId ? payload : { ...payload, apiKey, baseUrl, provider, model }),
    signal,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new Error(typeof errorData?.error === 'string' ? errorData.error : `HTTP ${response.status}`);
  }
  if (!response.body) throw new Error('No response body');
  return response.body;
}

export function useStreamingChat(options: StreamingChatOptions = {}): StreamingChatResult {
  const [text, setText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState('');
  const [toolCalls, setToolCalls] = useState<StreamingChatResult['toolCalls']>([]);
  const [proposals, setProposals] = useState<MindMapProposal[]>([]);
  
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
    setProposals([]);
    fullTextRef.current = '';
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const isCurrentStream = () =>
      abortControllerRef.current === controller && !controller.signal.aborted;

    requestChatStream(input, controller.signal).then(async (body) => {
      if (!isCurrentStream()) return;

      let accumulatedText = '';
      await readChatStream(body, {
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
        onToolResult: (result) => {
          setToolCalls(prev => {
            const last = prev[prev.length - 1];
            if (last && last.status === 'calling') {
              return [...prev.slice(0, -1), { ...last, result, status: 'completed' }];
            }
            return prev;
          });
        },
        onProposal: (rawProposal) => {
          if (!isValidProposal(rawProposal)) return;
          setProposals(prev => prev.some(p => p.id === rawProposal.id) ? prev : [...prev, rawProposal]);
          optionsRef.current.onProposal?.(rawProposal);
        },
      }, controller.signal);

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

  const dismissProposal = useCallback((proposalId: string) => {
    setProposals(prev => prev.filter(p => p.id !== proposalId));
  }, []);

  const reset = useCallback(() => {
    stopStream();
    setText('');
    setError(null);
    setReasoning('');
    setToolCalls([]);
    setProposals([]);
    fullTextRef.current = '';
  }, [stopStream]);

  return {
    text,
    isStreaming,
    error,
    reasoning,
    toolCalls,
    proposals,
    dismissProposal,
    startStream,
    stopStream,
    reset,
  };
}
