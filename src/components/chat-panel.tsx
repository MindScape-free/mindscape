'use client';

import { CanvasActionIcon, CanvasActionLabel, buildDeepDivePrompt } from '@/components/mind-map/canvas-action-icons';

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ChatAgentPicker } from '@/components/agents/chat-agent-picker';
import { chatAgentTarget } from '@/lib/agent-backend';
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
  User,
  Bot,
  X,
  HelpCircle,
  History,
  Ellipsis,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Sparkles,
  GraduationCap,
  Zap,
  Palette,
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
import { ChatPinsView } from './chat/ChatPinsView';
import { PinChatView } from './chat/PinChatView';
import { ChatComposer } from './chat/ChatComposer';
import styles from './chat/chat-panel.module.css';
import { chatAction, summarizeChatAction, generateRelatedQuestionsAction, generateQuizAction } from '@/app/actions';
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
import { agentFilesEnabled, uploadAgentFile, agentFileUrl } from '@/lib/agent-backend';
import { getSupabaseClient } from '@/lib/supabase-db';

import { MindMapData } from '@/types/mind-map';
import { Quiz, QuizResult } from '@/ai/schemas/quiz-schema';
import { QuizCard } from './chat/quiz-card';
import { QuizResultCard } from './chat/quiz-result';

// mindscape-native data types
import { ChatMessage, PinnedMessage, toDate, type ChatLaunchMessage } from '@/types/chat';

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
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAIConfig } from '@/contexts/ai-config-context';

import { useXP } from '@/contexts/xp-context';



import { useLocalStorage } from '@/hooks/use-local-storage';
import { useChatPersistence } from '@/hooks/use-chat-persistence';
import { useStreamingChat } from '@/hooks/use-streaming-chat';
import { DEFAULT_CHAT_ANSWER_LENGTH, type ChatAnswerLength } from '@/lib/chat-answer-length';


export interface Attachment {
  type: 'text' | 'pdf' | 'image';
  name: string;
  content: string; // Text content for txt/pdf, base64 for image
  file?: File;
  storageFileId?: string;
}

type Persona = 'Teacher' | 'Concise' | 'Creative' | 'Sage';

const personas: { id: Persona; label: string; icon: any; color: string; description: string }[] = [
  { id: 'Teacher', label: 'Teacher', icon: GraduationCap, color: 'text-yellow-400', description: 'Explains concepts with detailed examples and educational step-by-step guidance.' },
  { id: 'Concise', label: 'Concise', icon: Zap, color: 'text-orange-400', description: 'Provides direct, short, and to-the-point answers without fluff.' },
  { id: 'Creative', label: 'Creative', icon: Palette, color: 'text-pink-400', description: 'Uses imaginative and out-of-the-box thinking for brainstorming.' },
  { id: 'Sage', label: 'Cognitive Sage', icon: Sparkles, color: 'text-purple-400', description: 'Deep, philosophical, and analytical thinker for complex problems.' },
];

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
  onMindMapGenerated?: (data: MindMapData) => void;
  onOpenPinnedMessages?: () => void;
  onAddMindMapPin?: (question: ChatMessage, response?: ChatMessage) => void;
  onRemoveMindMapPin?: (messageId: string) => void;
  canvasPinnedMessages?: import('@/types/chat').PinnedMessage[];
  onCanvasUnpin?: (pinId: string) => void;
  onAllPinsUnpin?: (pinId: string, mapId?: string) => void;
  onQuizDeepen?: (weakSections: { tag: string; score: number }[], quizTopic: string) => void;
  initialView?: 'chat' | 'history' | 'pins' | 'canvas-pins';
  rememberLastView?: boolean;
  onTopicClick?: (topic: string) => void;
  onLatestResponse?: (answer: string) => void;
}


