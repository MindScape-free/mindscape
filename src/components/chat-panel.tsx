'use client';

import { CanvasActionIcon, CanvasActionLabel, buildDeepDivePrompt } from '@/components/mind-map/canvas-action-icons';
import { readChatStream } from '@/lib/stream-parser';

import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import {
  Loader2,
  Bot,
  X,
  HelpCircle,
  History,
  Ellipsis,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Square,
  Sparkles,
  GraduationCap,
  Download,
  Eraser,
  ChevronRight,
  BrainCircuit,
  Image as ImageIcon,
  FileDigit,
  FileText,
  Pin,
} from 'lucide-react';
import { parsePdfContent } from '@/lib/pdf-processor';
import { processQuizSubmission } from '@/lib/quiz-engine';
import { ChatHistoryView } from './chat/ChatHistoryView';
import { ThinkingStatus } from './chat/thinking-status';
import { ChatPinsView } from './chat/ChatPinsView';
import { PinChatView } from './chat/PinChatView';
import { ChatComposer } from './chat/ChatComposer';
import { AgentIcon } from '@/components/agents/agent-icon';
import { ChatPersonaPicker, STANDARD_CHAT_AGENT, type ChatAgentOption } from './chat/ChatPersonaPicker';
import styles from './chat/chat-panel.module.css';
import { summarizeChatAction, generateRelatedQuestionsAction, generateQuizAction } from '@/app/actions';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn, cleanCitations } from '@/lib/utils';
import { resizeImage } from '@/lib/image-processor';
import { MarkdownRenderer } from './chat/markdown-renderer';
import { EntityAction } from './chat/entity-action-menu';
import { TextSelectionMenu } from './chat/text-selection-menu';
import { ThoughtTrace } from './chat/thought-trace';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase-db';

import { MindMapData } from '@/types/mind-map';
import { Quiz, QuizResult } from '@/ai/schemas/quiz-schema';
import { QuizCard } from './chat/quiz-card';
import { QuizResultCard } from './chat/quiz-result';

// mindscape-native data types
import { ChatMessage, PinnedMessage, toDate, type ChatLaunchMessage } from '@/types/chat';
import { collectChatPins, pinnedMessageId } from '@/lib/chat-pins';
import { buildChatHistory, findChatReplyPrompt } from '@/lib/chat-request-history';

const QuickExplainDrawer = dynamic(
  () => import('./chat/quick-explain-dialog').then((m) => m.QuickExplainDrawer),
  { ssr: false }
);

const CreateMindmapDialog = dynamic(
  () => import('./chat/CreateMindmapDialog').then((m) => m.CreateMindmapDialog),
  { ssr: false }
);

import { toPlainObject } from '@/lib/serialize';
import { withoutMapSourceFiles } from '@/lib/without-map-source-files';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAIConfig } from '@/contexts/ai-config-context';



import { useLocalStorage } from '@/hooks/use-local-storage';
import { useChatPersistence } from '@/hooks/use-chat-persistence';
import { requestChatStream, useStreamingChat } from '@/hooks/use-streaming-chat';
import { DEFAULT_CHAT_ANSWER_LENGTH, type ChatAnswerLength } from '@/lib/chat-answer-length';


const CHAT_AGENT_UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isChatAgentOption(value: unknown): value is ChatAgentOption {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<ChatAgentOption> & { categories?: unknown };
  const supportsChat = row.category === 'chat' || (Array.isArray(row.categories) && row.categories.includes('chat'));
  return typeof row.id === 'string' && CHAT_AGENT_UUID.test(row.id) &&
    typeof row.name === 'string' && supportsChat &&
    (row.icon === undefined || typeof row.icon === 'string') &&
    (row.description === undefined || typeof row.description === 'string');
}

function getLastChatAgent(messages: readonly ChatMessage[] | undefined): string | null {
  if (!messages) return null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role === 'user' && message.agentId !== undefined) return message.agentId;
  }
  return null;
}

export interface Attachment {
  type: 'text' | 'pdf' | 'image';
  name: string;
  content: string; // Text content for txt/pdf, base64 for image
  file?: File;
  storageFileId?: string;
}

/**
 * Props for the ChatPanel component.
 */
interface ChatPanelProps {
  isOpen: boolean;
  onClose: () => void;
  topic: string;
  initialMessage?: ChatLaunchMessage;
  initialMode?: 'chat' | 'quiz';
  mindMapData?: MindMapData;
  sessionId?: string;
  usePdfContext?: boolean;
  onUsePdfContextChange?: (usePdf: boolean) => void;
  sourceFileContent?: string | null;
  sourceFileType?: 'text' | 'pdf' | 'image' | null;
  isSourceContextLoading?: boolean;
  sourceContextError?: string | null;
  onRetrySourceContext?: () => void;
  onMindMapGenerated?: (data: MindMapData) => void;
  onOpenPinnedMessages?: () => void;
  onAddMindMapPin?: (question: ChatMessage, response?: ChatMessage) => void;
  onRemoveMindMapPin?: (messageId: string) => void;
  canvasPinnedMessages?: import('@/types/chat').PinnedMessage[];
  onCanvasUnpin?: (pinId: string) => Promise<boolean>;
  onAllPinsUnpin?: (pinId: string, mapId?: string) => void;
  onQuizDeepen?: (weakSections: { tag: string; score: number }[], quizTopic: string) => void;
  initialView?: 'chat' | 'history' | 'pins' | 'canvas-pins';
  rememberLastView?: boolean;
  onTopicClick?: (topic: string) => void;
  onLatestResponse?: (answer: string) => void;
  onApplyMapProposal?: (proposal: import('@/lib/mind-map-proposals').MindMapProposal) => { ok: boolean; summary?: string; error?: string };
}


function explainRegenerationError(error: string) {
  const reason = error.toLowerCase();
  if (reason.includes('selected chat agent is unavailable')) return 'The original persona is unavailable.';
  if (reason.includes('quest-only') || reason.includes('paid pollen')) return 'The provider or its Quest-only backup couldn’t answer.';
  if (reason.includes('ai lab') || reason.includes('api key') || reason.includes('provider connection')) return 'Check your provider connection in Profile → AI Lab.';
  if (reason.includes('rate limit') || reason.includes('too many requests') || reason.includes('quota') || reason.includes('429')) return 'The request hit a usage limit. Try again later.';
  if (reason.includes('unauthorized') || reason.includes('authentication') || reason.includes('authorization header') || reason.includes('401')) return 'Sign in again before retrying.';
  if (reason.includes('too large') || reason.includes('413')) return 'The original question or its files are too large to resend.';
  if (reason.includes('ended early') || reason.includes('stopped after')) return 'The replacement stopped before it finished.';
  return 'Could not generate a new answer.';
}

function formatAuthError(error: string): { message: string; toastTitle: string; isAuthError: boolean } {
  const trimmed = error.trim();
  const lower = trimmed.toLowerCase();
  const isProviderKeyError =
    lower.includes('rejected your api key') ||
    lower.includes('no working ai provider key');
  const isAuth =
    !isProviderKeyError &&
    (lower.includes('unauthorized') ||
      lower.includes('401') ||
      lower.includes('authentication failed') ||
      lower.includes('authentication required') ||
      lower.includes('invalid or expired') ||
      lower.includes('authorization header') ||
      lower.includes('api key required'));

  if (isAuth) {
    return {
      message: `**🔒 Session Expired** — Your login session has expired or you need to sign in again.

Please **sign out and sign back in** to continue using the AI assistant.`,
      toastTitle: 'Session Expired — Please Sign In Again',
      isAuthError: true,
    };
  }

  if (
    lower.includes('out of credits') ||
    lower.includes('out of pollen') ||
    lower.includes('temporarily rate-limited')
  ) {
    return {
      message: trimmed,
      toastTitle: 'Provider Limit Reached',
      isAuthError: false,
    };
  }

  if (trimmed) {
    return {
      message: trimmed.length > 260 ? `${trimmed.slice(0, 260)}...` : trimmed,
      toastTitle: 'Response Error',
      isAuthError: false,
    };
  }

  return {
    message: 'Sorry, something went wrong while generating a response. Please try again.',
    toastTitle: 'Response Error',
    isAuthError: false,
  };
}