export function ChatPanel({
  isOpen,
  onClose,
  topic,
  initialMessage,
  initialMode = 'chat',
  mindMapData,
  sessionId,
  usePdfContext: propUsePdfContext = false,
  onUsePdfContextChange,
  sourceFileContent,
  sourceFileType,
  isSourceContextLoading = false,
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
}: ChatPanelProps) {
  const { toast } = useToast();
  const { user, session } = useAuth();
  const { config: providerOptionsConfig, updateConfig } = useAIConfig();
  const { awardXP } = useXP();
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

  // 1. STATE MANAGEMENT
  const [input, setInput] = useState('');
  const [answerLength, setAnswerLength] = useState<ChatAnswerLength>(DEFAULT_CHAT_ANSWER_LENGTH);
  const [isLoading, setIsLoading] = useState(false);
  const [view, setView] = useState<'chat' | 'history' | 'pins' | 'pin-chat' | 'canvas-pins'>('chat');
  const [allUserPins, setAllUserPins] = useState<PinnedMessage[]>([]);
  const [isLoadingPins, setIsLoadingPins] = useState(false);
  const [activeChatPin, setActiveChatPin] = useState<PinnedMessage | null>(null);
  const [pinChatMessages, setPinChatMessages] = useState<{ role: 'user' | 'ai'; content: string }[]>([]);
  const [pinChatInput, setPinChatInput] = useState('');
  const [isPinChatLoading, setIsPinChatLoading] = useState(false);
  const pinChatTopRef = useRef<HTMLDivElement>(null);
  const pinChatEndRef = useRef<HTMLDivElement>(null);
  const pinChatInitializedRef = useRef(false);
  const cleanupResizeRef = useRef<(() => void) | null>(null);
  const [persona, setPersona] = useState<Persona>('Teacher');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [createMindmapOpen, setCreateMindmapOpen] = useState(false);
  const [createMindmapContent, setCreateMindmapContent] = useState('');
  const [createMindmapUserMessage, setCreateMindmapUserMessage] = useState('');
  const [unpinConfirmId, setUnpinConfirmId] = useState<string | null>(null);

  // ATTACHMENTS STATE
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentSendLock = useRef(false);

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
  const [, setLastView] = useLocalStorage<'chat' | 'history' | 'pins' | 'canvas-pins' | 'pin-chat'>('mindscape-chat-last-view', 'chat');
  const [hasOpenedBefore, setHasOpenedBefore] = useLocalStorage('mindscape-chat-opened', false);
  const [savedView, setSavedView] = useState<'chat' | 'history' | 'pins' | 'canvas-pins' | 'pin-chat'>('chat');
  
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



  const [relatedQuestions, setRelatedQuestions] = useState<string[]>([]);
  const [isGeneratingRelated, setIsGeneratingRelated] = useState(false);

  // Resize constants
  const MIN_WIDTH = 600;
  const MAX_WIDTH = 900;

  const [showRelatedQuestions, setShowRelatedQuestions] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasSentInitialMessage = useRef(false);
  const quizSelectorAddedRef = useRef(false);

  // QUIZ STATE
  const [isQuizLoading, setIsQuizLoading] = useState(false);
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

  const usePdfContext = localUsePdfContext;
  const setUsePdfContext = (val: boolean) => {
    setLocalUsePdfContext(val);
    if (onUsePdfContextChange) onUsePdfContextChange(val);
  };

  // STREAMING STATE
  const [streamingIds, setStreamingIds] = useState<Set<string>>(new Set());
  const streamingIdsRef = useRef<Set<string>>(new Set());

  // Keep ref in sync with streamingIds state for synchronous access in error handlers
  useEffect(() => {
    streamingIdsRef.current = streamingIds;
  }, [streamingIds]);

  const { startStream, stopStream, text: streamText, isStreaming, error: streamError, reasoning, toolCalls } = useStreamingChat({
    onChunk: (_chunk) => {
      // Chunk updates handled via streamText
    },
    onComplete: (_fullText) => {
      // Stream complete - will be handled via effect below
    },
    onError: (_error) => {
      // Error handled via effect below
    }
  });

  // Track if streaming just completed (for triggering related questions once)
  const streamingCompletedRef = useRef(false);

  // Streams whose completion has already been committed. Without this, any
  // re-render caused by an unstable parent callback (e.g. an inline
  // `onLatestResponse`) re-enters the completion effect while `streamingIds`
  // is still populated, and its cleanup cancels the deferred clear below —
  // producing a "Maximum update depth exceeded" loop.
  const handledCompletionsRef = useRef<Set<string>>(new Set());
  const streamingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeStreamingId = streamingIds.size > 0 ? Array.from(streamingIds)[0] : null;

  // Refs to avoid stale closures inside setTimeout callbacks in the streaming effect
  const latestSessionsRef = useRef(sessions);
  const latestActiveSessionIdRef = useRef(activeSessionId);
  const latestTopicRef = useRef(topic);
  const latestMindMapDataRef = useRef(mindMapData);
  const latestUsePdfContextRef = useRef(usePdfContext);
  const latestProviderOptionsRef = useRef(providerOptions);
  const latestStreamTextRef = useRef(streamText);
  const latestOnLatestResponseRef = useRef(onLatestResponse);

  useEffect(() => {
    latestSessionsRef.current = sessions;
    latestActiveSessionIdRef.current = activeSessionId;
    latestTopicRef.current = topic;
    latestMindMapDataRef.current = mindMapData;
    latestUsePdfContextRef.current = usePdfContext;
    latestProviderOptionsRef.current = providerOptions;
    latestStreamTextRef.current = streamText;
    latestOnLatestResponseRef.current = onLatestResponse;
  }, [sessions, activeSessionId, topic, mindMapData, usePdfContext, providerOptions, streamText, onLatestResponse]);

  useEffect(() => {
    return () => {
      if (streamingClearTimerRef.current) {
        clearTimeout(streamingClearTimerRef.current);
        streamingClearTimerRef.current = null;
      }
    };
  }, []);

  // Effect to handle stream completion - updates message and triggers related questions
  useEffect(() => {
    if (isStreaming || streamError || streamingIds.size === 0) return;

    const firstStreamingId = Array.from(streamingIds).find(
      (id) => !handledCompletionsRef.current.has(id)
    );
    if (!firstStreamingId) return;
    handledCompletionsRef.current.add(firstStreamingId);

    // Warn if stream completed with no content (blank AI message bug)
    if (!streamText) {
      console.warn('[ChatPanel] Stream completed with empty content for message:', firstStreamingId);
    }
    
    // Update the actual message with final content
    const currentSession = latestSessionsRef.current.find(s => s.id === activeSessionId);
    if (currentSession) {
      const messageIndex = currentSession.messages.findIndex(m => m.id === firstStreamingId);
      if (messageIndex !== -1) {
        const updatedMessages = [...currentSession.messages];
        updatedMessages[messageIndex] = {
          ...updatedMessages[messageIndex],
          content: streamText || ''
        };
        if (activeSessionId) {
          updateSession(activeSessionId, { messages: updatedMessages });
        }
      }
    }
    
    // Trigger callback with latest response
    if (latestOnLatestResponseRef.current) {
      latestOnLatestResponseRef.current(streamText);
    }
    
    // Generate related questions after a short delay.
    // Uses refs to avoid stale closures if sessions/topic/etc change before the timeout fires.
    setTimeout(() => {
      const currentSessions = latestSessionsRef.current;
      const currentActiveSessionId = latestActiveSessionIdRef.current;
      const currentTopic = latestTopicRef.current;
      const currentMindMapData = latestMindMapDataRef.current;
      const currentUsePdfContext = latestUsePdfContextRef.current;
      const currentProviderOptions = latestProviderOptionsRef.current;
      const currentStreamText = latestStreamTextRef.current;

      // A newer stream has started since this completion — skip.
      if (latestStreamTextRef.current !== streamText) return;

      if (!streamingCompletedRef.current) {
        streamingCompletedRef.current = true;
        const session = currentSessions.find(s => s.id === currentActiveSessionId);
        if (session && session.messages.length > 0) {
          const lastMsg = session.messages[session.messages.length - 1];
          if (lastMsg.role === 'ai' && !currentStreamText.includes('error') && !currentStreamText.includes('Sorry')) {
            setIsGeneratingRelated(true);
            generateRelatedQuestionsAction({
              topic: session.title && session.title !== 'General Conversation' ? session.title : (currentTopic || 'General Conversation'),
              mindMapData: currentMindMapData ? toPlainObject(withoutMapSourceFiles(currentMindMapData)) : undefined,
              history: session.messages.slice(-10).map(m => ({
                role: m.role === 'ai' ? 'assistant' : 'user',
                content: m.content
              })),
              usePdfContext: currentUsePdfContext,
              pdfContext: currentUsePdfContext && currentMindMapData?.pdfContext ? JSON.stringify(currentMindMapData.pdfContext) : undefined
            }, currentProviderOptions).then(({ data: relatedData }) => {
              if (relatedData?.questions) {
                setRelatedQuestions(relatedData.questions);
              }
              setIsGeneratingRelated(false);
            }).catch(() => {
              setIsGeneratingRelated(false);
            });
          }
        }
      }
    }, 100);
    
    // Clear the streaming markers once this completion is committed. Held in a
    // ref (not an effect cleanup) so re-entering this effect cannot cancel it
    // and leave the message stuck in a streaming state.
    if (streamingClearTimerRef.current) clearTimeout(streamingClearTimerRef.current);
    streamingClearTimerRef.current = setTimeout(() => {
      streamingClearTimerRef.current = null;
      setStreamingIds(prev => {
        const next = new Set(prev);
        next.delete(firstStreamingId);
        return next;
      });
    }, 0);
    
    // Reset the completion flag after a delay
    setTimeout(() => {
      streamingCompletedRef.current = false;
    }, 1000);

    // The related-question and reset timers are deliberately not cancelled
    // when this effect re-renders: they are guarded below, and cancelling
    // them stranded the streaming markers on a re-entered effect.
    // Sessions, topic, mindMapData, usePdfContext, providerOptions, and
    // onLatestResponse are read via refs so updates they trigger never re-enter
    // this passive effect in a loop.
  }, [isStreaming, streamError, streamText, streamingIds, activeSessionId, updateSession]);

  // ── Auth error detection ───────────────────────────────────────────────
  // Returns a user-friendly message and toast title for auth-related errors.
  function formatAuthError(error: string): { message: string; toastTitle: string; isAuthError: boolean } {
    const lower = error.toLowerCase();
    const isAuth =
      lower.includes('unauthorized') ||
      lower.includes('401') ||
      lower.includes('authentication failed') ||
      lower.includes('authentication required') ||
      lower.includes('invalid or expired') ||
      lower.includes('authorization header') ||
      lower.includes('api key required') ||
      lower.includes('api key');

    if (isAuth) {
      return {
        message: `**🔒 Session Expired** — Your login session has expired or you need to sign in again.

Please **sign out and sign back in** to continue using the AI assistant.`,
        toastTitle: 'Session Expired — Please Sign In Again',
        isAuthError: true,
      };
    }

    return {
      message: 'Sorry, something went wrong while generating a response. Please try again.',
      toastTitle: 'Response Error',
      isAuthError: false,
    };
  }

  // Effect to handle stream errors
  // Uses ref as fallback if streamingIds state hasn't flushed yet (race condition safeguard)
  useEffect(() => {
    const ids = streamingIds.size > 0 ? streamingIds : streamingIdsRef.current;
    if (streamError && ids.size > 0) {
      const firstStreamingId = Array.from(ids).find(
        (id) => !handledCompletionsRef.current.has(id)
      );
      if (!firstStreamingId) return;
      handledCompletionsRef.current.add(firstStreamingId);

      const currentSession = latestSessionsRef.current.find(s => s.id === activeSessionId);

      const { message: errorMessage, toastTitle, isAuthError } = formatAuthError(streamError);

      if (currentSession) {
        const messageIndex = currentSession.messages.findIndex(m => m.id === firstStreamingId);
        if (messageIndex !== -1) {
          const updatedMessages = [...currentSession.messages];
          updatedMessages[messageIndex] = {
            ...updatedMessages[messageIndex],
            content: errorMessage,
            type: 'text'
          };
          if (activeSessionId) {
            updateSession(activeSessionId, { messages: updatedMessages });
          }
        }
      }
      // Clear streaming state synchronously on ref + state to avoid re-entry
      streamingIdsRef.current = new Set();
      setStreamingIds(new Set());
      toast({
        variant: 'destructive',
        title: toastTitle,
        description: isAuthError ? 'Sign out and sign back in to continue.' : 'Could not complete that response. Please try again.',
      });
    } else if (streamError) {
      console.warn('[ChatPanel] Stream error with no tracked streaming IDs:', streamError);
    }
  }, [streamError, streamingIds, activeSessionId, updateSession, toast]);

  /**
   * Starts a new chat session.
   */
  const supabase = getSupabaseClient();
  const loadAllUserPins = useCallback(async () => {
    if (!user) return;
    setIsLoadingPins(true);
    try {
      const { data: mapsData } = await supabase
        .from('mindmaps')
        .select('pinned_messages')
        .eq('user_id', user.id);
      
      const pins: PinnedMessage[] = [];
      mapsData?.forEach(d => {
        if (Array.isArray(d.pinned_messages)) pins.push(...d.pinned_messages);
      });
      pins.sort((a: any, b: any) => b.createdAt - a.createdAt);
      setAllUserPins(pins);
    } catch (e) {
      console.error('Failed to load user pins:', e);
    } finally {
      setIsLoadingPins(false);
    }
    // supabase omitted — stable getSupabaseClient() result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const startNewChat = useCallback(async (newTopic: string = 'General Conversation') => {
    const mapId = mindMapData?.id || null;
    const mapTitle = topic || 'General';
    const newId = await createSession(newTopic, mapId, mapTitle);
    if (newId) {
       setRelatedQuestions([]);
       setView('chat');
       quizSelectorAddedRef.current = false;
    }
  }, [createSession, mindMapData?.id, topic]);

  // Handle initialMode to trigger quiz selector
  useEffect(() => {
    if (!isOpen || initialMode !== 'quiz') return;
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
    updateSession(activeSessionId, { messages: [...(currentSession?.messages || []), quizSelectorMessage] });
  }, [isOpen, initialMode, activeSessionId, topic, updateSession, sessions]);

  const activeSession = useMemo(() => {
    return sessions.find(s => s.id === activeSessionId) || null;
  }, [sessions, activeSessionId]);

  const messages = activeSession?.messages ?? [];
  const pathname = usePathname();
  const [agentChoice, setAgentChoice] = useState<{sessionId:string;userId:string;target:string;id:string} | null>(null);
  const selectedAgentId = agentChoice && agentChoice.sessionId===activeSessionId && agentChoice.userId===user?.id && agentChoice.target===chatAgentTarget(pathname) ? agentChoice.id : '';

  /**
   * Sends a message to the AI assistant and updates the current session.
   */
  const handleSend = useCallback(async (messageToSend?: ChatLaunchMessage) => {
    const content = (typeof messageToSend === 'object' ? messageToSend.content : messageToSend || input).trim();
    const modelPrompt = typeof messageToSend === 'object' ? messageToSend.modelPrompt : undefined;
    if (!content || !activeSessionId || isSourceContextLoading) return;

    if (selectedAgentId && (attachments.length || (usePdfContext && (sourceFileContent || mindMapData?.pdfContext)) || providerOptions.baseUrl)) {
      toast({title:'Text-only agent',description:'Start a new chat with Automatic selected to use attachments, document context or a custom provider.',variant:'destructive'});
      return;
    }
    if (attachmentSendLock.current) return;
    let currentAttachments = [...attachments];
    if (agentFilesEnabled && currentAttachments.length) {
      if (!session?.access_token) return;
      attachmentSendLock.current = true;
      setIsProcessingFiles(true);
      const uploaded: Attachment[] = [];
      try {
        for (const attachment of currentAttachments) {
          if (attachment.storageFileId) {uploaded.push(attachment);continue;}
          const file = attachment.file ?? new Blob([attachment.content],{type:'text/plain'});
          const storageFileId=await uploadAgentFile(session.access_token,file,attachment.name);
          uploaded.push({...attachment,storageFileId});
        }
        currentAttachments=uploaded;
      } catch (error) {
        // Keep successful uploads attached to the draft so retry won't duplicate them.
        setAttachments([...uploaded,...currentAttachments.slice(uploaded.length)]);
        toast({title:'Attachment could not be saved',description:error instanceof Error?error.message:'Try again.',variant:'destructive'});
        return;
      } finally {
        attachmentSendLock.current=false;
        setIsProcessingFiles(false);
      }
    }
    const newMessage: ChatMessage = { 
      id: `msg-${Date.now()}-user`,
      role: 'user', 
      content,
      ...(modelPrompt ? { modelPrompt } : {}),
      type: 'text',
      attachments: currentAttachments.map(a => ({ name: a.name, type: a.type, ...(a.storageFileId ? {storageFileId:a.storageFileId} : {content:a.content}) })),
      timestamp: Date.now()
    };
    setAttachments([]); // Clear UI immediately
    setRelatedQuestions([]); // Clear previous questions when a new one is sent

    // Update the state optimistically
    const currentMessages = activeSession?.messages ?? [];
    const updatedMessages = [...currentMessages, newMessage];

    updateSession(activeSessionId, { messages: updatedMessages });

    if (!messageToSend) {
      setInput('');
    }

    // Award XP for chat message
    awardXP('CHAT_MESSAGE').catch((err) => console.error("[XP] Failed:", err));

    // Don't show loading spinner - streaming handles the UI
    setIsLoading(false);

    // Create placeholder for streaming response
    const streamingMessageId = `msg-${Date.now()}-ai-stream`;
    const assistantMessagePlaceholder: ChatMessage = {
      id: streamingMessageId,
      role: 'ai',
      content: '', // Will be updated as stream progresses
      type: 'text',
      timestamp: Date.now()
    };

    // Add placeholder message
    updateSession(activeSessionId, { messages: [...updatedMessages, assistantMessagePlaceholder] });

    // Track this message as streaming
    setStreamingIds(prev => new Set([...prev, streamingMessageId]));

    // Prepare history (last 10 messages) for standard chat
    const history = updatedMessages.slice(-10).map(msg => ({
      role: msg.role === 'ai' ? 'assistant' : msg.role, // Action expects 'assistant'
      content: msg.content
    }));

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
      history: history.map(m => ({
        role: m.role === 'ai' ? 'assistant' : 'user',
        content: m.content
      })),
      persona,
      usePdfContext,
      pdfContext: usePdfContext ? mindMapData?.pdfContext : undefined,
      sessionId: sessionId || activeSessionId,
      agentSessionId: activeSessionId,
      agentId: selectedAgentId || undefined,
      attachments: combinedAttachments.map(a=>({type:a.type,name:a.name,content:a.content})),
      apiKey: providerOptions.apiKey,
      baseUrl: providerOptions.baseUrl,
      provider: providerOptionsConfig.provider,
      token: session?.access_token,
      model: providerOptionsConfig.textModel || providerOptionsConfig.pollinationsModel || 'openai',
      mindMapData: mindMapData ? toPlainObject(withoutMapSourceFiles(mindMapData)) : undefined,
    });

  }, [
    input,
    answerLength,
    attachments,
    activeSessionId,
    activeSession?.messages,
    activeSession?.title,
    selectedAgentId,
    awardXP,
    topic,
    persona,
    providerOptions,
    providerOptionsConfig.provider,
    providerOptionsConfig.textModel,
    providerOptionsConfig.pollinationsModel,
    session?.access_token,
    sessionId,
    sourceFileContent,
    isSourceContextLoading,
    sourceFileType,
    usePdfContext,
    mindMapData,
    updateSession,
    startStream,
    toast,
  ]);

  /**
   * Handles file selection and processing (PDF, TXT, Images)
   */
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setIsProcessingFiles(true);
    const newAttachments: Attachment[] = [];

    for (const file of Array.from(files)) {
      try {
        if (file.type.startsWith('image/')) {
          const rawBase64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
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
    if (!activeSessionId) return;

    // Mark this selector message as hidden if index provided
    if (messageIndex !== undefined) {
      setHiddenSelectorMessages(prev => new Set(prev).add(messageIndex));
    }

    setIsQuizLoading(true);
    setQuizShowingDifficultySelector(false);

    // Context for mind map if available - serialize timestamps for JSON delivery
    const mindMapContext = mindMapData ? JSON.stringify(toPlainObject(withoutMapSourceFiles(mindMapData))) : undefined;

    const { data, error } = await generateQuizAction({
      topic: topic === 'General Conversation' ? 'General Knowledge' : topic,
      difficulty,
      mindMapContext,
      usePdfContext,
      pdfContext: usePdfContext && mindMapData?.pdfContext ? JSON.stringify(mindMapData.pdfContext) : undefined
    }, providerOptions);

    setIsQuizLoading(false);

    if (error || !data) {
      toast({
        title: "Quiz Generation Failed",
        description: error || "Try again later",
        variant: "destructive"
      });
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

    updateSession(activeSessionId, { messages: [...(activeSession?.messages || []), quizMessage] });
  }, [activeSessionId, activeSession?.messages, topic, mindMapData, usePdfContext, providerOptions, updateSession, toast]);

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
      onQuizDeepen,
      awardXP: (type, payload) => awardXP(type as any, payload).catch((err) => console.error("[XP] Failed:", err)),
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

    updateSession(activeSessionId, { 
      messages: [...activeSession.messages, resultMessage],
      quizHistory: [...(activeSession.quizHistory || []), results],
      weakTags: sessionWeakTags
    });
  }, [activeSession, activeSessionId, updateSession, onQuizDeepen, topic, user?.id, awardXP]);
  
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
      onQuizDeepen,
      awardXP: (type, payload) => awardXP(type as any, payload).catch((err) => console.error("[XP] Failed:", err)),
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

    updateSession(activeSessionId, { 
      messages: [...activeSession.messages, resultMessage],
      quizHistory: [...(activeSession.quizHistory || []), results],
      weakTags: sessionWeakTags
    });
  }, [activeSession, activeSessionId, updateSession, awardXP, onQuizDeepen, topic, user?.id]);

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

    updateSession(activeSessionId, { messages: [...(activeSession?.messages || []), selectorMessage] });
  }, [activeSessionId, activeSession?.messages, updateSession]);





  // Load persona preference from user profile
  useEffect(() => {
    const loadPreferences = async () => {
      if (!user) return;

      try {
        const { data } = await supabase
          .from('users')
          .select('preferences')
          .eq('id', user.id)
          .single();

        const rawPersona = data?.preferences?.default_ai_persona || data?.preferences?.defaultAIPersona;
        if (rawPersona) {
          const lower = String(rawPersona).toLowerCase().trim();
          let savedPersona: Persona | null = null;
          if (lower === 'teacher' || lower === 'standard') savedPersona = 'Teacher';
          else if (lower === 'concise') savedPersona = 'Concise';
          else if (lower === 'creative') savedPersona = 'Creative';
          else if (lower === 'sage' || lower.includes('sage')) savedPersona = 'Sage';

          if (savedPersona) {
            setPersona(savedPersona);
          }
        }
      } catch (error) {
        console.error('Error loading preferences:', error);
      }
    };

    if (isOpen) {
      loadPreferences();
    }
  }, [isOpen, user, supabase]);

  // Global listener for code block buttons (Copy/Run)
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      
      // Handle Copy Button
      const copyBtn = target.closest('.code-copy-btn');
      if (copyBtn) {
        const base64Code = copyBtn.getAttribute('data-code');
        if (base64Code) {
          try {
            const code = decodeURIComponent(escape(atob(base64Code)));
            navigator.clipboard.writeText(code);
            toast({
              title: "Copied!",
              description: "Code copied to clipboard",
            });
          } catch (err) {
            console.error('Failed to copy code:', err);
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
            navigator.clipboard.writeText(markdown);
            toast({
              title: "Table Copied!",
              description: "Markdown table copied to clipboard",
            });
          } catch (err) {
            console.error('Failed to copy table:', err);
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
        onTopicClick?.(topic);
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
  }, [handleSend, mindMapData?.topic, activeSession?.title, toast, onTopicClick]);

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
    setIsScrapingUrl(true);
    try {
      const response = await fetch('/api/scrape-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      
      if (!response.ok) throw new Error('Failed to scrape URL');
      
      const data = await response.json();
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
      setIsScrapingUrl(false);
    }
  }, [toast]);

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

  /**
   * Scrolls the chat view to the latest assistant message or bottom.
   */
  const scrollToLatestMessage = () => {
    if (!isLoading && messages.length > 0) {
      const lastMessage = messages[messages.length - 1];
      if (lastMessage.role === 'ai') {
        const el = document.getElementById(`message-${activeSessionId}-${messages.length - 1}`);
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
  }, [isOpen, view, messages, isQuizLoading, isLoading]);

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

  const startNewChatRef = useRef(startNewChat);
  const loadAllUserPinsRef = useRef(loadAllUserPins);
  const setActiveSessionIdRef = useRef(setActiveSessionId);
  const setHasOpenedBeforeRef = useRef(setHasOpenedBefore);
  const setLastViewRef = useRef(setLastView);
  const initializedSessionContext = useRef<string | null>(null);
  useEffect(() => {
    startNewChatRef.current = startNewChat;
    loadAllUserPinsRef.current = loadAllUserPins;
    setActiveSessionIdRef.current = setActiveSessionId;
    setHasOpenedBeforeRef.current = setHasOpenedBefore;
    setLastViewRef.current = setLastView;
  }, [startNewChat, loadAllUserPins, setActiveSessionId, setHasOpenedBefore, setLastView]);

  /**
   * Finds or creates a session for the current topic or resumes the last one.
   */
  useEffect(() => {
    if (isOpen) {
      const timeoutId = setTimeout(() => {
        const currentSessions = latestSessionsRef.current;
        const currentActiveSessionId = latestActiveSessionIdRef.current;
        const context = sessionId ?? '';
        const sameContext = initializedSessionContext.current === context;
        if (sameContext && currentSessions.some(s => s.id === currentActiveSessionId)) return;
        if (isSessionLoading || hasLoadError) return;
        initializedSessionContext.current = context;
        if (sessionId) {
          // We are opening a specific Mind Map's chat
          const existingMapSession = currentSessions.find(s => s.mapId === sessionId);
          if (existingMapSession) {
            setActiveSessionIdRef.current(existingMapSession.id);
          } else {
            startNewChatRef.current(topic);
          }
        } else {
          // We are opening the global chat panel
          if (currentActiveSessionId && currentSessions.some(s => s.id === currentActiveSessionId)) {
            // Keep the current active session
          } else if (currentSessions.length > 0) {
            // Resume the most recent session
            setActiveSessionIdRef.current(currentSessions[0].id);
          } else {
            // No sessions exist at all, start a new one
            startNewChatRef.current('General Conversation');
          }
        }
        
        if (!initialView && !sameContext) setView('chat');
      }, 0);
      return () => clearTimeout(timeoutId);
    } else {
      initializedSessionContext.current = null;
      hasSentInitialMessage.current = false;
    }
  }, [isOpen, topic, isSessionLoading, hasLoadError, sessionId, sessions.length, initialView]);

  // Apply initialView — runs after session effect so it wins
  useEffect(() => {
    if (isOpen) {
      const timeoutId = setTimeout(() => {
        // First time open → show chat home
        // Returning user → show last saved view
        const viewToSet = hasOpenedBefore ? (initialView || savedView) : 'chat';
        setView(viewToSet);
        if (hasOpenedBefore) {
          setLastViewRef.current(viewToSet);
        }
        setHasOpenedBeforeRef.current(true);
        // Pre-load all pins when opening a pin view
        if (viewToSet === 'pins' || viewToSet === 'canvas-pins') {
          loadAllUserPinsRef.current();
        }
      }, 0);
      return () => clearTimeout(timeoutId);
    }
  }, [isOpen, initialView, savedView, hasOpenedBefore]);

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
    if (isOpen && initialMessage && !hasSentInitialMessage.current && activeSession && !isSourceContextLoading) {
      hasSentInitialMessage.current = true;
      handleSend(initialMessage);
    }
  }, [isOpen, initialMessage, initialMode, activeSession, handleSend, handleStartQuiz, isSourceContextLoading]);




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
      m.id === messageId ? { ...m, isPinned: !m.isPinned } : m
    );
    updateSession(activeSessionId, { messages: updatedMessages });
    
    if (!message.isPinned) {
      awardXP('CHAT_PINNED').catch((err) => console.error("[XP] Failed:", err));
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

  /**
   * Regenerates the last assistant response.
   */
  const handleRegenerate = async (index: number) => {
    if (!activeSessionId || !activeSession || isSourceContextLoading) return;

    // Find the user message that prompted this response
    const userMessageIndex = index - 1;
    if (userMessageIndex < 0 || messages[userMessageIndex].role !== 'user') return;

    const userMessage = messages[userMessageIndex].modelPrompt ?? messages[userMessageIndex].content;
    const originalAttachments: Attachment[] = [];
    try {
      for (const file of messages[userMessageIndex].attachments || []) {
        if (file.content) {originalAttachments.push({type:file.type,name:file.name,content:file.content});continue;}
        if (!file.storageFileId || !session?.access_token) continue;
        const url=await agentFileUrl(session.access_token,file.storageFileId);
        const response=await fetch(url,{credentials:'omit'});
        if(!response.ok)throw new Error('Attachment is no longer available.');
        const blob=await response.blob();
        let content:string;
        if(file.type==='pdf')content=(await parsePdfContent(await blob.arrayBuffer())).content;
        else if(file.type==='image'){
          const raw=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
          content=await resizeImage(raw,2048,0.8).catch(()=>raw);
        }else content=await blob.text();
        originalAttachments.push({type:file.type,name:file.name,content});
      }
    }catch(e){toast({title:'Could not restore attachments',description:e instanceof Error?e.message:'Try again.',variant:'destructive'});return;}

    // Remove the assistant message we're regenerating
    const updatedMessages = messages.slice(0, index);
    updateSession(activeSessionId, { messages: updatedMessages });

    setRelatedQuestions([]); // Clear when regenerating

    const history = updatedMessages.slice(-10).map(msg => ({
      role: msg.role === 'ai' ? 'assistant' : 'user',
      content: msg.content
    }));

    const combinedAttachments = [...originalAttachments];
    if (usePdfContext && sourceFileContent && sourceFileType) {
      combinedAttachments.push({
        type: sourceFileType,
        name: `Source ${sourceFileType === 'image' ? 'Image' : 'Document'}`,
        content: sourceFileContent
      });
    }

    // Create streaming message placeholder
    const streamingMessageId = `msg-${Date.now()}-ai-regen`;
    const assistantMessagePlaceholder: ChatMessage = {
      id: streamingMessageId,
      role: 'ai',
      content: '',
      type: 'text',
      timestamp: Date.now()
    };

    // Add placeholder message
    updateSession(activeSessionId, { messages: [...updatedMessages, assistantMessagePlaceholder] });

    // Track this message as streaming
    setStreamingIds(prev => new Set([...prev, streamingMessageId]));

    // Start streaming
    startStream({
      question: userMessage,
      answerLength: messages[userMessageIndex].modelPrompt ? undefined : answerLength,
      topic: activeSession.title,
      history: history.map(m => ({
        role: m.role === 'ai' ? 'assistant' : 'user',
        content: m.content
      })),
      persona,
      usePdfContext,
      pdfContext: usePdfContext ? mindMapData?.pdfContext : undefined,
      sessionId: sessionId || activeSessionId,
      agentSessionId: activeSessionId,
      agentId: selectedAgentId || undefined,
      attachments: combinedAttachments.map(a=>({type:a.type,name:a.name,content:a.content})),
      apiKey: providerOptions.apiKey,
      baseUrl: providerOptions.baseUrl,
      provider: providerOptionsConfig.provider,
      token: session?.access_token,
      model: providerOptionsConfig.textModel || providerOptionsConfig.pollinationsModel || 'openai',
      mindMapData: mindMapData ? toPlainObject(withoutMapSourceFiles(mindMapData)) : undefined,
    });
  };

  /**
   * Selects a session from the history view.
   */
  const selectSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setRelatedQuestions([]);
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
    setRelatedQuestions([]);
    toast({ title: 'Chat cleared', description: 'Messages have been cleared.' });
  };

  const openPinnedMessages = () => {
    setView('canvas-pins');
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

  const renderChatView = () => {
    return (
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
                          : (topic || 'General Conversation');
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
                  {(() => {
                    const effectiveTopic = (activeSession?.title && activeSession.title !== 'General Conversation')
                      ? activeSession.title
                      : (topic || 'General Conversation');
                    const isGeneral = effectiveTopic === 'General Conversation';
                    
                    return [
                    {
                      title: CanvasActionLabel.DeepDive,
                      icon: CanvasActionIcon.DeepDive,
                      prompt: buildDeepDivePrompt(isGeneral ? 'a random interesting topic' : effectiveTopic),
                      color: "bg-purple-500/10 hover:bg-purple-500/20",
                      border: "border-purple-500/20",
                      iconColor: "text-purple-400"
                    },
                    {
                      title: CanvasActionLabel.Quiz,
                      icon: CanvasActionIcon.Quiz,
                      prompt: "quiz",
                      color: "bg-emerald-500/10 hover:bg-emerald-500/20",
                      border: "border-emerald-500/20",
                      iconColor: "text-emerald-400"
                    },
                    {
                      title: "Key Concepts",
                      icon: GraduationCap,
                      prompt: `What are the most important concepts to master in ${isGeneral ? 'Learning' : effectiveTopic}?`,
                      color: "bg-blue-500/10 hover:bg-blue-500/20",
                      border: "border-blue-500/20",
                      iconColor: "text-blue-400"
                    },
                    {
                      title: "Interesting Facts",
                      icon: CanvasActionIcon.InterestingFacts,
                      prompt: `Surprise me with some incredible facts about ${isGeneral ? 'the universe' : effectiveTopic}`,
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
                          console.log('[DEBUG] Suggestion Clicked:', item.title);
                          if (item.title === 'Quick Quiz') {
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
                            {item.title === 'Quick Quiz' ? 'Adaptive Learning Engine' : 'Get started instantly'}
                          </p>
                        </div>
                      </motion.div>

                      {item.title === 'Quick Quiz' && quizShowingDifficultySelector && (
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
                  ))})()}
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
                  return (
                    <motion.div
                      key={`${activeSessionId}-${index}`}
                      id={`message-${activeSessionId}-${index}`}
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className="flex flex-col gap-3"
                    >
                      <div
                        className={cn(
                          'flex items-start',
                          message.role === 'user' ? 'justify-end' : 'justify-start'
                        )}
                      >
                        <div
                          className={cn(
                            'max-w-[92%] min-w-0 transition-all duration-300 break-words overflow-wrap-anywhere group',
                            message.role === 'user'
                              ? 'rounded-2xl rounded-tr-sm bg-gradient-to-br from-primary/[0.08] to-primary/[0.02] border border-primary/[0.12] shadow-sm shadow-primary/[0.03]'
                              : 'max-sm:w-full max-sm:max-w-full relative bg-gradient-to-br from-zinc-900/80 via-zinc-900/60 to-zinc-950/70 backdrop-blur-xl border border-white/[0.06] rounded-2xl rounded-tl-sm shadow-lg shadow-black/10'
                          )}
                        >
                          {message.role === 'ai' && (
                            <div className="absolute top-0 left-3 right-3 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent rounded-full" />
                          )}
                          {message.isPinned && (
                            <div className="px-3 pt-2 flex items-center gap-1.5">
                              <Pin className="h-3 w-3 text-amber-400 fill-amber-400" />
                              <span className="text-[10px] font-bold text-amber-400/80 uppercase tracking-widest">Pinned</span>
                            </div>
                          )}
                          {message.role === 'ai' && (
                            <div className="px-3 sm:px-4 pt-2.5 sm:pt-3 pb-0 flex items-center gap-1.5">
                              <div className="p-0.5 rounded bg-zinc-500/20">
                                <Sparkles className="h-2.5 w-2.5 text-zinc-400" />
                              </div>
                              <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-500">MindSpark AI</span>
                            </div>
                          )}
                          {message.role === 'user' && (
                            <div className="px-3 sm:px-4 pt-2.5 sm:pt-3 pb-0 flex items-center gap-1.5">
                              <div className="p-0.5 rounded bg-zinc-500/20">
                                <User className="h-2.5 w-2.5 text-zinc-400" />
                              </div>
                              <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-500">You</span>
                            </div>
                          )}
                          <div className="p-3 sm:p-4">
                            {message.role === 'user' && message.attachments && message.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2 mb-3">
                                {message.attachments.map((file, fIdx) => (
                                  <div key={fIdx} className="flex flex-col gap-2 max-w-[200px]">
                                    {file.storageFileId && session?.access_token ? (
                                      <Button variant="outline" size="sm" className="max-w-full truncate" onClick={async()=>{try{const url=await agentFileUrl(session.access_token,file.storageFileId!);const link=document.createElement("a");link.href=url;link.rel="noreferrer";link.target="_blank";link.click();}catch(e){toast({title:"File unavailable",description:e instanceof Error?e.message:"Try again.",variant:"destructive"});}}}>{file.name}</Button>
                                    ) : file.type === 'image' && file.content ? (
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
                                onDeepenMap={onQuizDeepen ? async (weakSections) => {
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
                              <p className="text-sm text-zinc-300 leading-relaxed">{message.content}</p>
                            ) : (
                              <div
                                className="text-sm prose prose-sm max-w-none leading-relaxed prose-invert break-words"
                                style={{ overflowWrap: 'break-word', wordBreak: 'break-word' }}
                              >
                                {(() => {
                                  const displayContent = activeStreamingId === message.id && streamText ? streamText : message.content;
                                  const isCurrentlyStreaming = streamingIds.has(message.id);
                                  if (isCurrentlyStreaming && !displayContent && !reasoning && toolCalls.length === 0) {
                                    return (
                                      <div className="flex items-center gap-3 py-3">
                                        {/* Animated gradient orb */}
                                        <div className="relative w-8 h-8 flex-shrink-0">
                                          <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-primary/40 via-violet-500/30 to-cyan-400/20 animate-spin" style={{ animationDuration: '3s' }} />
                                          <div className="absolute inset-[3px] rounded-full bg-zinc-950 flex items-center justify-center">
                                            <BrainCircuit className="w-3.5 h-3.5 text-primary/80 animate-pulse" />
                                          </div>
                                        </div>
                                        <div className="flex flex-col gap-1">
                                          <span className="text-[11px] font-semibold text-zinc-300 tracking-wide">Reasoning</span>
                                          <div className="flex items-center gap-1">
                                            <span className="w-1 h-1 bg-primary/60 rounded-full animate-pulse" />
                                            <span className="w-1 h-1 bg-primary/40 rounded-full animate-pulse" style={{ animationDelay: '300ms' }} />
                                            <span className="w-1 h-1 bg-primary/20 rounded-full animate-pulse" style={{ animationDelay: '600ms' }} />
                                            <span className="text-[9px] text-zinc-600 ml-1 font-medium">analyzing your question</span>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }
                                  return (
                                      <div className="markdown-container space-y-4 min-w-0 w-full">
                                        {/* Reasoning & Thought Chain (Persistent or Streaming) */}
                                        <ThoughtTrace 
                                          reasoning={isCurrentlyStreaming ? reasoning : message.reasoning}
                                          thoughtChain={message.thoughtChain}
                                          initiallyExpanded={isCurrentlyStreaming}
                                        />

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
                                          <span className="inline-block w-0.5 h-4 bg-zinc-400 ml-0.5 animate-pulse align-middle" />
                                        )}
                                      </div>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                          {isTextMessage && (() => {
                            const isCurrentlyStreaming = streamingIds.has(message.id);
                            const actionContent = activeStreamingId === message.id && streamText ? streamText : message.content;
                            return (
                              <div className={cn(
                                "flex items-center gap-0.5 px-4 pb-2 pt-0.5 transition-opacity duration-200 border-t border-white/[0.03] mt-2",
                                isCurrentlyStreaming 
                                  ? "opacity-100" 
                                  : "opacity-100 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                              )}>
                                {isCurrentlyStreaming && (
                                  <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="Stop streaming" className="h-7 w-7 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 hover:text-red-300 animate-pulse" onClick={stopStream}>
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger><TooltipContent side="top">Stop streaming</TooltipContent></Tooltip></TooltipProvider>
                                )}
                                {!isCurrentlyStreaming && message.role === 'ai' && (
                                  <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="Copy message" className="h-7 w-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10" onClick={() => handleCopyMessage(actionContent, index)}>
                                      {copiedIndex === index ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                                    </Button>
                                  </TooltipTrigger><TooltipContent side="top">Copy</TooltipContent></Tooltip></TooltipProvider>
                                )}
                                {!isCurrentlyStreaming && message.role === 'ai' && (
                                  <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon" aria-label="Regenerate response" className="h-7 w-7 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10" onClick={() => handleRegenerate(index)}>
                                      <RefreshCw className={cn("h-3.5 w-3.5", isLoading && index === messages.length - 1 && "animate-spin")} />
                                    </Button>
                                  </TooltipTrigger><TooltipContent side="top">Regenerate</TooltipContent></Tooltip></TooltipProvider>
                                )}
                                {!isCurrentlyStreaming && message.role === 'ai' && (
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
                                )}
                                {!isCurrentlyStreaming && message.role === 'ai' && (
                                  <TooltipProvider><Tooltip><TooltipTrigger asChild>
                                    <Button
                                      variant="ghost" size="icon"
                                      className={cn("h-7 w-7 rounded-lg transition-all", message.isPinned ? "text-amber-400 hover:text-amber-300 hover:bg-amber-500/10" : "text-zinc-500 hover:text-amber-400 hover:bg-amber-500/10")}
                                      onClick={() => togglePinMessage(message.id)}
                                    >
                                      <motion.div animate={message.isPinned ? { scale: [1, 1.3, 1] } : { scale: 1 }} transition={{ duration: 0.3 }}>
                                        <Pin className={cn("h-3.5 w-3.5", message.isPinned && "fill-current")} />
                                      </motion.div>
                                    </Button>
                                  </TooltipTrigger><TooltipContent side="top">{message.isPinned ? 'Unpin' : 'Pin'}</TooltipContent></Tooltip></TooltipProvider>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Related Questions Section - Only show when not streaming */}
                      {message.role === 'ai' && index === messages.length - 1 && !streamingIds.has(message.id) && (
                        <div className="ml-1 sm:ml-11 flex flex-col gap-3">
                          {/* Toggle Header */}
                          {(isGeneratingRelated || relatedQuestions.length > 0) && (
                            <div className="flex items-center justify-between">
                              <button
                                onClick={() => setShowRelatedQuestions(!showRelatedQuestions)}
                                className="flex items-center gap-2 text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-widest hover:text-primary transition-colors group"
                              >
                                <Sparkles className={cn("h-3 w-3", isGeneratingRelated ? "animate-spin text-zinc-400" : "text-zinc-500 group-hover:text-zinc-300")} />
                                <span>Related Questions</span>
                                <motion.div
                                  animate={{ rotate: showRelatedQuestions ? 0 : -90 }}
                                  transition={{ duration: 0.2 }}
                                >
                                  <ChevronRight className="h-3 w-3" />
                                </motion.div>
                              </button>

                              {relatedQuestions.length > 0 && !isGeneratingRelated && (
                                <div className="h-[1px] flex-grow bg-border/30 ml-3" />
                              )}
                            </div>
                          )}

                          {/* Content Area */}
                          <AnimatePresence mode="wait">
                            {isGeneratingRelated ? (
                              <motion.div
                                key="loading"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse py-1"
                              >
                                <Loader2 className="h-3 w-3 animate-spin text-zinc-400" />
                                <span>Finding relevant insights...</span>
                              </motion.div>
                            ) : showRelatedQuestions && relatedQuestions.length > 0 && (
                              <motion.div
                                key="questions"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.3, ease: 'easeInOut' }}
                                className="overflow-hidden"
                              >
                                <div className="flex flex-col gap-2.5 pt-1">
                                  {relatedQuestions.map((q: string, qIndex: number) => (
                                    <motion.button
                                      key={qIndex}
                                      initial={{ opacity: 0, x: -10 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      transition={{ delay: qIndex * 0.05 }}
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
                              </motion.div>
                            )}
                          </AnimatePresence>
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
              {isLoading && streamingIds.size === 0 && (
                <div className="flex items-center justify-start">
                  <div className="flex items-center gap-3 px-4 py-3 rounded-2xl rounded-tl-sm bg-gradient-to-br from-zinc-900/80 via-zinc-900/60 to-zinc-950/70 border border-white/[0.06] shadow-lg shadow-black/10">
                    <div className="relative w-7 h-7 flex-shrink-0">
                      <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-primary/40 via-violet-500/30 to-cyan-400/20 animate-spin" style={{ animationDuration: '3s' }} />
                      <div className="absolute inset-[2px] rounded-full bg-zinc-950 flex items-center justify-center">
                        <BrainCircuit className="w-3 h-3 text-primary/80 animate-pulse" />
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-zinc-400">Thinking</span>
                    <div className="flex items-center gap-1">
                      <span className="w-1 h-1 bg-primary/60 rounded-full animate-pulse" />
                      <span className="w-1 h-1 bg-primary/40 rounded-full animate-pulse" style={{ animationDelay: '300ms' }} />
                      <span className="w-1 h-1 bg-primary/20 rounded-full animate-pulse" style={{ animationDelay: '600ms' }} />
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>
        </ScrollArea>
        {isSourceContextLoading && <p role="status" className="px-4 text-xs text-muted-foreground">Restoring source context…</p>}
        <ChatComposer
          input={input}
          setInput={setInput}
          isLoading={isLoading || isSourceContextLoading}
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
        />
      </>
    );
  };

  const handlePinChatSend = useCallback(async (messageToSend?: string) => {
    const content = (messageToSend || pinChatInput).trim();
    if (!content || isPinChatLoading || !activeChatPin) return;

    setPinChatInput('');
    const userMsg = { role: 'user' as const, content };
    const updatedMessages = [...pinChatMessages, userMsg];
    setPinChatMessages(updatedMessages);
    setIsPinChatLoading(true);

    // Build history from all messages so far (pinned Q&A is already in pinChatMessages)
    const history: { role: 'user' | 'assistant'; content: string }[] = updatedMessages.map(m => ({
      role: m.role === 'ai' ? 'assistant' : 'user',
      content: m.content,
    }));

    const { response, error } = await chatAction(
      { question: content, topic: activeChatPin.question?.content?.substring(0, 100) || 'Pinned Message', history, persona: 'Teacher' },
      providerOptions
    );

    setIsPinChatLoading(false);
    const aiContent = error ? `Sorry, I encountered an error: ${error}` : response?.answer || 'No response received.';
    setPinChatMessages(prev => [...prev, { role: 'ai', content: aiContent }]);
  }, [pinChatInput, isPinChatLoading, activeChatPin, pinChatMessages, providerOptions]);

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
    setActiveChatPin(pin);
    setPinChatInput('');
    const initial: { role: 'user' | 'ai'; content: string }[] = [];
    if (userContent) initial.push({ role: 'user', content: userContent });
    if (aiContent) initial.push({ role: 'ai', content: aiContent });
    setPinChatMessages(initial);
    pinChatInitializedRef.current = false;
    setView('pin-chat');
  }, [setActiveChatPin, setPinChatInput, setPinChatMessages, setView]);

  const handleOpenCreateMindmap = useCallback((userContent: string, aiContent: string) => {
    setCreateMindmapUserMessage(userContent);
    setCreateMindmapContent(aiContent);
    setCreateMindmapOpen(true);
  }, [setCreateMindmapUserMessage, setCreateMindmapContent, setCreateMindmapOpen]);

  const renderCanvasPinsView = () => (
    <ChatPinsView
      mode="canvas"
      pins={canvasPinnedMessages}
      unpinConfirmId={unpinConfirmId}
      setUnpinConfirmId={setUnpinConfirmId}
      onUnpin={onCanvasUnpin || (() => {})}
      onOpenPinChat={handleOpenPinChat}
      onCreateMindmap={handleOpenCreateMindmap}
    />
  );

  const renderPinsView = () => {
    const handleUnpinFromAll = async (pinId: string) => {
      // Optimistically remove from local state
      setAllUserPins(prev => prev.filter(p => p.id !== pinId));

      // Find and update the Supabase record that owns this pin
      if (user) {
        try {
          const { data: mapsData } = await supabase
            .from('mindmaps')
            .select('id, pinned_messages')
            .eq('user_id', user.id);
          
          for (const map of mapsData || []) {
            if (Array.isArray(map.pinned_messages) && map.pinned_messages.some((p: any) => p.id === pinId)) {
              const updated = map.pinned_messages.filter((p: any) => p.id !== pinId);
              await supabase
                .from('mindmaps')
                .update({ pinned_messages: updated })
                .eq('id', map.id);
              break;
            }
          }
        } catch (e) {
          console.error('Failed to unpin from all maps:', e);
          toast({ variant: 'destructive', title: 'Unpin failed', description: 'Could not remove the pin.' });
        }
      }

      onAllPinsUnpin?.(pinId);
    };

    return (
      <ChatPinsView
        mode="all"
        pins={allUserPins}
        isLoading={isLoadingPins}
        unpinConfirmId={unpinConfirmId}
        setUnpinConfirmId={setUnpinConfirmId}
        onUnpin={handleUnpinFromAll}
        onOpenPinChat={handleOpenPinChat}
        onCreateMindmap={handleOpenCreateMindmap}
      />
    );
  };

  const renderHistoryView = () => (
    <ChatHistoryView
      sessions={sessions}
      onSelectSession={selectSession}
      onDeleteSession={handleDeleteSession}
    />
  );


  return (
    <>
    <Sheet open={isOpen} onOpenChange={(open) => {
      if (!open) {
        setSavedView(view);
        setLastView(view);
        onClose();
      }
    }}>
      <SheetContent
        ref={sheetRef}
        className={cn("flex flex-col p-0 [&>button]:hidden transition-none chat-panel-sheet-content", styles.sheet)}
        style={{ width: `min(${panelWidth}px, 100vw)`, maxWidth: 'none', minWidth: 0 }}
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
        <div className={cn("flex shrink-0 items-center gap-2 p-2 border-b", styles.header)}>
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
                  <button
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
                  </button>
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
                    {allUserPins.length > 0 && (
                      <span className={cn(
                        'text-[9px] font-black px-1.5 py-0.5 rounded-full',
                        view === 'pins' ? 'bg-amber-500/30 text-amber-300' : 'bg-white/10 text-zinc-500'
                      )}>
                        {allUserPins.length}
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
                        <SheetDescription className="sr-only">
                          Assistant for {topic}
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
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="size-11 sm:hidden" aria-label="More chat actions">
                      <Ellipsis className="size-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" sideOffset={7} className="z-[210] w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger className="min-h-11"><Sparkles /> AI Persona</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="z-[211]">
                        <DropdownMenuRadioGroup value={persona} onValueChange={(id) => {
                          const choice = personas.find((item) => item.id === id);
                          if (choice) setPersona(choice.id);
                        }}>
                          {personas.map(({ id, label }) => (
                            <DropdownMenuRadioItem key={id} value={id} className="min-h-11">{label}</DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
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
                {/* Persona Selector */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className={personas.find(p => p.id === persona)?.color}>
                      {(() => {
                        const p = personas.find(p => p.id === persona);
                        const Icon = p?.icon || Sparkles;
                        return <Icon className="h-5 w-5" />;
                      })()}
                    </Button>
                  </DropdownMenuTrigger>                   <DropdownMenuContent align="end" className="w-[300px] p-2 z-[210]">
                    <div className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1">AI Persona</div>
                    {personas.map((p) => (
                      <DropdownMenuItem
                        key={p.id}
                        onClick={() => setPersona(p.id)}
                        className={cn(
                          "flex flex-col items-start gap-1.5 p-3 cursor-pointer w-full rounded-xl transition-all mb-1 last:mb-0 border",
                          persona === p.id
                            ? "bg-primary/10 border-primary/50 shadow-[0_0_15px_rgba(139,92,246,0.15)]"
                            : "border-transparent hover:bg-white/5 focus:bg-white/5"
                        )}
                      >
                        <div className="flex items-center gap-2 w-full">
                          <p.icon className={cn("h-4 w-4", p.color)} />
                          <span className="font-bold text-[13px]">{p.label}</span>
                        </div>
                        <p className="text-[11px] text-zinc-400 whitespace-normal leading-relaxed text-left">
                          {p.description}
                        </p>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>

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
                        className={cn('relative', (explainTopic !== null || isExplainHistoryOpen) && 'text-primary bg-white/5')}
                      >
                        <CanvasActionIcon.QuickExplain className="h-5 w-5" />
                        {historyExplanations.length > 0 && (
                          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-white">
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
                <Button type="button" variant="ghost" size="icon" className="max-sm:size-11" onClick={() => startNewChat(topic)}>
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
        {isOpen && view === 'chat' && activeSessionId && (messages.length === 0 || selectedAgentId) && <ChatAgentPicker key={(user?.id||'')+':'+activeSessionId+':'+chatAgentTarget(pathname)} token={session?.access_token} pathname={pathname} value={selectedAgentId} disabled={messages.length>0||isStreaming||isSessionLoading||isProcessingFiles} onChange={id=>{if(user?.id)setAgentChoice({sessionId:activeSessionId,userId:user.id,target:chatAgentTarget(pathname),id});}}/>}
        {view === 'chat' ? renderChatView() : view === 'history' ? renderHistoryView() : view === 'pins' ? renderPinsView() : view === 'canvas-pins' ? renderCanvasPinsView() : renderPinChatView()}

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
        if (onMindMapGenerated) {
          return await onMindMapGenerated(mapData);
        }
      }}
    />
  </>
  );
}