export function ChatPanel({
  isOpen,
  onClose,
  topic,
  initialMessage,
  initialMode = 'chat',
  mindMapData: canvasMap,
  sessionId,
  usePdfContext: propUsePdfContext = false,
  onUsePdfContextChange,
  sourceFileContent: canvasSourceContent,
  sourceFileType: canvasSourceType,
  isSourceContextLoading: isCanvasSourceLoading = false,
  sourceContextError: canvasSourceError = null,
  onRetrySourceContext,
  onMindMapGenerated,
  onAddMindMapPin,
  onRemoveMindMapPin,
  canvasPinnedMessages = [],
  onCanvasUnpin,
  onAllPinsUnpin,
  initialView,
  onQuizDeepen,
  onTopicClick,
  onLatestResponse,
  onApplyMapProposal,
}: ChatPanelProps) {
  const { toast } = useToast();
  const { user, session } = useAuth();
  const { config: providerOptionsConfig, updateConfig } = useAIConfig();
  const providerOptions = useMemo(() => ({
    provider: providerOptionsConfig.provider,
    apiKey: providerOptionsConfig.provider === 'pollinations'
      ? providerOptionsConfig.pollinationsApiKey
      : providerOptionsConfig.provider === 'nvidia'
        ? providerOptionsConfig.nvidiaApiKey
        : providerOptionsConfig.provider === 'freellmapi'
          ? providerOptionsConfig.freellmapiApiKey || providerOptionsConfig.apiKey
          : providerOptionsConfig.openrouterApiKey || providerOptionsConfig.apiKey,
    baseUrl: providerOptionsConfig.provider === 'freellmapi'
      ? providerOptionsConfig.freellmapiBaseUrl
      : undefined,
    model: providerOptionsConfig.textModel || providerOptionsConfig.pollinationsModel,
    userId: user?.id,
  }), [providerOptionsConfig.provider, providerOptionsConfig.apiKey, providerOptionsConfig.openrouterApiKey, providerOptionsConfig.pollinationsApiKey, providerOptionsConfig.nvidiaApiKey, providerOptionsConfig.freellmapiApiKey, providerOptionsConfig.freellmapiBaseUrl, providerOptionsConfig.textModel, providerOptionsConfig.pollinationsModel, user?.id]);

  // 1. MIGRATION & PERSISTENCE
  const {
    sessions,
    activeSessionId,
    setActiveSessionId,
    updateSession,
    createSession,
    deleteSession: deleteSessionFromDb,
    isLoading: isSessionLoading,
    isSyncing,
    hasSaveError,
    hasLoadError,
    retryFailedSaves,
    retryLoad,
  } = useChatPersistence();

  const activeSession = sessions.find(item => item.id === activeSessionId) ?? null;
  // The page sets the default conversation, but the selected conversation owns AI context.
  const draftChatId = canvasMap?.canvasDraftId ? 'draft:' + canvasMap.canvasDraftId : null;
  const canvasChatId = canvasMap?.id || sessionId || draftChatId;
  const isCurrentMapChat = Boolean(activeSession?.mapId && (activeSession.mapId === canvasChatId || activeSession.mapId === draftChatId));
  const needsLinkedMap = Boolean(activeSession?.mapId && (!isCurrentMapChat || !canvasMap));
  const mindMapData = isCurrentMapChat ? canvasMap : undefined;
  const sourceFileContent = isCurrentMapChat ? canvasSourceContent : undefined;
  const sourceFileType = isCurrentMapChat ? canvasSourceType : undefined;
  const isSourceContextLoading = isCurrentMapChat && isCanvasSourceLoading;
  const sourceContextError = isCurrentMapChat ? canvasSourceError : null;
  const sourceContextBlocked = isSourceContextLoading || Boolean(sourceContextError);
  const chatContextLabel = activeSession?.mapId
    ? `Map chat · ${activeSession.mapTitle || activeSession.title}`
    : 'General chat';

  // 1. STATE MANAGEMENT
  const [input, setInput] = useState('');
  const [answerLength, setAnswerLength] = useState<ChatAnswerLength>(DEFAULT_CHAT_ANSWER_LENGTH);
  const [isLoading, setIsLoading] = useState(false);
  const [view, setView] = useState<'chat' | 'history' | 'pins' | 'pin-chat' | 'canvas-pins'>('chat');
  const hasCanvasPinsView = Boolean(canvasMap || onAddMindMapPin || canvasPinnedMessages.length);
  const [mapPinsSnapshot, setMapPinsSnapshot] = useState<{ userId: string; pins: { mapId: string; pin: PinnedMessage }[] }>();
  const allPins = useMemo(() => collectChatPins(sessions, mapPinsSnapshot?.userId === user?.id ? mapPinsSnapshot?.pins : undefined),
    [sessions, mapPinsSnapshot, user?.id]);
  const latestPinsRequest = useRef(0);
  const [isLoadingPins, setIsLoadingPins] = useState(false);
  const [activeChatPin, setActiveChatPin] = useState<PinnedMessage | null>(null);
  const [pinChatMessages, setPinChatMessages] = useState<{ role: 'user' | 'ai'; content: string }[]>([]);
  const [pinChatInput, setPinChatInput] = useState('');
  const [isPinChatLoading, setIsPinChatLoading] = useState(false);
  const pinChatTopRef = useRef<HTMLDivElement>(null);
  const pinChatEndRef = useRef<HTMLDivElement>(null);
  const pinChatInitializedRef = useRef(false);
  const cleanupResizeRef = useRef<(() => void) | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [createMindmapOpen, setCreateMindmapOpen] = useState(false);
  const [createMindmapContent, setCreateMindmapContent] = useState('');
  const [createMindmapUserMessage, setCreateMindmapUserMessage] = useState('');
  const [unpinConfirmId, setUnpinConfirmId] = useState<string | null>(null);

  // ATTACHMENTS STATE
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const chatDraftRevision = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentSendLock = useRef(false);
  // Release only after the prepared attachment state has committed.
  useLayoutEffect(() => {
    if (!isProcessingFiles) attachmentSendLock.current = false;
  }, [isProcessingFiles, attachments]);

  // RESIZE STATE
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!isOpen || !viewport) return;

    // On-screen keyboards can reduce the visual viewport without resizing the sheet.
    const clear = () => {
      sheetRef.current?.style.removeProperty('--chat-keyboard-height');
      sheetRef.current?.style.removeProperty('--chat-keyboard-offset');
    };
    const update = () => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (viewport.scale !== 1 || !sheet.contains(document.activeElement) || document.activeElement?.id !== 'chat-input') {
        clear();
        return;
      }
      sheet.style.setProperty('--chat-keyboard-height', `${viewport.height}px`);
      sheet.style.setProperty('--chat-keyboard-offset', `${viewport.offsetTop}px`);
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    const resetOnComposerBlur = (event: FocusEvent) => {
      if (event.target === sheetRef.current?.querySelector('#chat-input')) clear();
    };
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', resetOnComposerBlur);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', resetOnComposerBlur);
      clear();
    };
  }, [isOpen]);
  const [panelWidth, setPanelWidth] = useLocalStorage('mindscape-chat-panel-width', 500);
  const [isResizing, setIsResizing] = useState(false);

  // REMEMBER LAST VIEW

  // ENTITY ACTION MENU STATE
  const [explainTopic, setExplainTopic] = useState<string | null>(null);
  const [explainContext, setExplainContext] = useState<string>('');
  const [isExplainHistoryOpen, setIsExplainHistoryOpen] = useState(false);

  // TEXT SELECTION ACTION MENU STATE
  const [selectedText, setSelectedText] = useState('');
  const [selectionPosition, setSelectionPosition] = useState<{ x: number; y: number } | null>(null);

  // URL SCRAPING STATE
  const [processedUrls, setProcessedUrls] = useState<Set<string>>(new Set());
  const [isScrapingUrl, setIsScrapingUrl] = useState(false);



  // Resize constants
  const MIN_WIDTH = 600;
  const MAX_WIDTH = 900;

  const [openRelatedKey, setOpenRelatedKey] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasSentInitialMessage = useRef(false);
  const quizSelectorAddedRef = useRef(false);

  // QUIZ STATE
  const [isQuizLoading, setIsQuizLoading] = useState(false);
  const quizGenerationLock = useRef(false);
  const [isDeepeningMap, setIsDeepeningMap] = useState(false);
  const [deepenedTags, setDeepenedTags] = useState<string[]>([]);
  const [quizShowingDifficultySelector, setQuizShowingDifficultySelector] = useState(false);
  const [hiddenSelectorMessages, setHiddenSelectorMessages] = useState<Set<number>>(new Set());

  // PDF CONTEXT STATE
  const [localUsePdfContext, setLocalUsePdfContext] = useState(propUsePdfContext);
  const [prevPropUsePdfContext, setPrevPropUsePdfContext] = useState(propUsePdfContext);
  const [prevIsOpenForExplain, setPrevIsOpenForExplain] = useState(isOpen);

  // Sync with prop if it changes externally
  if (propUsePdfContext !== prevPropUsePdfContext) {
    setPrevPropUsePdfContext(propUsePdfContext);
    setLocalUsePdfContext(propUsePdfContext);
  }

  // Reset explanations state when chat panel sheet closes
  if (isOpen !== prevIsOpenForExplain) {
    setPrevIsOpenForExplain(isOpen);
    if (!isOpen) {
      setExplainTopic(null);
      setIsExplainHistoryOpen(false);
    }
  }

  const usePdfContext = isCurrentMapChat && localUsePdfContext;
  const setUsePdfContext = (val: boolean) => {
    setLocalUsePdfContext(val);
    if (onUsePdfContextChange) onUsePdfContextChange(val);
  };

  type PendingReply = { sessionId: string; messageId: string; regenerating: boolean; agentId: string | null; usesSource: boolean };
  const pendingReplyRef = useRef<PendingReply | null>(null);
  const [pendingReply, setPendingReply] = useState<PendingReply | null>(null);
  const [regenerationNotice, setRegenerationNotice] = useState<{
    sessionId: string; messageId: string; text: string; temporary?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!regenerationNotice?.temporary) return;
    const timer = window.setTimeout(() => {
      setRegenerationNotice(current => current === regenerationNotice ? null : current);
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [regenerationNotice]);
  const [agentChoices, setAgentChoices] = useState<Record<string, string | null>>({});
  const [chatAgents, setChatAgents] = useState<ChatAgentOption[]>([]);
  const personaIcons = useMemo(() => new Map(chatAgents.map(agent => [agent.id, agent.icon])), [chatAgents]);
  const [agentCatalogStatus, setAgentCatalogStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const choiceKey = user?.id && activeSessionId ? `${user.id}:${activeSessionId}` : null;
  const savedAgentId = getLastChatAgent(activeSession?.messages);
  const selectedAgentId = choiceKey && Object.prototype.hasOwnProperty.call(agentChoices, choiceKey)
    ? agentChoices[choiceKey]
    : savedAgentId;
  const selectAgent = (value: string) => {
    if (!choiceKey || needsLinkedMap) return;
    if (value !== STANDARD_CHAT_AGENT && !chatAgents.some(agent => agent.id === value)) return;
    setAgentChoices(previous => ({ ...previous, [choiceKey]: value === STANDARD_CHAT_AGENT ? null : value }));
  };
  const standardRouting = useMemo(() => ({
    apiKey: providerOptions.apiKey,
    baseUrl: providerOptionsConfig.provider === 'freellmapi' ? providerOptions.baseUrl : undefined,
    provider: providerOptionsConfig.provider,
    model: providerOptionsConfig.textModel || providerOptionsConfig.pollinationsModel || undefined,
  }), [providerOptions.apiKey, providerOptions.baseUrl, providerOptionsConfig.provider, providerOptionsConfig.textModel, providerOptionsConfig.pollinationsModel]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const request = new AbortController();
    fetch('/api/agents?category=chat', { signal: request.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (!Array.isArray(data?.agents)) {
          setAgentCatalogStatus('unavailable');
          return;
        }
        setChatAgents(data.agents.filter(isChatAgentOption));
        setAgentCatalogStatus('ready');
      })
      .catch(() => { if (active) setAgentCatalogStatus('unavailable'); });
    return () => {
      active = false;
      request.abort();
    };
  }, [isOpen]);
  const relatedJobs = useRef(new Map<string, symbol>());
  const { startStream, stopStream, text: streamText, isStreaming, error: streamError, reasoning, toolCalls, proposals, dismissProposal } = useStreamingChat();
  const activeStreamingId = pendingReply && pendingReply.sessionId === activeSessionId ? pendingReply.messageId : undefined;

  const latestSessionsRef = useRef(sessions);
  const latestActiveSessionIdRef = useRef(activeSessionId);
  const latestProviderOptionsRef = useRef(providerOptions);
  const latestOnLatestResponseRef = useRef(onLatestResponse);

  useEffect(() => {
    latestSessionsRef.current = sessions;
    latestActiveSessionIdRef.current = activeSessionId;
    latestProviderOptionsRef.current = providerOptions;
    latestOnLatestResponseRef.current = onLatestResponse;
  }, [sessions, activeSessionId, providerOptions, onLatestResponse]);

  const beginReply = useCallback((reply: PendingReply) => {
    if (pendingReplyRef.current) return false;
    pendingReplyRef.current = reply;
    setPendingReply(reply);
    setRegenerationNotice(null);
    setOpenRelatedKey(null);
    return true;
  }, [setOpenRelatedKey, setPendingReply, setRegenerationNotice]);

  const finishReply = useCallback((outcome: 'complete' | 'error' | 'stopped') => {
    const reply = pendingReplyRef.current;
    if (!reply) return;
    pendingReplyRef.current = null;
    setPendingReply(null);

    const owner = latestSessionsRef.current.find(item => item.id === reply.sessionId);
    const messageIndex = owner?.messages.findIndex(message => message.id === reply.messageId) ?? -1;
    if (!owner || messageIndex < 0) return;
    const hasText = Boolean(streamText.trim());
    const succeeded = outcome === 'complete' && hasText;
    const failure = outcome === 'error' ? formatAuthError(streamError || '') : null;
    const noAnswer = 'No response was received. Use Regenerate to try again.';
    const stopped = 'Response stopped. Use Regenerate to try again.';

    // Regeneration previews a replacement but never saves it until it succeeds.
    const updatedMessages = [...owner.messages];
    if (succeeded || !reply.regenerating) {
      let content = streamText;
      if (failure) {
        content = hasText ? streamText + '\n\n*Response interrupted. Please try again.*' : failure.message;
      } else if (!hasText) {
        content = outcome === 'stopped' ? stopped : noAnswer;
      }
      updatedMessages[messageIndex] = { ...updatedMessages[messageIndex], content,
        ...(succeeded ? { relatedQuestions: undefined, reasoning: reasoning || undefined, thoughtChain: undefined } : {}) };
      const replacement = updatedMessages[messageIndex];
      updateSession(reply.sessionId, current => current.messages.some(message => message.id === reply.messageId)
        ? { messages: current.messages.map(message => message.id === reply.messageId
          ? { ...message, content: replacement.content, relatedQuestions: replacement.relatedQuestions,
            reasoning: replacement.reasoning, thoughtChain: replacement.thoughtChain }
          : message) }
        : null);
    }

    if (reply.regenerating) {
      let text: string;
      if (succeeded) {
        text = streamText.trim() === owner.messages[messageIndex].content.trim()
          ? 'Regenerated. The model returned the same answer.'
          : 'Answer regenerated.';
      } else {
        const reason = outcome === 'stopped' ? 'Stopped.' : outcome === 'complete'
          ? 'The model returned no answer.' : explainRegenerationError(streamError || '');
        text = `${reason} The previous reply is unchanged.`;
      }
      setRegenerationNotice({ sessionId: reply.sessionId, messageId: reply.messageId, text, temporary: succeeded });
    }
    const isActive = latestActiveSessionIdRef.current === reply.sessionId;
    if (failure && isActive && !reply.regenerating) {
      toast({
        variant: 'destructive', title: failure.toastTitle,
        description: failure.isAuthError ? 'Sign out and sign back in to continue.' : failure.message
      });
    } else if (isActive && !reply.regenerating && outcome === 'complete' && !hasText) {
      toast({ variant: 'destructive', title: 'No response received', description: noAnswer });
    }
    if (!succeeded) return;
    if (isActive && isCurrentMapChat && messageIndex === updatedMessages.length - 1) {
      latestOnLatestResponseRef.current?.(streamText);
    }

    const key = `${reply.sessionId}:${reply.messageId}`;
    const job = Symbol();
    relatedJobs.current.set(key, job);
    const sourceMap = isActive && isCurrentMapChat ? mindMapData : undefined;
    const replaySource = Boolean(reply.usesSource && sourceMap);
    void generateRelatedQuestionsAction({
      topic: owner.title,
      mindMapData: sourceMap ? toPlainObject(withoutMapSourceFiles(sourceMap)) : undefined,
      history: buildChatHistory(updatedMessages.slice(0, messageIndex + 1)),
      usePdfContext: replaySource,
      pdfContext: replaySource && sourceMap?.pdfContext ? JSON.stringify(sourceMap.pdfContext) : undefined,
    }, latestProviderOptionsRef.current).then(({ data }) => {
      const questions = data?.questions;
      if (!questions?.length || relatedJobs.current.get(key) !== job) return;
      updateSession(reply.sessionId, current => {
        if (!current.messages.some(message => message.id === reply.messageId && message.content === streamText)) return null;
        return { messages: current.messages.map(message => message.id === reply.messageId
          ? { ...message, relatedQuestions: questions }
          : message) };
      });
    }).catch(() => {}).finally(() => {
      if (relatedJobs.current.get(key) === job) relatedJobs.current.delete(key);
    });
  }, [isCurrentMapChat, mindMapData, reasoning, streamError, streamText, toast, updateSession, setPendingReply, setRegenerationNotice]);

  useEffect(() => {
    if (!isStreaming) finishReply(streamError ? 'error' : 'complete');
  }, [finishReply, isStreaming, streamError]);

  const handleStopReply = () => {
    finishReply('stopped');
    stopStream();
  };

  /**
   * Starts a new chat session.
   */
  const supabase = getSupabaseClient();
  const loadAllUserPins = useCallback(async () => {
    if (!user) return;
    const request = ++latestPinsRequest.current;
    setIsLoadingPins(true);
    try {
      const { data, error } = await supabase
        .from('mindmaps')
        .select('id, pinned_messages')
        .eq('user_id', user.id);
      if (error) throw error;
      if (latestPinsRequest.current !== request) return;
      const pins = (data ?? []).flatMap(map => Array.isArray(map.pinned_messages)
        ? (map.pinned_messages as PinnedMessage[]).map(pin => ({ mapId: map.id, pin }))
        : []);
      setMapPinsSnapshot({ userId: user.id, pins });
    } catch (e) {
      if (latestPinsRequest.current === request) {
        console.error('Failed to load map pins:', e);
        toast({ variant: 'destructive', title: 'Could not load map pins' });
      }
    } finally {
      if (latestPinsRequest.current === request) setIsLoadingPins(false);
    }
    // supabase omitted — stable getSupabaseClient() result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, toast]);

  useEffect(() => {
    return () => { latestPinsRequest.current += 1; };
  }, [user?.id]);

  const resetChatDraft = useCallback(() => {
    chatDraftRevision.current += 1;
    attachmentSendLock.current = false;
    if (fileInputRef.current) fileInputRef.current.value = '';
    setInput('');
    setAttachments([]);
    setIsProcessingFiles(false);
    setIsScrapingUrl(false);
    setOpenRelatedKey(null);
  }, [setOpenRelatedKey, setInput, setAttachments, setIsProcessingFiles, setIsScrapingUrl]);

  const startNewChat = useCallback(async () => {
    const mapTitle = canvasMap?.topic || topic;
    const newId = await createSession(canvasChatId ? mapTitle : 'General Conversation', canvasChatId, canvasChatId ? mapTitle : 'General');
    if (newId) {
      resetChatDraft();
      setView('chat');
      quizSelectorAddedRef.current = false;
    }
  }, [canvasChatId, canvasMap?.topic, createSession, resetChatDraft, topic, setView]);

  // Handle initialMode to trigger quiz selector
  useEffect(() => {
    if (!isOpen || initialMode !== 'quiz' || !isCurrentMapChat || needsLinkedMap) return;
    if (!activeSessionId || quizSelectorAddedRef.current) return;

    quizSelectorAddedRef.current = true;
    const currentSession = sessions.find(s => s.id === activeSessionId);
    if (currentSession?.messages.some(m => m.type === 'quiz-selector')) return;

    const quizSelectorMessage: ChatMessage = {
      id: `msg-${Date.now()}-quiz-sel`,
      role: 'ai',
      content: `I'm ready to prepare a comprehensive quiz for you on **${topic}**. Which level of challenge should I architect for you?`,
      type: 'quiz-selector',
      timestamp: Date.now()
    };
    updateSession(activeSessionId, current => ({ messages: [...current.messages, quizSelectorMessage] }));
  }, [isOpen, initialMode, isCurrentMapChat, needsLinkedMap, activeSessionId, topic, updateSession, sessions]);

  const messages = activeSession?.messages ?? [];

  /**
   * Sends a message to the AI assistant and updates the current session.
   */
  const handleSend = useCallback(async (messageToSend?: ChatLaunchMessage) => {
    const rawContent = (typeof messageToSend === 'object' ? messageToSend.content : messageToSend || input).trim();
    const currentAttachments = [...attachments];
    const content = rawContent || (currentAttachments.length > 0 ? 'Please analyze the attached file(s).' : '');
    const modelPrompt = typeof messageToSend === 'object' ? messageToSend.modelPrompt : undefined;
    if (!content || !activeSessionId || needsLinkedMap || sourceContextBlocked || isProcessingFiles || isScrapingUrl) return;

    if (attachmentSendLock.current || pendingReplyRef.current) return;
    const newMessage: ChatMessage = {
      id: `msg-${Date.now()}-user`,
      role: 'user',
      content,
      ...(modelPrompt ? { modelPrompt } : {}),
      agentId: selectedAgentId,
      ...(modelPrompt ? {} : { answerLength }),
      useSourceContext: usePdfContext,
      type: 'text',
      attachments: currentAttachments.map(a => ({ name: a.name, type: a.type, ...(a.storageFileId ? { storageFileId: a.storageFileId } : { content: a.content }) })),
      timestamp: Date.now()
    };
    setAttachments([]); // Clear UI immediately

    const currentMessages = activeSession?.messages ?? [];

    if (!messageToSend) {
      setInput('');
    }

    // Don't show loading spinner - streaming handles the UI
    setIsLoading(false);

    // Create placeholder for streaming response
    const streamingMessageId = `msg-${Date.now()}-ai-stream`;
    const assistantMessagePlaceholder: ChatMessage = {
      id: streamingMessageId,
      role: 'ai',
      content: '', // Will be updated as stream progresses
      replyToMessageId: newMessage.id,
      personaIcon: selectedAgentId ? personaIcons.get(selectedAgentId) : undefined,
      type: 'text',
      timestamp: Date.now()
    };

    // Add placeholder message
    updateSession(activeSessionId, current => ({ messages: [...current.messages, newMessage, assistantMessagePlaceholder] }));

    // Track this message as streaming
    beginReply({ sessionId: activeSessionId, messageId: streamingMessageId, regenerating: false, agentId: selectedAgentId, usesSource: usePdfContext });

    // If context toggle is on, and we have a source file, include it as an attachment
    const combinedAttachments = [...currentAttachments];
    if (usePdfContext && sourceFileContent && sourceFileType) {
      combinedAttachments.push({
        type: sourceFileType,
        name: `Source ${sourceFileType === 'image' ? 'Image' : 'Document'}`,
        content: sourceFileContent
      });
    }

    // Start streaming
    startStream({
      question: modelPrompt ?? content,
      answerLength: modelPrompt ? undefined : answerLength,
      topic: activeSession?.title || topic,
      history: buildChatHistory(currentMessages),
      usePdfContext,
      pdfContext: usePdfContext ? mindMapData?.pdfContext : undefined,
      sessionId: activeSessionId,
      ...(selectedAgentId ? { agentId: selectedAgentId } : standardRouting),
      attachments: combinedAttachments.map(a => ({ type: a.type, name: a.name, content: a.content })),
      token: session?.access_token,
      mindMapData: mindMapData ? toPlainObject(withoutMapSourceFiles(mindMapData)) : undefined,
    });

  }, [
    input,
    answerLength,
    attachments,
    activeSessionId,
    activeSession?.messages,
    activeSession?.title,
    topic,
    selectedAgentId,
    personaIcons,
    standardRouting,
    session,
    needsLinkedMap,
    sourceFileContent,
    sourceContextBlocked,
    isProcessingFiles,
    isScrapingUrl,
    sourceFileType,
    usePdfContext,
    mindMapData,
    updateSession,
    startStream,
    beginReply, setAttachments, setInput, setIsLoading,
  ]);

  /**
   * Handles file selection and processing (PDF, TXT, Images)
   */
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length || !activeSessionId || needsLinkedMap || attachmentSendLock.current) return;

    const revision = chatDraftRevision.current;
    attachmentSendLock.current = true;
    setIsProcessingFiles(true);
    const newAttachments: Attachment[] = [];

    for (const file of Array.from(files)) {
      try {
        if (file.type.startsWith('image/')) {
          const rawBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Image could not be read.'));
            reader.onerror = () => reject(reader.error || new Error('Image could not be read.'));
            reader.onabort = () => reject(new Error('Image read was cancelled.'));
            reader.readAsDataURL(file);
          });

          let content = rawBase64;
          try {
            content = await resizeImage(rawBase64, 2048, 0.8);
          } catch (err) {
            console.warn('Resize failed, using original:', err);
          }

          newAttachments.push({ type: 'image', name: file.name, content, file });
        } else if (file.type === 'application/pdf') {
          const arrayBuffer = await file.arrayBuffer();
          const { content: text } = await parsePdfContent(arrayBuffer);
          newAttachments.push({ type: 'pdf', name: file.name, content: text, file });
        } else if (file.type === 'text/plain') {
          const text = await file.text();
          newAttachments.push({ type: 'text', name: file.name, content: text, file });
        } else {
          toast({ title: "Unsupported file type", description: `${file.name} cannot be attached.`, variant: "destructive" });
        }
      } catch (err) {
        console.error(`Error processing file ${file.name}:`, err);
        toast({ title: "File Error", description: `Could not process ${file.name}`, variant: "destructive" });
      }
    }

    if (revision !== chatDraftRevision.current) return;
    setAttachments(prev => [...prev, ...newAttachments]);
    setIsProcessingFiles(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  /**
   * Generates a quiz based on the current topic.
   */
  const handleStartQuiz = useCallback(async (difficulty: 'easy' | 'medium' | 'hard' = 'medium', messageIndex?: number) => {
    if (!activeSessionId || needsLinkedMap || sourceContextBlocked || isQuizLoading || quizGenerationLock.current) return;
    quizGenerationLock.current = true;

    // Mark this selector message as hidden if index provided
    if (messageIndex !== undefined) {
      setHiddenSelectorMessages(prev => new Set(prev).add(messageIndex));
    }

    setIsQuizLoading(true);
    setQuizShowingDifficultySelector(false);

    // Context for mind map if available - serialize timestamps for JSON delivery
    const mindMapContext = mindMapData ? JSON.stringify(toPlainObject(withoutMapSourceFiles(mindMapData))) : undefined;

    try {
      const { data, error } = await generateQuizAction({
        topic: (isCurrentMapChat ? topic : activeSession?.title) || 'General Knowledge',
        difficulty,
        mindMapContext,
        usePdfContext,
        pdfContext: usePdfContext && mindMapData?.pdfContext ? JSON.stringify(mindMapData.pdfContext) : undefined
      }, providerOptions);

      if (error || !data) {
        toast({
          title: "Quiz Generation Failed",
          description: error || "Try again later",
          variant: "destructive"
        });
        if (messageIndex !== undefined) {
          setHiddenSelectorMessages(prev => {
            const next = new Set(prev);
            next.delete(messageIndex);
            return next;
          });
        }
        setQuizShowingDifficultySelector(true);
        return;
      }

      const quizMessage: ChatMessage = {
        id: `msg-${Date.now()}-quiz`,
        role: 'ai',
        content: `I've generated a ${difficulty} quiz about ${topic}. Let's test your knowledge!`,
        type: 'quiz',
        quiz: data,
        timestamp: Date.now()
      };

      updateSession(activeSessionId, current => ({ messages: [...current.messages, quizMessage] }));
    } catch (err) {
      toast({
        title: "Quiz Generation Failed",
        description: err instanceof Error ? err.message : "Try again later",
        variant: "destructive"
      });
      if (messageIndex !== undefined) {
        setHiddenSelectorMessages(prev => {
          const next = new Set(prev);
          next.delete(messageIndex);
          return next;
        });
      }
      setQuizShowingDifficultySelector(true);
    } finally {
      quizGenerationLock.current = false;
      setIsQuizLoading(false);
    }
  }, [activeSessionId, activeSession, topic, isCurrentMapChat, needsLinkedMap, sourceContextBlocked, isQuizLoading, mindMapData, usePdfContext, providerOptions, updateSession, toast, setHiddenSelectorMessages, setIsQuizLoading, setQuizShowingDifficultySelector]);

  /**
   * Handles quiz submission and results calculation
   */
  const handleQuizSubmit = useCallback(async (messageIndex: number, answers: Record<string, string>) => {
    if (!activeSession || !activeSessionId) return;
    const message = activeSession.messages[messageIndex];
    if (!message.quiz) return;

    const supabase = user?.id ? getSupabaseClient() : undefined;
    const { results, sessionWeakTags } = await processQuizSubmission({
      quiz: message.quiz,
      answers,
      userId: user?.id,
      mapId: activeSession?.mapId || null,
      topic,
      existingWeakTags: activeSession.weakTags || [],
      supabase,
      onQuizDeepen: isCurrentMapChat ? onQuizDeepen : undefined,
    });

    const resultMessage: ChatMessage = {
      id: `msg-${Date.now()}-result`,
      role: 'ai',
      content: `Quiz Results: You scored ${results.score}/${results.totalQuestions}`,
      type: 'quiz-result',
      quizResult: results,
      quiz: message.quiz, // Keep original quiz for reference in regeneration
      timestamp: Date.now()
    };

    updateSession(activeSessionId, current => ({
      messages: [...current.messages, resultMessage],
      quizHistory: [...(current.quizHistory || []), results],
      weakTags: [...new Set([...(current.weakTags || []), ...sessionWeakTags])],
    }));
  }, [activeSession, activeSessionId, updateSession, onQuizDeepen, isCurrentMapChat, topic, user?.id]);

  const handleInlineQuizSubmit = useCallback(async (quiz: Quiz, answers: Record<string, string>) => {
    if (!activeSession || !activeSessionId) return;

    const supabase = user?.id ? getSupabaseClient() : undefined;
    const { results, sessionWeakTags } = await processQuizSubmission({
      quiz,
      answers,
      userId: user?.id,
      mapId: activeSession?.mapId || null,
      topic,
      existingWeakTags: activeSession.weakTags || [],
      supabase,
      onQuizDeepen: isCurrentMapChat ? onQuizDeepen : undefined,
    });

    const resultMessage: ChatMessage = {
      id: `msg-${Date.now()}-result`,
      role: 'ai',
      content: `Inline Quiz Results: You scored ${results.score}/${results.totalQuestions}`,
      type: 'quiz-result',
      quizResult: results,
      quiz: quiz,
      timestamp: Date.now()
    };

    updateSession(activeSessionId, current => ({
      messages: [...current.messages, resultMessage],
      quizHistory: [...(current.quizHistory || []), results],
      weakTags: [...new Set([...(current.weakTags || []), ...sessionWeakTags])],
    }));
  }, [activeSession, activeSessionId, updateSession, onQuizDeepen, isCurrentMapChat, topic, user?.id]);

  /**
   * Handles adaptive quiz regeneration
   */
  const handleRegenerateQuiz = useCallback(async (_prevQuiz: Quiz, result: QuizResult) => {
    if (!activeSessionId) return;

    const weakAreas = Object.keys(result.weakAreas);

    // Instead of immediately regenerating, show a difficulty selector
    const selectorMessage: ChatMessage = {
      id: `msg-${Date.now()}-reg-selector`,
      role: 'ai',
      content: `Based on your performance, I can prepare a follow-up quiz${weakAreas.length > 0 ? ` focusing on: ${weakAreas.join(', ')}` : ''}. Which difficulty level would you like?`,
      type: 'quiz-selector',
      timestamp: Date.now()
    };

    updateSession(activeSessionId, current => ({ messages: [...current.messages, selectorMessage] }));
  }, [activeSessionId, updateSession]);





  // Global listener for code block buttons (Copy/Run)
  useEffect(() => {
    const handleGlobalClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement;

      // Handle Copy Button
      const copyBtn = target.closest('.code-copy-btn');
      if (copyBtn) {
        const base64Code = copyBtn.getAttribute('data-code');
        if (base64Code) {
          try {
            const code = decodeURIComponent(escape(atob(base64Code)));
            await navigator.clipboard.writeText(code);
            toast({
              title: "Copied!",
              description: "Code copied to clipboard",
            });
          } catch {
            toast({ title: 'Copy failed', description: 'Select the code and copy it manually.', variant: 'destructive' });
          }
        }
        return;
      }

      // Handle Run Button
      const runBtn = target.closest('.code-run-btn');
      if (runBtn) {
        const lang = runBtn.getAttribute('data-lang');
        toast({
          title: "Code Execution",
          description: `${lang} runner is coming soon to MindScape!`,
        });
        return;
      }

      // Handle Table Copy Button
      const tableCopyBtn = target.closest('.table-copy-btn');
      if (tableCopyBtn) {
        const base64Markdown = tableCopyBtn.getAttribute('data-markdown');
        if (base64Markdown) {
          try {
            const markdown = decodeURIComponent(escape(atob(base64Markdown)));
            await navigator.clipboard.writeText(markdown);
            toast({
              title: "Table Copied!",
              description: "Markdown table copied to clipboard",
            });
          } catch {
            toast({ title: 'Copy failed', description: 'Select the table and copy it manually.', variant: 'destructive' });
          }
        }
        return;
      }
    };

    document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [toast]);

  // handleUrlScrape function
  // Entity action handler for EntityActionMenu
  const handleEntityAction = useCallback((action: EntityAction, topic: string) => {
    switch (action) {
      case 'ask':
        handleSend(buildDeepDivePrompt(topic));
        break;
      case 'explore':
        toast({ title: 'Exploring', description: `Navigating to "${topic}"...` });
        if (isCurrentMapChat) onTopicClick?.(topic);
        break;
      case 'explain':
        if (!topic) {
          toast({ title: 'Nothing to explain', description: 'Please try selecting a specific topic or concept.' });
          return;
        }
        setExplainTopic(topic);
        setExplainContext(mindMapData?.topic || activeSession?.title || topic);
        break;
    }
  }, [handleSend, isCurrentMapChat, mindMapData?.topic, activeSession?.title, toast, onTopicClick, setExplainTopic, setExplainContext]);

  const handleExplanationGenerated = useCallback((explainTopic: string, explanationText: string) => {
    if (!activeSessionId) return;
    const newExplainMessage: ChatMessage = {
      id: `explain-${Date.now()}`,
      role: 'ai',
      type: 'quick-explain',
      topic: explainTopic,
      content: explanationText,
      timestamp: Date.now()
    };
    updateSession(activeSessionId, {
      messages: [...(activeSession?.messages || []), newExplainMessage]
    });
  }, [activeSessionId, activeSession, updateSession]);

  const historyExplanations = useMemo(() => {
    const msgs = activeSession?.messages;
    if (!msgs) return [];
    return msgs
      .filter(m => m.type === 'quick-explain')
      .map(m => ({
        topic: m.topic || '',
        content: m.content,
        timestamp: toDate(m.timestamp).getTime()
      }));
  }, [activeSession]);

  const handleUrlScrape = useCallback(async (url: string) => {
    if (!activeSessionId || needsLinkedMap) return;
    const revision = chatDraftRevision.current;
    setIsScrapingUrl(true);
    try {
      const response = await fetch('/api/scrape-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });

      if (!response.ok) throw new Error('Failed to scrape URL');

      const data = await response.json();
      if (revision !== chatDraftRevision.current) return;
      if (data.content) {
        setAttachments(prev => [
          ...prev,
          {
            type: 'text',
            name: data.title || 'Linked Content',
            content: `--- CONTENT FROM ${url} ---\n${data.content}\n---`
          }
        ]);
        toast({
          title: "Link Processed",
          description: `Added context from: ${data.title || url}`,
        });
      }
    } catch (err) {
      console.error('URL Scrape Error:', err);
    } finally {
      if (revision === chatDraftRevision.current) setIsScrapingUrl(false);
    }
  }, [activeSessionId, needsLinkedMap, toast, setIsScrapingUrl, setAttachments]);

  // URL AUTO-SCRAPE DETECTION
  useEffect(() => {
    const detectUrls = async () => {
      const urlRegex = /(https?:\/\/[^\s]+)/g;
      const matches = input.match(urlRegex);

      if (!matches) return;

      for (const url of matches) {
        if (!processedUrls.has(url)) {
          setProcessedUrls(prev => new Set(prev).add(url));
          await handleUrlScrape(url);
        }
      }
    };

    const timeoutId = setTimeout(detectUrls, 1000); // Debounce to avoid excessive calls
    return () => clearTimeout(timeoutId);
  }, [input, processedUrls, handleUrlScrape]);

  const visibleMessagesScrollKey = useMemo(() => {
    const list = activeSession?.messages ?? [];
    let count = 0;
    let last: ChatMessage | undefined;
    for (const m of list) {
      if (m.type !== 'quick-explain') {
        count++;
        last = m;
      }
    }
    return `${count}:${last?.id ?? ''}:${last?.content ?? ''}`;
  }, [activeSession?.messages]);

  /**
   * Scrolls the chat view to the latest assistant message or bottom.
   */
  const scrollToLatestMessage = () => {
    if (!isLoading && messages.length > 0) {
      let lastVisibleIndex = -1;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].type !== 'quick-explain') {
          lastVisibleIndex = i;
          break;
        }
      }
      if (lastVisibleIndex !== -1 && messages[lastVisibleIndex].role === 'ai') {
        const el = document.getElementById(`message-${activeSessionId}-${lastVisibleIndex}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen && view === 'chat') {
      const timer = setTimeout(() => {
        scrollToLatestMessage();
      }, 100);
      return () => clearTimeout(timer);
    }
    // scrollToLatestMessage omitted — regular function, changes on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, view, visibleMessagesScrollKey, isQuizLoading, isLoading]);

  // TEXT SELECTION DETECTION
  useEffect(() => {
    const handleMouseUp = (e: MouseEvent) => {
      // If the selection menu itself was clicked, do not clear
      if ((e.target as HTMLElement).closest('.text-selection-menu')) return;

      setTimeout(() => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed) {
          setSelectedText('');
          setSelectionPosition(null);
          return;
        }

        const text = selection.toString().trim();
        if (text.length === 0) {
          setSelectedText('');
          setSelectionPosition(null);
          return;
        }

        // Limit selection to elements inside the chat panel SheetContent
        const sheetEl = document.querySelector('.chat-panel-sheet-content');
        const isInside = sheetEl && sheetEl.contains(selection.anchorNode);

        if (isInside && sheetEl) {
          try {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            const sheetRect = sheetEl.getBoundingClientRect();
            setSelectionPosition({
              x: rect.left + rect.width / 2 - sheetRect.left,
              y: rect.top - sheetRect.top,
            });
            setSelectedText(text);
          } catch (err) {
            console.error('Error getting selection range rect:', err);
          }
        } else {
          setSelectedText('');
          setSelectionPosition(null);
        }
      }, 10);
    };

    document.addEventListener('mouseup', handleMouseUp);
    return () => document.removeEventListener('mouseup', handleMouseUp);
  }, []);

  // Summarize chat to generate a topic title
  useEffect(() => {
    if (
      activeSession &&
      activeSession.title === 'General Conversation' &&
      activeSession.messages.length >= 2 &&
      !isLoading
    ) {
      const sessionIdToUpdate = activeSession.id;
      summarizeChatAction({
        history: activeSession.messages.slice(0, 4).map(m => ({
          role: m.role === 'ai' ? 'assistant' : 'user',
          content: m.content
        })) as any
      }, latestProviderOptionsRef.current)
        .then(({ summary, error }) => {
          if (summary && !error) {
            updateSession(sessionIdToUpdate, { title: summary.topic });
          }
        });
    }
  }, [activeSession, isLoading, updateSession]);

  const openPageChat = useCallback(() => {
    const matching = latestSessionsRef.current.filter(item => item.mapId === canvasChatId || (draftChatId && item.mapId === draftChatId));
    const selected = matching.find(item => item.id === latestActiveSessionIdRef.current) ?? matching[0];
    if (selected) {
      if (selected.id !== latestActiveSessionIdRef.current) resetChatDraft();
      setActiveSessionId(selected.id);
      setView('chat');
    } else {
      void startNewChat();
    }
  }, [canvasChatId, draftChatId, resetChatDraft, setActiveSessionId, startNewChat, setView]);

  const savedCanvasId = canvasMap?.id;
  useEffect(() => {
    if (!savedCanvasId || !draftChatId) return;
    for (const chat of sessions) {
      if (chat.mapId === draftChatId) updateSession(chat.id, { mapId: savedCanvasId });
    }
  }, [savedCanvasId, draftChatId, sessions, updateSession]);

  const openedContext = useRef<{ mapId: string | null; message?: ChatLaunchMessage; mode: string } | null>(null);
  useEffect(() => {
    if (!isOpen) {
      openedContext.current = null;
      quizSelectorAddedRef.current = false;
      hasSentInitialMessage.current = false;
      return;
    }
    if (!user || isSessionLoading || hasLoadError || (canvasChatId && !canvasMap)) return;
    const timeoutId = setTimeout(() => {
      const previous = openedContext.current;
      if (previous?.mapId === canvasChatId && previous.message === initialMessage && previous.mode === initialMode) return;
      openedContext.current = { mapId: canvasChatId, message: initialMessage, mode: initialMode };
      openPageChat();
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [isOpen, user, isSessionLoading, hasLoadError, canvasChatId, canvasMap, initialMessage, initialMode, openPageChat]);

  useEffect(() => {
    if (!isOpen || !initialView || initialMessage || initialMode === 'quiz') return;
    const requested = initialView === 'canvas-pins' && !hasCanvasPinsView ? 'pins' : initialView;
    const timeoutId = setTimeout(() => {
      setView(requested);
      if (requested === 'pins' || requested === 'canvas-pins') void loadAllUserPins();
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [isOpen, initialView, initialMessage, initialMode, hasCanvasPinsView, loadAllUserPins]);

  /**
   * Handles sending an initial message if one is provided.
   * Resets the flag if the message changes (e.g. clicking different nodes)
   */
  useEffect(() => {
    if (initialMessage) {
      hasSentInitialMessage.current = false;
    }
  }, [initialMessage]);

  useEffect(() => {
    if (isOpen && initialMessage && !hasSentInitialMessage.current && isCurrentMapChat && !needsLinkedMap && !pendingReply && !sourceContextBlocked && !isProcessingFiles && !isScrapingUrl && !attachmentSendLock.current) {
      hasSentInitialMessage.current = true;
      handleSend(initialMessage);
    }
  }, [isOpen, initialMessage, isCurrentMapChat, needsLinkedMap, handleSend, sourceContextBlocked, isProcessingFiles, isScrapingUrl, pendingReply]);




  /**
   * Exports the current chat session to a PDF file.
   */
  const exportChatToPDF = async () => {
    if (!activeSession) return;

    try {
      // Dynamically import jsPDF to avoid SSR issues
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF();

      // Helper function to clean markdown and emojis from text
      const cleanText = (text: string): string => {
        return cleanCitations(text)
          // Remove emojis and special unicode characters
          .replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
          // Preserve headers but remove hashes (we'll style them dynamically later by checking for them first)
          // .replace(/^#{1,6}\s+(.*)$/gm, '$1') <- We will NOT strip headers here so we can detect them in the loop
          // Remove markdown bold/italic
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          // Remove inline code ticks
          .replace(/`([^`]+)`/g, '$1')
          // Clean spaces but preserve newlines
          .replace(/[ \t]+/g, ' ')
          .trim();
      };

      // Title
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('MindScape Chat Export', 105, 20, { align: 'center' });

      // Metadata box
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setDrawColor(200, 200, 200);
      doc.rect(15, 28, 180, 16);
      doc.text(`Topic: ${activeSession.title}`, 20, 34);
      doc.text(`Date: ${toDate(activeSession.createdAt).toLocaleString()}`, 20, 40);

      let yPosition = 55;
      const margin = 20;



      // Messages
      const pageHeight = doc.internal.pageSize.height;
      const pageWidth = doc.internal.pageSize.width;
      const maxWidth = pageWidth - (margin * 2);

      activeSession.messages.forEach((msg) => {
        // Check if we need a new page
        if (yPosition > pageHeight - 40) {
          doc.addPage();
          yPosition = 20;
        }

        // Role label with background
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        const roleLabel = msg.role === 'user' ? 'You' : 'MindScape AI';
        const roleColor = msg.role === 'user' ? [59, 130, 246] : [168, 85, 247]; // blue or purple

        // Draw role badge
        doc.setFillColor(roleColor[0], roleColor[1], roleColor[2]);
        doc.roundedRect(margin, yPosition - 4, 35, 7, 2, 2, 'F');
        doc.setTextColor(255, 255, 255);
        doc.text(roleLabel, margin + 2, yPosition);
        doc.setTextColor(0, 0, 0);

        yPosition += 10;

        // Message content - clean and format
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);

        // Split standard text into raw blocks based on newlines
        // We do not format all text entirely yet, so we can detect lists and headings
        const rawContent = cleanText(msg.content);
        // By keeping newlines, we can read them paragraph by paragraph
        const paragraphs = rawContent.split('\n').map(p => p.trim()).filter(p => p);

        paragraphs.forEach((paragraph) => {
          if (yPosition > pageHeight - 30) {
            doc.addPage();
            yPosition = 20;
          }

          let isHeader = false;
          let isBullet = false;
          let isNumbered = false;
          let displayParagraph = paragraph;

          // Header detection
          const headerMatch = paragraph.match(/^(#{1,6})\s+(.*)$/);
          if (headerMatch) {
            isHeader = true;
            displayParagraph = headerMatch[2]; // The text without the hashes
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
          } else {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10);

            // List detection
            if (paragraph.startsWith('- ') || paragraph.startsWith('* ') || paragraph.startsWith('• ')) {
              isBullet = true;
              displayParagraph = '• ' + paragraph.substring(2);
            } else if (/^\d+\.\s+/.test(paragraph)) {
              isNumbered = true;
              // Keep the number, just note it's a list item for indenting
            }
          }

          const indent = (isBullet || isNumbered) ? margin + 5 : margin;
          const textWidth = (isBullet || isNumbered) ? maxWidth - 5 : maxWidth;

          const lines = doc.splitTextToSize(displayParagraph, textWidth);

          lines.forEach((line: string) => {
            if (yPosition > pageHeight - 20) {
              doc.addPage();
              yPosition = 20;
            }

            doc.text(line, indent, yPosition);
            yPosition += (isHeader ? 6 : 5);
          });

          // Extra spacing after headers or regular paragraphs
          yPosition += (isHeader ? 3 : 2);
        });

        // Add separator between messages
        yPosition += 3;
        doc.setDrawColor(230, 230, 230);
        doc.line(margin, yPosition, pageWidth - margin, yPosition);
        yPosition += 8;
      });

      // Footer on last page
      const totalPages = doc.internal.pages.length - 1;
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(
          `Page ${i} of ${totalPages} • Generated by MindScape`,
          pageWidth / 2,
          pageHeight - 10,
          { align: 'center' }
        );
      }

      // Save PDF
      doc.save(`mindscape-chat-${activeSession.title.replace(/\s+/g, '-').toLowerCase()}.pdf`);

      toast({ title: 'Exported', description: 'Chat history downloaded as PDF.' });
    } catch (error) {
      console.error('PDF export error:', error);
      toast({
        variant: 'destructive',
        title: 'Export failed',
        description: 'Could not generate PDF. Please try again.'
      });
    }
  };


  /**
    * Copies a message to clipboard.
   */
  const handleCopyMessage = async (content: string, index: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      toast({
        title: 'Copied!',
        description: 'Response copied to clipboard.',
      });
      setTimeout(() => setCopiedIndex(null), 2000);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Copy failed',
        description: 'Could not copy to clipboard.',
      });
    }
  };

  /**
   * Toggles pin state for a message.
   */
  const togglePinMessage = (messageId: string) => {
    if (!activeSessionId || !activeSession) return;

    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    const message = messages[messageIndex];
    if (message.type !== 'text') {
      toast({
        variant: 'destructive',
        title: 'Cannot pin',
        description: 'Only text messages can be pinned.',
      });
      return;
    }

    const updatedMessages = activeSession.messages.map((m: ChatMessage) =>
      m.id === messageId ? { ...m, isPinned: !m.isPinned, pinnedAt: m.isPinned ? undefined : Date.now() } : m
    );
    updateSession(activeSessionId, { messages: updatedMessages });

    if (!isCurrentMapChat) return;
    if (!message.isPinned) {
      if (message.role === 'ai') {
        const userMessageIndex = messageIndex - 1;
        if (userMessageIndex >= 0 && messages[userMessageIndex].role === 'user' && messages[userMessageIndex].type === 'text') {
          onAddMindMapPin?.(messages[userMessageIndex], message);
        } else {
          onAddMindMapPin?.(message);
        }
      } else {
        onAddMindMapPin?.(message);
      }
    } else {
      onRemoveMindMapPin?.(messageId);
    }
  };

  // Retry the original turn in place, without resending newer messages.
  const handleRegenerate = (event: React.MouseEvent<HTMLButtonElement>) => {
    const replyIndex = Number(event.currentTarget.dataset.replyIndex);
    const promptIndex = findChatReplyPrompt(messages, replyIndex);
    if (!activeSessionId || !activeSession || needsLinkedMap || sourceContextBlocked || pendingReply) return;
    const reply = messages[replyIndex];
    const prompt = messages[promptIndex];
    if (!reply || !prompt) return;

    const combinedAttachments: Attachment[] = [];
    for (const file of prompt.attachments ?? []) {
      if (file.content === undefined) {
        setRegenerationNotice({ sessionId: activeSessionId, messageId: reply.id,
          text: 'The original attachment is unavailable. Reattach it and send the question again.' });
        return;
      }
      combinedAttachments.push({ type: file.type, name: file.name, content: file.content });
    }

    const replaySource = prompt.useSourceContext ?? usePdfContext;
    if (replaySource && sourceFileContent && sourceFileType) {
      combinedAttachments.push({
        type: sourceFileType,
        name: `Source ${sourceFileType === 'image' ? 'Image' : 'Document'}`,
        content: sourceFileContent
      });
    }

    const originalAgentId = prompt.agentId ?? null;
    if (!beginReply({ sessionId: activeSessionId, messageId: reply.id, regenerating: true, agentId: originalAgentId, usesSource: replaySource })) return;
    startStream({
      question: prompt.modelPrompt ?? prompt.content,
      regenerate: true,
      answerLength: prompt.modelPrompt ? undefined : prompt.answerLength ?? answerLength,
      topic: activeSession.title,
      history: buildChatHistory(messages.slice(0, promptIndex)),
      usePdfContext: replaySource,
      pdfContext: replaySource ? mindMapData?.pdfContext : undefined,
      sessionId: activeSessionId,
      ...(originalAgentId ? { agentId: originalAgentId } : standardRouting),
      attachments: combinedAttachments,
      token: session?.access_token,
      mindMapData: mindMapData ? toPlainObject(withoutMapSourceFiles(mindMapData)) : undefined,
    });
  };

  /**
   * Selects a session from the history view.
   */
  const selectSession = (sessionId: string) => {
    if (sessionId !== activeSessionId) resetChatDraft();
    setActiveSessionId(sessionId);
    setView('chat');
  }

  /**
   * Deletes a chat session from history.
   */
  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    void deleteSessionFromDb(sessionId);
  }

  /**
   * Handles resize start from the drag handle.
   * Preserves the user's scroll position by tracking the scroll ratio
   * and restoring it after each width change causes content reflow.
   */
  // Cleanup resize event listeners on unmount to prevent memory leak
  useEffect(() => {
    return () => {
      cleanupResizeRef.current?.();
      cleanupResizeRef.current = null;
    };
  }, []);

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);

    const startX = e.clientX;
    const startWidth = panelWidth;

    // Find the active scroll viewport inside the sheet panel.
    // Radix ScrollArea uses a [data-radix-scroll-area-viewport] element.
    const sheetEl = (e.target as HTMLElement).closest('.chat-panel-sheet-content');
    const viewport = sheetEl?.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      // Capture scroll ratio BEFORE the width changes
      let scrollRatio = 0;
      if (viewport && viewport.scrollHeight > viewport.clientHeight) {
        scrollRatio = viewport.scrollTop / (viewport.scrollHeight - viewport.clientHeight);
      }

      const deltaX = startX - moveEvent.clientX;
      const newWidth = startWidth + deltaX;
      const clampedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, newWidth));
      setPanelWidth(clampedWidth);

      // Restore scroll position AFTER the browser reflows at the new width
      requestAnimationFrame(() => {
        if (viewport && viewport.scrollHeight > viewport.clientHeight) {
          viewport.scrollTop = scrollRatio * (viewport.scrollHeight - viewport.clientHeight);
        }
      });
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      cleanupResizeRef.current?.();
      cleanupResizeRef.current = null;
    };

    cleanupResizeRef.current = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };



  const clearChat = () => {
    if (!activeSessionId) return;
    updateSession(activeSessionId, { messages: [] });
    setOpenRelatedKey(null);
    toast({ title: 'Chat cleared', description: 'Messages have been cleared.' });
  };

  const openPinnedMessages = () => {
    setView(hasCanvasPinsView ? 'canvas-pins' : 'pins');
    loadAllUserPins();
  };

  const toggleQuickExplanations = () => {
    if (explainTopic !== null || isExplainHistoryOpen) {
      setExplainTopic(null);
      setIsExplainHistoryOpen(false);
    } else {
      setIsExplainHistoryOpen(true);
    }
  };


  const pinChatRequestRef = useRef(0);
  const pinChatAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => pinChatAbortRef.current?.abort(), [isOpen, view, user?.id]);
  const handlePinChatSend = useCallback(async (messageToSend?: string) => {
    const content = (messageToSend || pinChatInput).trim();
    if (!content || isPinChatLoading || !activeChatPin) return;
    const request = ++pinChatRequestRef.current;
    pinChatAbortRef.current?.abort();
    const controller = new AbortController();
    pinChatAbortRef.current = controller;

    setPinChatInput('');
    const userMsg = { role: 'user' as const, content };
    const updatedMessages = [...pinChatMessages, userMsg];
    setPinChatMessages(updatedMessages);
    setIsPinChatLoading(true);

    // Build history from all messages so far (pinned Q&A is already in pinChatMessages)
    const history: { role: 'user' | 'assistant'; content: string }[] = pinChatMessages.map(m => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.content,
    }));

    try {
      const originalSession = sessions.find(item => item.id === activeChatPin.sessionId);
      const anchorId = activeChatPin.question?.messageId ?? activeChatPin.soloMessage?.messageId;
      const anchorIndex = originalSession?.messages.findIndex(message => message.id === anchorId) ?? -1;
      const originalContext = anchorIndex < 0 ? undefined : originalSession?.messages.slice(0, anchorIndex + 1);
      const pinAgentId = getLastChatAgent(originalContext);
      const body = await requestChatStream({
        question: content,
        topic: activeChatPin.question?.content?.substring(0, 100) || 'Pinned Message',
        history,
        ...(pinAgentId ? { agentId: pinAgentId } : standardRouting),
        token: session?.access_token,
      }, controller.signal);
      let answer = '';
      await readChatStream(body, { onText: delta => { answer += delta; } }, controller.signal);
      if (pinChatRequestRef.current !== request || controller.signal.aborted) return;
      setPinChatMessages(prev => [...prev, { role: 'ai', content: answer.trim() || 'No response received.' }]);
    } catch {
      if (pinChatRequestRef.current === request && !controller.signal.aborted) {
        setPinChatMessages(prev => [...prev, { role: 'ai', content: 'Could not complete this follow-up. Please try again.' }]);
      }
    } finally {
      if (pinChatRequestRef.current === request) setIsPinChatLoading(false);
    }
  }, [pinChatInput, isPinChatLoading, activeChatPin, pinChatMessages, sessions, session, standardRouting, setPinChatInput, setPinChatMessages, setIsPinChatLoading]);

  useEffect(() => {
    if (view !== 'pin-chat') return;
    if (!pinChatInitializedRef.current) {
      pinChatInitializedRef.current = true;
      setTimeout(() => pinChatTopRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
    } else {
      pinChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [pinChatMessages, isPinChatLoading, view]);

  const renderPinChatView = () => {
    if (!activeChatPin) return null;
    return (
      <PinChatView
        activeChatPin={activeChatPin}
        pinChatMessages={pinChatMessages}
        isPinChatLoading={isPinChatLoading}
        pinChatInput={pinChatInput}
        setPinChatInput={setPinChatInput}
        onSendPinChat={handlePinChatSend}
        pinChatTopRef={pinChatTopRef}
        pinChatEndRef={pinChatEndRef}
        onTopicClick={onTopicClick}
        onEntityAction={handleEntityAction}
        onQuizSubmit={handleInlineQuizSubmit}
      />
    );
  };

  const handleOpenPinChat = useCallback((pin: PinnedMessage) => {
    const aiContent = pin.response?.content || pin.soloMessage?.content || '';
    const userContent = pin.question?.content || '';
    pinChatRequestRef.current += 1;
    pinChatAbortRef.current?.abort();
    setIsPinChatLoading(false);
    setActiveChatPin(pin);
    setPinChatInput('');
    const initial: { role: 'user' | 'ai'; content: string }[] = [];
    if (userContent) initial.push({ role: 'user', content: userContent });
    if (aiContent) initial.push({ role: 'ai', content: aiContent });
    setPinChatMessages(initial);
    pinChatInitializedRef.current = false;
    setView('pin-chat');
  }, [setActiveChatPin, setPinChatInput, setPinChatMessages, setView, setIsPinChatLoading]);

  const handleOpenCreateMindmap = useCallback((userContent: string, aiContent: string) => {
    setCreateMindmapUserMessage(userContent);
    setCreateMindmapContent(aiContent);
    setCreateMindmapOpen(true);
  }, [setCreateMindmapUserMessage, setCreateMindmapContent, setCreateMindmapOpen]);

  const clearChatPinFlags = (chatSources: { sessionId: string; messageId: string }[]) => {
    for (const { sessionId, messageId } of chatSources) {
      const source = latestSessionsRef.current.find(item => item.id === sessionId);
      if (source) updateSession(source.id, {
        messages: source.messages.map(message => message.id === messageId
          ? { ...message, isPinned: false, pinnedAt: undefined }
          : message),
      });
    }
  };

  const unpinFromCanvas = async (pinId: string) => {
    const pin = canvasPinnedMessages.find(item => item.id === pinId);
    if (!pin || !await onCanvasUnpin?.(pinId)) return;
    const messageId = pinnedMessageId(pin);
    const mapId = canvasChatId;
    if (messageId && mapId) {
      clearChatPinFlags(latestSessionsRef.current
        .filter(item => item.mapId === mapId && item.messages.some(message => message.id === messageId && message.isPinned))
        .map(item => ({ sessionId: item.id, messageId })));
    }
    setMapPinsSnapshot(prev => prev
      ? { ...prev, pins: prev.pins.filter(item => item.pin.id !== pinId) }
      : prev);
  };

  const renderCanvasPinsView = () => (
    <ChatPinsView
      mode="canvas"
      pins={canvasPinnedMessages}
      unpinConfirmId={unpinConfirmId}
      setUnpinConfirmId={setUnpinConfirmId}
      onUnpin={unpinFromCanvas}
      onOpenPinChat={handleOpenPinChat}
      onCreateMindmap={handleOpenCreateMindmap}
    />
  );

  const handleUnpinFromAll = async (pinId: string) => {
    const listed = allPins.find(item => item.pin.id === pinId);
    if (!listed) return;
    const { mapId, chatSources } = listed;
    if (mapId) {
      if (!user) return;
      try {
        const { data: map, error } = await supabase.from('mindmaps')
          .select('pinned_messages').eq('id', mapId).eq('user_id', user.id).maybeSingle();
        if (error) throw error;
        const pins = Array.isArray(map?.pinned_messages) ? map.pinned_messages as PinnedMessage[] : [];
        if (pins.some(pin => pin.id === pinId)) {
          const { error: saveError } = await supabase.from('mindmaps')
            .update({ pinned_messages: pins.filter(pin => pin.id !== pinId) })
            .eq('id', mapId).eq('user_id', user.id);
          if (saveError) throw saveError;
        }
        setMapPinsSnapshot(prev => prev?.userId === user.id
          ? { ...prev, pins: prev.pins.filter(item => item.pin.id !== pinId) }
          : prev);
        onAllPinsUnpin?.(pinId, mapId);
      } catch (error) {
        console.error('Failed to unpin from map:', error);
        toast({ variant: 'destructive', title: 'Unpin failed', description: 'Could not remove the pin.' });
        return;
      }
    }

    clearChatPinFlags(chatSources);
  };

  const renderPinsView = () => (
    <ChatPinsView
      mode="all"
      pins={allPins.map(item => item.pin)}
      isLoading={(isLoadingPins || isSessionLoading) && allPins.length === 0}
      unpinConfirmId={unpinConfirmId}
      setUnpinConfirmId={setUnpinConfirmId}
      onUnpin={handleUnpinFromAll}
      onOpenPinChat={handleOpenPinChat}
      onCreateMindmap={handleOpenCreateMindmap}
    />
  );

  const renderHistoryView = () => (
    <ChatHistoryView
      sessions={sessions}
      onSelectSession={selectSession}
      onDeleteSession={handleDeleteSession}
    />
  );


  const bentoEffectiveTopic = (activeSession?.title && activeSession.title !== 'General Conversation')
    ? activeSession.title
    : (isCurrentMapChat ? topic : 'General Conversation');
  const isBentoGeneral = bentoEffectiveTopic === 'General Conversation';

  return (
    <>
      <Sheet open={isOpen} onOpenChange={(open) => {
        if (!open) onClose();
      }}>
        <SheetContent
          ref={sheetRef}
          className={cn("flex flex-col p-0 [&>button]:hidden transition-none chat-panel-sheet-content", styles.sheet)}
          style={{ width: `min(${panelWidth}px, 100vw)`, maxWidth: 'none', minWidth: 0, background: 'hsl(var(--popover))', backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
          onOpenAutoFocus={(event) => {
            if (window.matchMedia?.('(width < 640px)').matches) {
              event.preventDefault();
              sheetRef.current?.focus({ preventScroll: true });
            } else {
              const input = sheetRef.current?.querySelector<HTMLTextAreaElement>('#chat-input');
              if (input && !input.disabled) {
                event.preventDefault();
                input.focus({ preventScroll: true });
              }
            }
          }}
          aria-describedby={undefined}
          onPointerDownOutside={(e) => {
            // Radix fires a CustomEvent; originalEvent contains the actual pointer event
            const originalEvent = (e as any).detail?.originalEvent;
            const clickTarget = (originalEvent?.target || e.target) as HTMLElement;
            if (clickTarget && (clickTarget.closest('#quick-explain-drawer') || clickTarget.closest('.text-selection-menu'))) {
              e.preventDefault();
            }
          }}
          onInteractOutside={(e) => {
            const originalEvent = (e as any).detail?.originalEvent;
            const clickTarget = (originalEvent?.target || e.target) as HTMLElement;
            if (clickTarget && (clickTarget.closest('#quick-explain-drawer') || clickTarget.closest('.text-selection-menu'))) {
              e.preventDefault();
            }
          }}
        >
          {/* Resize Handle - Modern Subtle Design */}
          <div
            className={cn(
              "absolute left-0 top-0 bottom-0 w-4 cursor-ew-resize z-[250] group hidden sm:flex items-center justify-center",
              "transition-all duration-200",
              isResizing && "bg-primary/10"
            )}
            onMouseDown={handleResizeStart}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize chat panel"
          >
            {/* Subtle grip dots */}
            <div className={cn(
              "flex flex-col gap-1 transition-opacity duration-200",
              isResizing ? "opacity-100" : "opacity-0 group-hover:opacity-60"
            )}>
              <div className="w-0.5 h-0.5 rounded-full bg-primary/40" />
              <div className="w-0.5 h-0.5 rounded-full bg-primary/40" />
              <div className="w-0.5 h-0.5 rounded-full bg-primary/40" />
              <div className="w-0.5 h-0.5 rounded-full bg-primary/40" />
              <div className="w-0.5 h-0.5 rounded-full bg-primary/40" />
            </div>
          </div>
          <div className={cn("flex shrink-0 items-center gap-2 px-3 py-2 border-b border-white/[0.08]", styles.header)}>
            <div className="flex items-center gap-1 min-w-0 flex-1">
              {(view === 'history' || view === 'pin-chat') && (
                <Button variant="ghost" size="icon" onClick={() => {
                  if (view === 'pin-chat') setView('pins');
                  else setView('chat');
                }} aria-label="Back to chat" className="flex-shrink-0">
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              )}
              {(view === 'canvas-pins' || view === 'pins') && (
                <Button variant="ghost" size="icon" onClick={() => setView('chat')} aria-label="Back to chat" className="flex-shrink-0">
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              )}
              <div className="min-w-0 flex-1 flex items-center gap-2">
                {/* Pin view tab switcher */}
                {(view === 'canvas-pins' || view === 'pins') ? (
                  <>
                    <SheetTitle className="sr-only">Pinned Messages</SheetTitle>
                    <SheetDescription className="sr-only">Pinned messages panel</SheetDescription>
                    <div className="flex items-center bg-white/5 rounded-xl p-0.5 border border-white/8 gap-0.5">
                      {hasCanvasPinsView && <button
                        onClick={() => setView('canvas-pins')}
                        className={cn(
                          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all',
                          view === 'canvas-pins'
                            ? 'bg-amber-500/20 text-amber-300 shadow-sm'
                            : 'text-zinc-500 hover:text-zinc-300'
                        )}
                      >
                        <Pin className="h-3 w-3" />
                        This Map
                        {canvasPinnedMessages.length > 0 && (
                          <span className={cn(
                            'text-[9px] font-black px-1.5 py-0.5 rounded-full',
                            view === 'canvas-pins' ? 'bg-amber-500/30 text-amber-300' : 'bg-white/10 text-zinc-500'
                          )}>
                            {canvasPinnedMessages.length}
                          </span>
                        )}
                      </button>}
                      <button
                        onClick={() => { setView('pins'); loadAllUserPins(); }}
                        className={cn(
                          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all',
                          view === 'pins'
                            ? 'bg-amber-500/20 text-amber-300 shadow-sm'
                            : 'text-zinc-500 hover:text-zinc-300'
                        )}
                      >
                        <Pin className="h-3 w-3" />
                        All Pins
                        {allPins.length > 0 && (
                          <span className={cn(
                            'text-[9px] font-black px-1.5 py-0.5 rounded-full',
                            view === 'pins' ? 'bg-amber-500/30 text-amber-300' : 'bg-white/10 text-zinc-500'
                          )}>
                            {allPins.length}
                          </span>
                        )}
                      </button>
                    </div>
                  </>
                ) : (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="flex flex-col min-w-0">
                          <SheetTitle className="text-sm sm:text-base font-bold truncate cursor-help flex items-center gap-2">
                            <span className="min-w-0 truncate">{view === 'history' ? 'Chat History' : view === 'pin-chat' ? (activeChatPin?.question?.content?.substring(0, 40) || 'Pinned Chat') : activeSession?.title ?? 'AI Chat'}</span>
                            {isSyncing && (
                              <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="flex items-center gap-1 text-[10px] font-medium text-primary animate-pulse"
                              >
                                <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                                <span>Syncing</span>
                              </motion.div>
                            )}
                          </SheetTitle>
                          <SheetDescription className={view === 'chat' ? 'truncate text-xs text-muted-foreground' : 'sr-only'}>
                            {view === 'chat' ? chatContextLabel : 'MindScape assistant'}
                          </SheetDescription>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" align="start" className="max-w-[300px]">
                        <p className="text-xs break-words">
                          {view === 'history' ? 'Chat History' : activeSession?.title ?? 'AI Chat'}
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}

                {/* Source File Icon & Toggle in Header */}
                {view === 'chat' && sourceFileContent && (
                  <div className="hidden sm:flex items-center gap-1.5 ml-1">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Use source context"
                          aria-pressed={usePdfContext}
                          onClick={() => onUsePdfContextChange?.(!usePdfContext)}
                          className={cn(
                            "h-8 w-8 rounded-lg transition-all",
                            usePdfContext
                              ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                              : "text-zinc-500 hover:text-zinc-400 bg-white/5 border border-white/10"
                          )}
                        >
                          <CanvasActionIcon.SourceContext className={cn("h-4 w-4", usePdfContext && "animate-pulse")} />
                        </Button>
                      </TooltipTrigger>                     <TooltipContent>
                        <p>{usePdfContext ? 'File Aware: ON' : 'File Aware: OFF'}</p>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                )}
              </div>
            </div>
            <div className='flex items-center gap-1 flex-shrink-0'>
              {view === 'chat' && (
                <>
                  <ChatPersonaPicker
                    panelRef={sheetRef}
                    agents={chatAgents}
                    selectedId={selectedAgentId}
                    onSelect={selectAgent}
                    catalogStatus={agentCatalogStatus}
                    disabled={!choiceKey || needsLinkedMap}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" className="size-11 sm:hidden" aria-label="More chat actions">
                        <Ellipsis className="size-5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={7} className="z-[210] w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
                      <DropdownMenuItem className="min-h-11" onSelect={() => setView('history')}>
                        <History /> Chat History
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={openPinnedMessages}>
                        <Pin /> Pinned Messages
                        {canvasPinnedMessages.length > 0 && <span className="ml-auto text-amber-300">{canvasPinnedMessages.length}</span>}
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={toggleQuickExplanations}>
                        <CanvasActionIcon.QuickExplain /> Quick Explanations
                        {historyExplanations.length > 0 && <span className="ml-auto text-primary">{historyExplanations.length}</span>}
                      </DropdownMenuItem>
                      {sourceFileContent && (
                        <DropdownMenuItem className="min-h-11" onSelect={() => onUsePdfContextChange?.(!usePdfContext)}>
                          <CanvasActionIcon.SourceContext /> {usePdfContext ? 'Turn source context off' : 'Turn source context on'}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="min-h-11" onSelect={exportChatToPDF} disabled={!activeSession || messages.length === 0}>
                        <Download /> Export to PDF
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11 text-red-400" onSelect={clearChat} disabled={!activeSession || messages.length === 0}>
                        <Eraser /> Clear Chat
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <div className="hidden sm:flex items-center gap-1">
                    {/* PDF Export Button */}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={exportChatToPDF}
                            disabled={!activeSession || messages.length === 0}
                          >
                            <Download className="h-5 w-5" />
                            <span className="sr-only">Export to PDF</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                          <p>Export to PDF</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    {/* Clear Chat Button */}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={clearChat}
                            disabled={!activeSession || messages.length === 0}
                          >
                            <Eraser className="h-5 w-5" />
                            <span className="sr-only">Clear Chat</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                          <p>Clear Chat</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={openPinnedMessages}
                            className={cn('relative')}
                          >
                            <Pin className="h-5 w-5" />
                            {canvasPinnedMessages.length > 0 && (
                              <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                                {canvasPinnedMessages.length}
                              </span>
                            )}
                            <span className="sr-only">Pinned Messages</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom"><p>Pinned Messages</p></TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={toggleQuickExplanations}
                            className={cn('relative', (explainTopic !== null || isExplainHistoryOpen) && 'text-violet-200 bg-violet-500/15 ring-1 ring-violet-400/30')}
                          >
                            <CanvasActionIcon.QuickExplain className="h-5 w-5" />
                            {historyExplanations.length > 0 && (
                              <span className="absolute top-0 right-0 flex h-3.5 min-w-3.5 px-0.5 items-center justify-center rounded-full bg-violet-500 text-[9px] font-bold text-white ring-2 ring-popover">
                                {historyExplanations.length}
                              </span>
                            )}
                            <span className="sr-only">Quick Explanations</span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom"><p>Quick Explanations</p></TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <Button type="button" variant="ghost" size="icon" onClick={() => setView('history')}>
                      <History className="h-5 w-5" />
                      <span className="sr-only">Chat History</span>
                    </Button>

                  </div>
                  <Button type="button" variant="ghost" size="icon" className="max-sm:size-11" onClick={() => void startNewChat()} disabled={!user || isSessionLoading || hasLoadError || Boolean(canvasChatId && !canvasMap)}>
                    <CanvasActionIcon.NewChat className="h-5 w-5" />
                    <span className="sr-only">New Chat</span>
                  </Button>
                </>
              )}
              <SheetClose asChild>
                <Button type="button" variant="ghost" size="icon" className="max-sm:size-11">
                  <X className="h-5 w-5" />
                  <span className="sr-only">Close</span>
                </Button>
              </SheetClose>
            </div>
          </div>

          {hasSaveError && (
            <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-b border-destructive/30 px-4 py-2 text-sm">
              <span>Some chat changes couldn’t be saved.</span>
              <Button type="button" variant="outline" size="sm" onClick={retryFailedSaves}>Retry save</Button>
            </div>
          )}
          {hasLoadError && (
            <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-b border-destructive/30 px-4 py-2 text-sm">
              <span>Couldn’t load chat history.</span>
              <Button type="button" variant="outline" size="sm" onClick={retryLoad}>Retry loading</Button>
            </div>
          )}
          {view === 'chat' ? (
            <>
              <ScrollArea className="min-h-0 min-w-0 flex-grow px-2.5 sm:px-4">
                <div className="flex flex-col gap-3 py-3 sm:gap-4 sm:py-4">
                  {messages.length === 0 && (
                    <div className="text-center p-3 relative min-h-full flex flex-col items-center justify-start pt-5 sm:p-6 sm:pt-16">
                      {/* Enhanced Animated Gradient Background Layer */}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                        <div className="w-64 h-64 rounded-full bg-gradient-to-r from-purple-500/10 via-blue-500/10 to-indigo-500/10 blur-[80px] animate-pulse-glow" />
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-primary/5 rounded-full blur-[100px]" />
                      </div>

                      {/* Central Hero Section */}
                      <div className="relative z-10 mb-4 w-full sm:mb-6">
                        <motion.div
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.5 }}
                        >
                          <div className="relative inline-block mb-2 sm:mb-6">
                            <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full" />
                            <Avatar className="size-12 sm:size-20 border-2 border-primary/50 mx-auto shadow-2xl relative z-10 group-hover:scale-110 transition-transform duration-500">
                              <AvatarFallback className="bg-zinc-950 text-primary">
                                <Bot className="size-6 sm:size-10 animate-float" />
                              </AvatarFallback>
                            </Avatar>
                          </div>

                          <h2 className="text-xl md:text-2xl font-black text-white tracking-tight mb-2 line-clamp-2 px-6">
                            {(() => {
                              const effectiveTopic = (activeSession?.title && activeSession.title !== 'General Conversation')
                                ? activeSession.title
                                : (isCurrentMapChat ? topic : 'General Conversation');
                              return effectiveTopic === 'General Conversation' ? "How can I help you?" : `Explore ${effectiveTopic}`;
                            })()}
                          </h2>
                          <p className="hidden sm:block text-zinc-500 text-xs font-medium uppercase tracking-[0.2em] animate-pulse">
                            AI Knowledge Assistant Active
                          </p>
                        </motion.div>
                      </div>

                      {/* Bento Grid Suggestions */}
                      <div className="grid grid-cols-2 gap-2 sm:gap-3 w-full max-w-lg relative z-10">
                        {[
                          {
                            title: CanvasActionLabel.DeepDive,
                            subtitle: "Explore this topic in depth",
                            icon: CanvasActionIcon.DeepDive,
                            prompt: buildDeepDivePrompt(isBentoGeneral ? 'a random interesting topic' : bentoEffectiveTopic),
                            color: "bg-purple-500/10 hover:bg-purple-500/20",
                            border: "border-purple-500/20",
                            iconColor: "text-purple-400"
                          },
                          {
                            title: CanvasActionLabel.Quiz,
                            subtitle: "Adaptive Learning Engine",
                            icon: CanvasActionIcon.Quiz,
                            prompt: "quiz",
                            color: "bg-emerald-500/10 hover:bg-emerald-500/20",
                            border: "border-emerald-500/20",
                            iconColor: "text-emerald-400"
                          },
                          {
                            title: "Key Concepts",
                            subtitle: "Master the core pillars",
                            icon: GraduationCap,
                            prompt: `What are the most important concepts to master in ${isBentoGeneral ? 'Learning' : bentoEffectiveTopic}?`,
                            color: "bg-blue-500/10 hover:bg-blue-500/20",
                            border: "border-blue-500/20",
                            iconColor: "text-blue-400"
                          },
                          {
                            title: "Interesting Facts",
                            subtitle: "Discover surprising takeaways",
                            icon: CanvasActionIcon.InterestingFacts,
                            prompt: `Surprise me with some incredible facts about ${isBentoGeneral ? 'the universe' : bentoEffectiveTopic}`,
                            color: "bg-orange-500/10 hover:bg-orange-500/20",
                            border: "border-orange-500/20",
                            iconColor: "text-orange-400"
                          }
                        ].map((item, index) => (
                          <div key={index} className="relative group">
                            <motion.div
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.2 + index * 0.05 }}
                              onClick={() => {
                                if (item.title === CanvasActionLabel.Quiz) {
                                  setQuizShowingDifficultySelector(true);
                                } else {
                                  handleSend(item.prompt);
                                }
                              }}
                              className={cn(
                                "w-full flex items-center gap-1.5 min-h-11 p-2 sm:gap-3 sm:p-3.5 rounded-2xl border transition-all duration-300 text-left hover:scale-[1.02] hover:shadow-lg active:scale-95 cursor-pointer",
                                item.color,
                                item.border
                              )}
                            >
                              <div className={cn(
                                "size-7 sm:size-10 shrink-0 rounded-xl flex items-center justify-center bg-zinc-950 border border-white/5 shadow-inner transition-transform group-hover:rotate-12",
                                item.iconColor
                              )}>
                                <item.icon className="size-4 sm:size-5" />
                              </div>
                              <div className="flex-grow">
                                <h4 className="text-xs font-bold text-white uppercase tracking-wider">{item.title}</h4>
                                <p className="hidden sm:line-clamp-1 text-[10px] text-zinc-500 group-hover:text-zinc-300 transition-colors">
                                  {item.subtitle}
                                </p>
                              </div>
                            </motion.div>

                            {item.title === CanvasActionLabel.Quiz && (quizShowingDifficultySelector || initialMode === 'quiz') && (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.9, y: 10 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                className="absolute inset-0 z-20 bg-zinc-950/90 backdrop-blur-md rounded-2xl border border-emerald-500/30 p-2 flex flex-col justify-center gap-1.5"
                              >
                                <p className="text-[9px] font-bold text-center text-emerald-400 uppercase tracking-widest mb-1">Choose Difficulty</p>
                                <div className="flex items-center justify-center gap-1">
                                  {['easy', 'medium', 'hard'].map((d) => (
                                    <Button
                                      key={d}
                                      variant="ghost"
                                      size="sm"
                                      disabled={sourceContextBlocked || isQuizLoading}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleStartQuiz(d as any);
                                      }}
                                      className="h-8 text-[10px] font-bold uppercase rounded-lg hover:bg-emerald-500/20 hover:text-emerald-400 border border-white/5 font-sans"
                                    >
                                      {d}
                                    </Button>
                                  ))}
                                </div>
                                <button
                                  onClick={(e) => { e.stopPropagation(); setQuizShowingDifficultySelector(false); }}
                                  className="text-[9px] text-zinc-500 hover:text-white uppercase font-bold mt-1 font-sans"
                                >
                                  Cancel
                                </button>
                              </motion.div>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Quick Resume Link - Subtly placed at bottom */}
                      {sessions.filter(s => s.id !== activeSessionId && s.messages.length > 0).length > 0 && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.6 }}
                          className="mt-8 flex items-center gap-2 text-zinc-600 hover:text-zinc-400 cursor-pointer transition-colors"
                          onClick={() => setView('history')}
                        >
                          <History className="w-3.5 h-3.5" />
                          <span className="text-[10px] font-bold uppercase tracking-widest leading-none">View Recent Sessions</span>
                        </motion.div>
                      )}
                    </div>
                  )}

                  {/* Messages and Suggestions List */}
                  <div className="flex flex-col gap-6">
                    <AnimatePresence initial={false} mode="popLayout">
                      {messages.map((message, index) => {
                        // Skip quiz-selector messages that have been hidden after selection
                        if (message.type === 'quiz-selector' && hiddenSelectorMessages.has(index)) {
                          return null;
                        }
                        // Skip quick-explain messages
                        if (message.type === 'quick-explain') {
                          return null;
                        }
                        const isTextMessage = message.type === 'text';
                        const promptIndex = findChatReplyPrompt(messages, index);
                        const replyAgentId = messages[promptIndex]?.agentId;
                        const replyIcon = message.personaIcon || (replyAgentId ? personaIcons.get(replyAgentId) : undefined);
                        const isPendingReply = Boolean(activeStreamingId && activeStreamingId === message.id);
                        const relatedKey = `${activeSessionId}:${message.id}`;
                        const relatedQuestions = message.relatedQuestions ?? [];
                        const hasRelatedAction = !isPendingReply && isTextMessage && message.role === 'ai' && relatedQuestions.length > 0;
                        const showRelatedQuestions = openRelatedKey === relatedKey;
                        const isRegeneratingReply = isPendingReply && pendingReply?.regenerating;
                        const isWaitingForReply = isStreaming && isPendingReply && !streamText.trim() && !reasoning && !toolCalls.length;
                        const replyNotice = regenerationNotice?.sessionId === activeSessionId &&
                          regenerationNotice?.messageId === message.id ? regenerationNotice : undefined;
                        return (
                          <motion.div
                            key={`${activeSessionId}-${message.id}`}
                            id={`message-${activeSessionId}-${index}`}
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.3, ease: "easeOut" }}
                            className="flex flex-col gap-3"
                          >
                            <div
                              className={cn(
                                'flex items-start',
                                message.role === 'user' ? 'justify-end' : 'justify-start gap-2.5 sm:gap-3'
                              )}
                            >
                              {message.role === 'ai' && (!isWaitingForReply || isRegeneratingReply) && (
                                <div
                                  aria-hidden="true"
                                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-violet-400/25 bg-violet-500/15 text-violet-300"
                                >
                                  {replyIcon ? <AgentIcon icon={replyIcon} className="size-3.5" /> : <Sparkles className="size-3.5" />}
                                </div>
                              )}
                              <div
                                className={cn(
                                  'min-w-0 transition-colors duration-200 break-words overflow-wrap-anywhere group',
                                  message.role === 'user'
                                    ? 'max-w-[82%] rounded-2xl rounded-tr-sm border border-violet-400/20 bg-violet-500/[0.12] px-3.5 py-2 text-zinc-100 shadow-sm'
                                    : 'flex-1'
                                )}
                              >
                                {isRegeneratingReply && (
                                  <div className="mb-2 flex flex-wrap items-center gap-2">
                                    {isWaitingForReply ? (
                                      <ThinkingStatus label="Regenerating reply" agentIcon={replyIcon}
                                        context={pendingReply?.usesSource ? 'source' : 'chat'} />
                                    ) : null}
                                    <span aria-hidden={isWaitingForReply || undefined} role={isWaitingForReply ? undefined : "status"} className="text-xs text-primary">Regenerating reply…</span>
                                    <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs" onClick={() => handleStopReply()}>
                                      <Square aria-hidden="true" className="size-3" />
                                      Stop
                                    </Button>
                                  </div>
                                )}
                                {message.isPinned && (
                                  <div className={cn('flex items-center gap-1.5', message.role === 'user' ? 'mb-1' : 'mb-1.5')}>
                                    <Pin className="h-3 w-3 text-amber-400 fill-amber-400" />
                                    <span className="text-[10px] font-semibold text-amber-400/90 uppercase tracking-widest">Pinned</span>
                                  </div>
                                )}
                                <div
                                  className={cn(
                                    message.role === 'ai' && (message.type === 'quiz' || message.type === 'quiz-result' || message.type === 'quiz-selector')
                                      ? 'rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-3.5 sm:p-4'
                                      : ''
                                  )}
                                >
                                  {message.role === 'user' && message.attachments && message.attachments.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mb-2">
                                      {message.attachments.map((file, fIdx) => (
                                        <div key={fIdx} className="flex flex-col gap-2 max-w-[200px]">
                                          {file.type === 'image' && file.content ? (
                                            <div className="relative rounded-lg overflow-hidden border border-white/10 shadow-sm group/img">
                                              <Image src={file.content} alt={file.name} width={200} height={150} unoptimized className="w-full h-auto object-cover max-h-[150px]" />
                                            </div>
                                          ) : (
                                            <div className="flex items-center gap-2 px-2 py-1.5 bg-white/10 rounded-lg border border-white/10">
                                              {file.type === 'image' ? <ImageIcon className="h-3 w-3" /> : file.type === 'pdf' ? <FileDigit className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                                              <span className="text-[10px] font-medium truncate">{file.name}</span>
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {message.type === 'quiz' && message.quiz ? (
                                    <QuizCard
                                      quiz={message.quiz}
                                      onSubmit={(answers) => handleQuizSubmit(index, answers)}
                                      isSubmitting={isQuizLoading}
                                    />
                                  ) : message.type === 'quiz-result' && message.quizResult ? (
                                    <QuizResultCard
                                      result={message.quizResult}
                                      quiz={message.quiz}
                                      onRegenerate={() => handleRegenerateQuiz(message.quiz!, message.quizResult!)}
                                      isRegenerating={isQuizLoading}
                                      deepenedTags={deepenedTags}
                                      isDeepeningMap={isDeepeningMap}
                                      onDeepenMap={isCurrentMapChat && onQuizDeepen ? async (weakSections) => {
                                        setIsDeepeningMap(true);
                                        try {
                                          // Filter out already deepened sections before deepening
                                          const sectionsToDeepen = weakSections.filter(s => !deepenedTags.includes(s.tag));
                                          if (sectionsToDeepen.length === 0) {
                                            return; // All sections already deepened
                                          }
                                          await onQuizDeepen(sectionsToDeepen, topic);
                                          // Track which tags were deepened
                                          setDeepenedTags(prev => [...new Set([...prev, ...sectionsToDeepen.map(s => s.tag)])]);
                                        } finally {
                                          setIsDeepeningMap(false);
                                        }
                                      } : undefined}
                                    />
                                  ) : message.type === 'quiz-selector' ? (
                                    <div className="flex flex-col gap-4">
                                      <p className="text-sm font-medium leading-relaxed">
                                        I&apos;m ready to prepare a quiz for you on **{activeSession?.title || topic}**. Which level of challenge would you like?
                                      </p>
                                      <div className="flex flex-wrap gap-2 pt-2">
                                        {[
                                          { id: 'easy', label: 'Easy', color: 'bg-green-500/10 text-green-400 border-green-500/20' },
                                          { id: 'medium', label: 'Medium', color: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
                                          { id: 'hard', label: 'Hard', color: 'bg-red-500/10 text-red-400 border-red-500/20' }
                                        ].map((d) => (
                                          <Button
                                            key={d.id}
                                            variant="ghost"
                                            size="sm"
                                            disabled={sourceContextBlocked || isQuizLoading}
                                            onClick={() => handleStartQuiz(d.id as any, index)}
                                            className={cn(
                                              "h-10 px-6 text-[10px] font-black uppercase tracking-[0.2em] rounded-2xl border hover:scale-105 active:scale-95 transition-all backdrop-blur-md font-sans",
                                              d.color
                                            )}
                                          >
                                            {d.label}
                                          </Button>
                                        ))}
                                      </div>
                                    </div>
                                  ) : message.role === 'user' ? (
                                    <p className="text-sm text-zinc-100 leading-relaxed whitespace-pre-wrap">{message.content}</p>
                                  ) : (
                                    <div
                                      className="text-sm prose prose-sm max-w-none leading-relaxed prose-invert break-words"
                                      style={{ overflowWrap: 'break-word', wordBreak: 'break-word' }}
                                    >
                                      {(() => {
                                        const displayContent = isPendingReply && streamText ? streamText : message.content;
                                        const isCurrentlyStreaming = isPendingReply;
                                        if (isWaitingForReply && !isRegeneratingReply) {
                                          return (
                                            <ThinkingStatus label={pendingReply?.usesSource ? 'Reading source and preparing a reply' : 'Preparing a reply'}
                                              agentIcon={replyIcon} context={pendingReply?.usesSource ? 'source' : 'chat'} />
                                          );
                                        }
                                        return (
                                          <div className="markdown-container space-y-2 min-w-0 w-full">
                                            {/* Tool Calls Block */}
                                            {isCurrentlyStreaming && toolCalls.length > 0 && (
                                              <div className="flex flex-col gap-2 mb-4">
                                                {toolCalls.map((tool, tIdx) => (
                                                  <motion.div
                                                    key={tIdx}
                                                    initial={{ opacity: 0, x: -10 }}
                                                    animate={{ opacity: 1, x: 0 }}
                                                    className="flex items-center gap-2 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-[11px]"
                                                  >
                                                    {tool.status === 'calling' ? (
                                                      <Loader2 className="w-3 h-3 animate-spin text-yellow-400" />
                                                    ) : (
                                                      <Check className="w-3 h-3 text-emerald-400" />
                                                    )}
                                                    <span className="font-mono text-zinc-400">
                                                      Using <span className="text-zinc-200 font-bold">{tool.name}</span>
                                                      {tool.status === 'completed' && <span className="text-zinc-500"> (done)</span>}
                                                    </span>
                                                  </motion.div>
                                                ))}
                                              </div>
                                            )}

                                            <MarkdownRenderer
                                              content={displayContent}
                                              compactOnMobile
                                              onEntityClick={onTopicClick}
                                              onEntityAction={handleEntityAction}
                                              onQuizSubmit={handleInlineQuizSubmit}
                                            />
                                            {isCurrentlyStreaming && displayContent && (
                                              <span className="inline-block w-0.5 h-4 bg-zinc-400 ml-0.5 motion-safe:animate-pulse align-middle" />
                                            )}
                                            <ThoughtTrace
                                              key={isCurrentlyStreaming ? 'live' : 'saved'}
                                              reasoning={isCurrentlyStreaming ? reasoning : message.reasoning}
                                              thoughtChain={isCurrentlyStreaming ? undefined : message.thoughtChain}
                                            />
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>
                                {isTextMessage && message.role === 'ai' && (() => {
                                  if (isPendingReply) return null;
                                  const actionContent = message.content;
                                  return (
                                    <div>
                                      {replyNotice && <p role="status" className={cn("mt-2 text-xs text-muted-foreground",
                                        replyNotice.temporary && styles.regenerationConfirmation)}>{replyNotice.text}</p>}
                                      <div className="flex flex-wrap items-center gap-0.5 pt-1.5">
                                        <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                          <Button variant="ghost" size="icon" aria-label="Copy message" className="h-7 w-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10" onClick={() => handleCopyMessage(actionContent, index)}>
                                            {copiedIndex === index ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                                          </Button>
                                        </TooltipTrigger><TooltipContent side="top">Copy</TooltipContent></Tooltip></TooltipProvider>
                                        {promptIndex >= 0 && !needsLinkedMap && (
                                          <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                            <Button type="button" variant="ghost" size="icon" aria-label="Regenerate response"
                                              disabled={Boolean(pendingReply) || sourceContextBlocked}
                                              className="h-7 w-7 rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                                              data-reply-index={index} onClick={handleRegenerate}>
                                              <RefreshCw aria-hidden="true" className="size-3.5" />
                                            </Button>
                                          </TooltipTrigger><TooltipContent side="top">Regenerate</TooltipContent></Tooltip></TooltipProvider>
                                        )}
                                        <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={CanvasActionLabel.CreateMap + " from message"}
                                            className="h-7 w-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10"
                                            onClick={() => {
                                              const userMsg = index > 0 && messages[index - 1]?.role === 'user'
                                                ? messages[index - 1].content
                                                : undefined;
                                              setCreateMindmapUserMessage(userMsg || '');
                                              setCreateMindmapContent(actionContent);
                                              setCreateMindmapOpen(true);
                                            }}
                                          >
                                            <CanvasActionIcon.CreateMap className="h-3.5 w-3.5" />
                                          </Button>
                                        </TooltipTrigger><TooltipContent side="top">{CanvasActionLabel.CreateMap}</TooltipContent></Tooltip></TooltipProvider>
                                        <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                          <Button
                                            variant="ghost" size="icon"
                                            aria-label={message.isPinned ? "Unpin message" : "Pin message"}
                                            className={cn("h-7 w-7 rounded-lg transition-all", message.isPinned ? "text-amber-400 hover:text-amber-300 hover:bg-amber-500/10" : "text-zinc-400 hover:text-amber-400 hover:bg-amber-500/10")}
                                            onClick={() => togglePinMessage(message.id)}
                                          >
                                            <motion.div animate={message.isPinned ? { scale: [1, 1.3, 1] } : { scale: 1 }} transition={{ duration: 0.3 }}>
                                              <Pin className={cn("h-3.5 w-3.5", message.isPinned && "fill-current")} />
                                            </motion.div>
                                          </Button>
                                        </TooltipTrigger><TooltipContent side="top">{message.isPinned ? 'Unpin' : 'Pin'}</TooltipContent></Tooltip></TooltipProvider>
                                        {hasRelatedAction && (
                                          <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              aria-label={showRelatedQuestions ? "Hide related questions" : "Show related questions"}
                                              aria-expanded={showRelatedQuestions}
                                              className={cn(
                                                "relative h-7 w-7 rounded-lg transition-all",
                                                showRelatedQuestions
                                                  ? "text-primary bg-primary/15 hover:bg-primary/20"
                                                  : "text-zinc-400 hover:text-primary hover:bg-primary/10"
                                              )}
                                              onClick={() => setOpenRelatedKey(showRelatedQuestions ? null : relatedKey)}
                                            >
                                              <Sparkles className="h-3.5 w-3.5" />
                                            </Button>
                                          </TooltipTrigger><TooltipContent side="top">
                                              {showRelatedQuestions ? 'Hide related questions' : 'Related questions'}
                                          </TooltipContent></Tooltip></TooltipProvider>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>

                            {/* Related Questions Section - Collapsed by default, toggled from the action row */}
                            {hasRelatedAction && showRelatedQuestions && (
                              <div className="ml-0 sm:ml-9 flex flex-col gap-3">
                                <div className="flex flex-col gap-2.5 pt-1">
                                  {relatedQuestions.map((q: string, qIndex: number) => (
                                    <motion.button
                                      key={qIndex}
                                      initial={{ opacity: 0, x: -10 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      transition={{ delay: qIndex * 0.05 }}
                                      disabled={sourceContextBlocked || isProcessingFiles || Boolean(pendingReply)}
                                      onClick={() => handleSend(q)}
                                      className="group relative text-[11px] bg-zinc-900/50 hover:bg-zinc-800/80 text-zinc-300 hover:text-white border border-white/[0.06] hover:border-primary/30 py-2.5 px-4 rounded-2xl transition-all duration-200 flex items-start gap-3 text-left w-full shadow-sm hover:shadow-lg hover:shadow-primary/5 overflow-hidden font-sans"
                                    >
                                      <div className="absolute inset-0 bg-gradient-to-r from-primary/[0.03] to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                                      <div className="relative mt-0.5 p-1.5 rounded-lg bg-primary/10 group-hover:bg-primary/20 transition-colors flex-shrink-0">
                                        <HelpCircle className="h-3 w-3 text-zinc-500 group-hover:text-zinc-300" />
                                      </div>
                                      <span className="relative flex-grow leading-relaxed font-medium">{q}</span>
                                      <ChevronRight className="relative h-3.5 w-3.5 flex-shrink-0 opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all duration-200 mt-0.5 text-zinc-400" />
                                    </motion.button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>

                    {/* Quiz Generation / Regeneration Loading State */}
                    {isQuizLoading && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex items-start justify-start"
                      >
                        <div className="bg-secondary/40 backdrop-blur-sm border border-white/5 rounded-2xl rounded-tl-sm overflow-hidden p-6 w-full max-w-lg shadow-xl relative">
                          {/* Animated background pulse */}
                          <div className="absolute inset-0 bg-zinc-500/5 animate-pulse" />

                          <div className="relative z-10 flex flex-col items-center justify-center space-y-4">
                            <div className="relative">
                              <motion.div
                                animate={{ rotate: 360 }}
                                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                                className="w-16 h-16 rounded-full border-2 border-dashed border-zinc-500/30"
                              />
                              <div className="absolute inset-0 flex items-center justify-center">
                                <BrainCircuit className="w-8 h-8 text-zinc-400 animate-pulse" />
                              </div>
                            </div>
                            <div className="text-center space-y-1">
                              <h4 className="text-sm font-black text-white uppercase tracking-widest">Architecting Quiz</h4>
                              <div className="flex items-center justify-center gap-1.5">
                                <span className="w-1 h-1 bg-zinc-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
                                <span className="w-1 h-1 bg-zinc-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                                <span className="w-1 h-1 bg-zinc-500 rounded-full animate-bounce" />
                              </div>
                              <p className="text-[10px] text-zinc-500 font-medium uppercase tracking-tighter pt-2">AI is mapping your progress nodes...</p>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {/* Loading spinner - shown only for non-streaming operations (quiz generation) */}
                    {isLoading && !pendingReply && (
                      <ThinkingStatus label="Preparing quiz" context="quiz" />
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                </div>
              </ScrollArea>
              {sourceContextError ? (
                <div role="alert" className="mx-3 mb-2 flex items-center gap-2 rounded-lg border border-destructive/30 p-2 text-xs text-muted-foreground">
                  <p className="flex-1">{sourceContextError}</p>
                  {onRetrySourceContext && <Button type="button" variant="outline" size="sm" onClick={onRetrySourceContext}>Retry</Button>}
                </div>
              ) : isSourceContextLoading && <p role="status" className="px-4 text-xs text-muted-foreground">Restoring source context…</p>}
              {onApplyMapProposal && isCurrentMapChat && proposals.length > 0 && (
                <div className="shrink-0 border-t border-white/10 bg-primary/[0.06] px-3 py-2.5 sm:px-4 space-y-2 max-h-52 overflow-y-auto" aria-label="Suggested mind map edits">
                  {proposals.map((proposal) => {
                    const nestedSummary = proposal.type === 'add_branch'
                      ? (() => {
                          const catCount = proposal.categories?.length || 0;
                          const nestedItems = proposal.categories?.reduce((sum, c) => sum + (c.subCategories?.length || 0), 0) || 0;
                          const directItems = proposal.subCategories?.length || 0;
                          if (catCount > 0) {
                            return ` (${catCount} ${catCount === 1 ? 'category' : 'categories'}${nestedItems ? `, ${nestedItems} items` : ''})`;
                          }
                          if (directItems > 0) {
                            return ` (${directItems} ${directItems === 1 ? 'item' : 'items'})`;
                          }
                          return '';
                        })()
                      : '';
                    const heading = proposal.type === 'add_branch'
                      ? `Add "${proposal.name}"${nestedSummary}`
                      : proposal.type === 'rename_node'
                        ? `Rename "${proposal.currentName}" → "${proposal.newName}"`
                        : `Expand "${proposal.nodeName}" (+${proposal.suggestedItems.length})`;
                    const location = proposal.type === 'add_branch'
                      ? (proposal.parentPath === 'root' ? 'Top level' : `Under ${proposal.parentPath}`)
                      : proposal.targetPath;
                    return (
                      <div
                        key={proposal.id}
                        className="shrink-0 flex flex-col gap-2.5 rounded-xl border border-primary/25 bg-background/90 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-xs font-semibold leading-snug text-foreground break-words">{heading}</p>
                          <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground break-words">{location} · {proposal.reason}</p>
                        </div>
                        <div className="flex shrink-0 items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-3 text-xs"
                            onClick={() => dismissProposal(proposal.id)}
                          >
                            Dismiss
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 px-3 text-xs"
                            onClick={() => {
                              const result = onApplyMapProposal(proposal);
                              if (result.ok) {
                                dismissProposal(proposal.id);
                                toast({
                                  title: 'Mind map updated',
                                  description: result.summary || 'Your change has been applied.',
                                });
                              } else {
                                toast({
                                  variant: 'destructive',
                                  title: 'Could not apply change',
                                  description: result.error || 'The target node could not be updated.',
                                });
                              }
                            }}
                          >
                            Apply
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {!user ? (
                <p className="border-t border-white/10 p-4 text-sm text-muted-foreground">
                  <Link prefetch={false} href="/login" className="font-semibold text-primary underline underline-offset-4">Sign in</Link> to start and save a chat.
                </p>
              ) : needsLinkedMap ? (
                <div className="space-y-2 border-t border-white/10 p-4 text-sm text-muted-foreground">
                  <p>{activeSession?.mapId?.startsWith('draft:')
                    ? 'Return to the original Canvas draft to continue this chat.'
                    : 'Open the linked map and reopen Chat to continue. Your messages are still available here.'}</p>
                  <div className="flex flex-wrap gap-2">
                    {!!activeSession?.mapId && !activeSession.mapId.startsWith('draft:') && !isCurrentMapChat && (
                      <Button asChild size="sm">
                        <Link href={'/canvas?mapId=' + encodeURIComponent(activeSession.mapId)}>Open linked map</Link>
                      </Button>
                    )}
                    <Button type="button" variant="outline" size="sm" onClick={openPageChat} disabled={Boolean(canvasChatId && !canvasMap)}>
                      {canvasChatId ? 'Back to this map’s chat' : 'Back to general chat'}
                    </Button>
                  </div>
                </div>
              ) : <ChatComposer
                input={input}
                setInput={setInput}
                isLoading={isLoading || isSourceContextLoading || !activeSession}
                isBlocked={Boolean(sourceContextError)}
                isStreaming={isStreaming}
                onStop={handleStopReply}
                attachments={attachments}
                removeAttachment={removeAttachment}
                isProcessingFiles={isProcessingFiles}
                isScrapingUrl={isScrapingUrl}
                fileInputRef={fileInputRef}
                handleFileSelect={handleFileSelect}
                handleSend={handleSend}
                answerLength={answerLength}
                onAnswerLengthChange={setAnswerLength}
                provider={providerOptionsConfig.provider}
                onUpdateProvider={updateConfig}
                sourceFileType={sourceFileType}
                hasMindMapData={!!mindMapData}
                usePdfContext={usePdfContext}
                setUsePdfContext={setUsePdfContext}
              />}
            </>

          ) : view === 'history' ? renderHistoryView() : view === 'pins' ? renderPinsView() : view === 'canvas-pins' ? renderCanvasPinsView() : renderPinChatView()}

          <QuickExplainDrawer
            isOpen={explainTopic !== null || isExplainHistoryOpen}
            onClose={() => {
              setExplainTopic(null);
              setIsExplainHistoryOpen(false);
            }}
            topic={explainTopic}
            context={explainContext}
            apiKey={providerOptions.apiKey}
            authToken={session?.access_token}
            onAskInChat={(message) => handleSend(message)}
            historyExplanations={historyExplanations}
            onExplanationGenerated={handleExplanationGenerated}
            onEntityAction={handleEntityAction}
          />

          <AnimatePresence>
            {selectionPosition && (
              <TextSelectionMenu
                text={selectedText}
                position={selectionPosition}
                onAction={handleEntityAction}
                onClose={() => {
                  setSelectedText('');
                  setSelectionPosition(null);
                  window.getSelection()?.removeAllRanges();
                }}
              />
            )}
          </AnimatePresence>
        </SheetContent>
      </Sheet>

      <CreateMindmapDialog
        open={createMindmapOpen}
        onOpenChange={setCreateMindmapOpen}
        content={createMindmapContent}
        userMessage={createMindmapUserMessage}
        options={providerOptions}
        onMindmapCreated={async (mapData) => {
          if (isCurrentMapChat && onMindMapGenerated) {
            return await onMindMapGenerated(mapData);
          }
        }}
      />
    </>
  );
}
