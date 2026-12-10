import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { ChatPanel } from '@/components/chat-panel';
import { MindMap } from '@/components/mind-map';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createMockMindMapData } from '../helpers/test-data';
import type { ChatSession } from '@/types/chat';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getMapSources } from '@/lib/supabase-db';
import { useCanvasSourceFiles } from '@/hooks/use-canvas-source-files';
import { useCanvasChatState } from '@/hooks/use-canvas-chat-state';

// ── Streaming harness state (controlled per test) ────────────────────────────
let mockStreamState = {
  text: '',
  isStreaming: false,
  error: null as string | null,
  reasoning: '',
  toolCalls: [] as { name: string; args: any; result?: any; status: 'calling' | 'completed' }[],
};
const streamUpdateCallbacks = new Set<() => void>();
const setMockStreamState = (patch: Partial<typeof mockStreamState>) => {
  mockStreamState = { ...mockStreamState, ...patch };
  streamUpdateCallbacks.forEach((cb) => cb());
};
const mockStartStream = jest.fn(() => {
  setMockStreamState({
    text: '',
    isStreaming: true,
    error: null,
    reasoning: '',
    toolCalls: [],
  });
});
const mockStopStream = jest.fn();
const mockResetStream = jest.fn();

// Stateful session harness simulating useChatPersistence setSessions behavior
let harnessSessions: ChatSession[] = [];
let harnessActiveSessionId: string | null = null;
let harnessSaveError = false;
const mockRetryFailedSaves = jest.fn();
const sessionUpdateCallbacks = new Set<() => void>();
const mockUpdateSession = jest.fn((sessionId: string, updates: Partial<ChatSession>) => {
  harnessSessions = harnessSessions.map((s) =>
    s.id === sessionId ? { ...s, ...updates, updatedAt: Date.now() } : s
  );
  sessionUpdateCallbacks.forEach((cb) => cb());
});
const mockCreateSession = jest.fn(async (topic: string) => {
  const id = `session-${Date.now()}`;
  const created: ChatSession = {
    id,
    mapId: null,
    mapTitle: topic,
    title: topic,
    messages: [],
    weakTags: [],
    quizHistory: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  harnessSessions = [created, ...harnessSessions];
  harnessActiveSessionId = id;
  sessionUpdateCallbacks.forEach((cb) => cb());
  return id;
});

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    refresh: jest.fn(),
  }),
  usePathname: () => '/canvas',
  useSearchParams: () => ({ get: jest.fn() }),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: (props: any) => {
    const { fill, priority, sizes, unoptimized, ...rest } = props;
    return <span data-testid="mock-next-image" {...rest} />;
  },
}));

jest.mock('next/dynamic', () => () => {
  const DynamicStub = () => null;
  DynamicStub.displayName = 'DynamicStub';
  return DynamicStub;
});

jest.mock('framer-motion', () => {
  const ActualReact = require('react');
  const MotionComponent = ActualReact.forwardRef((props: any, ref: any) => {
    const {
      initial,
      animate,
      exit,
      whileHover,
      whileTap,
      layout,
      layoutId,
      transition,
      variants,
      viewport,
      ...rest
    } = props;
    return ActualReact.createElement('div', { ...rest, ref });
  });
  MotionComponent.displayName = 'MotionComponent';
  return {
    motion: new Proxy({}, { get: () => MotionComponent }),
    AnimatePresence: ({ children }: any) => <>{children}</>,
    useReducedMotion: () => false,
  };
});

jest.mock('lucide-react', () => {
  const iconProxy = new Proxy(
    {},
    {
      get: () => {
        const Icon = (props: any) => {
          const { size, className, ...rest } = props;
          return <svg data-testid="mock-icon" {...rest} />;
        };
        Icon.displayName = 'LucideIcon';
        return Icon;
      },
    }
  );
  return iconProxy;
});

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    toast: jest.fn(() => ({ id: 'toast-1', dismiss: jest.fn(), update: jest.fn() })),
    toasts: [],
    dismiss: jest.fn(),
  }),
}));

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: null,
    supabase: null,
    session: null,
    isUserLoading: false,
    signIn: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(),
    signInWithGoogle: jest.fn(),
    resetPassword: jest.fn(),
    isAdmin: false,
  }),
  useUser: () => ({ user: null, isUserLoading: false }),
}));

jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: {
      provider: 'pollinations',
      apiKey: '',
      pollinationsApiKey: '',
      temperature: 0.7,
      topP: 0.9,
      pollenBalance: null,
    },
    updateConfig: jest.fn(),
    resetConfig: jest.fn(),
    pollenBalance: null,
    isBalanceLoading: false,
    refreshBalance: jest.fn(),
  }),
}));

jest.mock('@/contexts/xp-context', () => ({
  useXP: () => ({
    awardXP: jest.fn().mockResolvedValue({ awarded: false, points: 0, level: 1 }),
  }),
}));

jest.mock('@/hooks/use-render-timing', () => ({
  useRenderTiming: () => {},
  logRenderStats: jest.fn(),
}));

jest.mock('@/hooks/use-local-storage', () => ({
  useLocalStorage: <T,>(_key: string, initialValue: T): [T, (v: T | ((prev: T) => T)) => void] => {
    const [val, setVal] = React.useState<T>(initialValue);
    return [val, setVal];
  },
}));

jest.mock('@/hooks/use-chat-persistence', () => ({
  useChatPersistence: () => {
    const [, forceUpdate] = React.useReducer((c) => c + 1, 0);
    React.useEffect(() => {
      sessionUpdateCallbacks.add(forceUpdate);
      return () => {
        sessionUpdateCallbacks.delete(forceUpdate);
      };
    }, []);
    return {
      sessions: harnessSessions,
      activeSessionId: harnessActiveSessionId,
      setActiveSessionId: (id: string | null) => {
        harnessActiveSessionId = id;
        sessionUpdateCallbacks.forEach((cb) => cb());
      },
      updateSession: mockUpdateSession,
      createSession: mockCreateSession,
      deleteSession: jest.fn(),
      isLoading: false,
      isSyncing: false,
      hasSaveError: harnessSaveError,
      retryFailedSaves: mockRetryFailedSaves,
    };
  },
}));

jest.mock('@/hooks/use-streaming-chat', () => ({
  useStreamingChat: () => {
    const [, forceUpdate] = React.useReducer((c) => c + 1, 0);
    React.useEffect(() => {
      streamUpdateCallbacks.add(forceUpdate);
      return () => {
        streamUpdateCallbacks.delete(forceUpdate);
      };
    }, []);
    return {
      ...mockStreamState,
      startStream: mockStartStream,
      stopStream: mockStopStream,
      reset: mockResetStream,
    };
  },
}));

jest.mock('@/app/actions', () => ({
  chatAction: jest.fn(),
  summarizeChatAction: jest.fn().mockResolvedValue({ summary: null, error: null }),
  generateRelatedQuestionsAction: jest.fn().mockResolvedValue({ data: { questions: [] }, error: null }),
  generateQuizAction: jest.fn(),
  enhanceImagePromptAction: jest.fn(),
  translateMindMapAction: jest.fn(),
  explainNodeAction: jest.fn(),
  explainWithExampleAction: jest.fn(),
  summarizeTopicAction: jest.fn().mockResolvedValue({ summary: 'Test summary', error: null }),
  generateQuizDepthNodesAction: jest.fn(),
  checkPollenBalanceAction: jest.fn(),
  mapToMindMapData: jest.fn(),
}));

jest.mock('@/app/actions/community', () => ({
  categorizeMindMapAction: jest.fn(),
  publishMindMapAction: jest.fn(),
}));

jest.mock('@/lib/supabase-db', () => ({
  getSupabaseClient: () => ({}),
  getMapSources: jest.fn(),
}));

jest.mock('@/lib/serialize', () => ({
  toPlainObject: (obj: any) => obj,
}));

jest.mock('@/lib/tracker', () => ({
  trackNestedExpansion: jest.fn(),
  trackImageGenerated: jest.fn(),
  trackMapCreated: jest.fn(),
}));

jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div data-testid="mock-sheet">{children}</div> : null,
  SheetContent: ({ children, className, ref }: any) => <div className={className} ref={ref}>{children}</div>,
  SheetTitle: ({ children, className }: any) => <h2 className={className}>{children}</h2>,
  SheetDescription: ({ children, className }: any) => <p className={className}>{children}</p>,
  SheetClose: ({ children }: any) => <>{children}</>,
}));

jest.mock('@/components/ui/scroll-area', () => ({
  ScrollArea: ({ children, className }: any) => <div className={className}>{children}</div>,
}));

jest.mock('@/components/chat/markdown-renderer', () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));


jest.mock('@/components/chat/ChatHistoryView', () => ({
  ChatHistoryView: () => null,
}));

jest.mock('@/components/chat/ChatPinsView', () => ({
  ChatPinsView: () => null,
}));

jest.mock('@/components/chat/PinChatView', () => ({
  PinChatView: () => null,
}));

jest.mock('@/components/chat/text-selection-menu', () => ({
  TextSelectionMenu: () => null,
}));

jest.mock('@/components/chat/thought-trace', () => ({
  ThoughtTrace: () => null,
}));

jest.mock('@/components/chat/quiz-card', () => ({
  QuizCard: () => null,
}));

jest.mock('@/components/chat/quiz-result', () => ({
  QuizResultCard: () => null,
}));

jest.mock('jspdf', () => ({
  jsPDF: jest.fn().mockImplementation(() => ({
    addPage: jest.fn(),
    save: jest.fn(),
    setFontSize: jest.fn(),
    text: jest.fn(),
    internal: {
      pageSize: { getHeight: () => 297, getWidth: () => 210 },
      getNumberOfPages: () => 1,
    },
  })),
}));

describe('Explain in Chat render-loop regression', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    Element.prototype.scrollIntoView = jest.fn();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockStreamState = {
      text: '',
      isStreaming: false,
      error: null,
      reasoning: '',
      toolCalls: [],
    };
    harnessSessions = [
      {
        id: 'session-1',
        mapId: 'map-1',
        mapTitle: 'Quantum Physics',
        title: 'Quantum Physics',
        messages: [],
        weakTags: [],
        quizHistory: [],
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];
    harnessActiveSessionId = 'session-1';
    harnessSaveError = false;
    mockRetryFailedSaves.mockClear();
    mockStartStream.mockClear();
    mockStopStream.mockClear();
    mockResetStream.mockClear();
    mockUpdateSession.mockClear();
    mockCreateSession.mockClear();
    streamUpdateCallbacks.clear();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    consoleErrorSpy.mockRestore();
  });

  it('keeps secondary controls reachable from the compact chat menu', () => {
    render(<ChatPanel isOpen onClose={jest.fn()} topic="Quantum Physics" />);
    act(() => { jest.runAllTimers(); });
    const trigger = screen.getByRole('button', { name: 'More chat actions' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByRole('menuitem', { name: 'Export to PDF' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Clear Chat' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Quick Explanations' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Pinned Messages' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chat History' }));
    expect(screen.getByRole('heading', { name: 'Chat History' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to chat' }));
    expect(screen.getByRole('textbox', { name: 'Ask a question' })).toHaveAttribute('id', 'chat-input');
  });

  it('shows the chat save failure and offers a retry', () => {
    harnessSaveError = true;
    render(<ChatPanel isOpen onClose={jest.fn()} topic="Quantum Physics" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Some chat changes couldn’t be saved.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }));
    expect(mockRetryFailedSaves).toHaveBeenCalledTimes(1);
  });

  it('sends the saved PDF text on the first file-aware chat request after a fresh mount', async () => {
    const saved = createMockMindMapData({ id: 'map-1', userId: 'owner', sourceFileType: 'pdf' });
    const db = {} as SupabaseClient;
    const original = 'data:application/pdf;base64,JVBERi0xLjQK';
    const text = 'Private extracted PDF paragraph from the saved attachment.';
    let finish!: (rows: Awaited<ReturnType<typeof getMapSources>>) => void;
    jest.mocked(getMapSources).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));

    function ReloadedPdfChat() {
      const source = useCanvasSourceFiles(saved, db, 'owner');
      const chat = useCanvasChatState(saved.id, Boolean(source.sourceFileContent));
      return <ChatPanel isOpen onClose={jest.fn()} topic={saved.topic} mindMapData={saved}
        initialMessage="Explain the document"
        usePdfContext={chat.useFileAwareContext}
        sourceFileContent={source.sourceFileContent}
        sourceFileType="pdf"
        isSourceContextLoading={source.isSourceContextLoading}
      />;
    }

    render(<TooltipProvider><ReloadedPdfChat /></TooltipProvider>);
    expect(mockStartStream).not.toHaveBeenCalled();
    await act(async () => finish([{
      canvas_slot: 'primary', source_type: 'pdf', raw_content: original,
      metadata: { hasPdf: true, extractedText: text },
    }]));
    expect(mockStartStream).toHaveBeenCalledWith(expect.objectContaining({
      question: 'Explain the document',
      usePdfContext: true,
      attachments: [expect.objectContaining({ type: 'pdf', content: text })],
    }));
    expect(JSON.stringify(mockStartStream.mock.calls)).not.toContain(original);
  });

  it('keeps a manually selected chat when another session appears in history', () => {
    const other = { ...harnessSessions[0], id: 'session-2', mapId: 'map-2', title: 'Another chat' };
    harnessSessions = [...harnessSessions, other];
    render(<ChatPanel isOpen onClose={jest.fn()} sessionId="map-1" topic="Quantum Physics" />);
    act(() => { jest.runOnlyPendingTimers(); });
    act(() => {
      harnessActiveSessionId = other.id;
      harnessSessions = [...harnessSessions, { ...other, id: 'session-3' }];
      sessionUpdateCallbacks.forEach(callback => callback());
    });
    act(() => { jest.runOnlyPendingTimers(); });
    expect(harnessActiveSessionId).toBe(other.id);
  });

  it('fits the sheet above a resized visual viewport only while composing', () => {
    const viewport = Object.assign(new EventTarget(), { scale: 1, height: 690, offsetTop: 0 });
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    try {
      render(<ChatPanel isOpen onClose={jest.fn()} topic="Quantum Physics" />);
      const input = screen.getByRole('textbox', { name: 'Ask a question' });
      const sheet = input.closest<HTMLElement>('.chat-panel-sheet-content')!;
      act(() => input.focus());
      viewport.height = 365;
      viewport.offsetTop = 8;
      act(() => viewport.dispatchEvent(new Event('resize')));
      expect(sheet.style.getPropertyValue('--chat-keyboard-height')).toBe('365px');
      expect(sheet.style.getPropertyValue('--chat-keyboard-offset')).toBe('8px');
      act(() => screen.getByRole('button', { name: 'More chat actions' }).focus());
      expect(sheet.style.getPropertyValue('--chat-keyboard-height')).toBe('');
    } finally {
      if (original) Object.defineProperty(window, 'visualViewport', original);
      else Reflect.deleteProperty(window, 'visualViewport');
    }
  });

  it('defaults to Quick and sends the selected length without changing the question', () => {
    render(<ChatPanel isOpen onClose={jest.fn()} topic="Quantum Physics" />);
    act(() => { jest.runAllTimers(); });
    expect(screen.getByRole('button', { name: 'Answer length: Quick' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument();
    const selectLength = (current: string, next: string) => {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Answer length: ' + current }), { key: 'Enter' });
      fireEvent.click(screen.getByRole('menuitemradio', { name: new RegExp('^' + next) }));
      expect(screen.getByRole('button', { name: 'Answer length: ' + next })).toBeInTheDocument();
    };
    const input = screen.getByPlaceholderText('Ask a question...');
    const send = (question: string) => {
      fireEvent.change(input, { target: { value: question } });
      fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
      act(() => setMockStreamState({ text: 'Fixture answer.', isStreaming: false }));
    };
    send('What is an eclipse?');
    expect(mockStartStream).toHaveBeenLastCalledWith(expect.objectContaining({ question: 'What is an eclipse?', answerLength: 'quick' }));
    selectLength('Quick', 'Standard');
    send('Describe the main kinds.');
    expect(mockStartStream).toHaveBeenLastCalledWith(expect.objectContaining({ question: 'Describe the main kinds.', answerLength: 'standard' }));
    selectLength('Standard', 'Deep Dive');
    send('How do they happen?');
    expect(mockStartStream).toHaveBeenLastCalledWith(expect.objectContaining({ question: 'How do they happen?', answerLength: 'deep' }));
  });

  it('completes Explain in Chat streaming without Maximum update depth exceeded even with an inline onLatestResponse callback', () => {
    const onLatestResponseSpy = jest.fn();

    function ParentHarness() {
      const [resonanceNodes, setResonanceNodes] = React.useState<string[]>([]);
      const [, setTicks] = React.useState(0);

      return (
        <div>
          <span data-testid="resonance-count">{resonanceNodes.length}</span>
          <ChatPanel
            isOpen={true}
            onClose={jest.fn()}
            topic="Quantum Physics"
            initialMessage="Explain Quantum Tunneling"
            initialMode="chat"
            onLatestResponse={(answer) => {
              onLatestResponseSpy(answer);
              setResonanceNodes(['Quantum Tunneling']);
              setTicks((t) => t + 1);
            }}
          />
        </div>
      );
    }

    render(<ParentHarness />);

    // Auto-send initial Explain in Chat message -> startStream flips isStreaming = true
    act(() => {
      jest.runAllTimers();
    });
    expect(mockStartStream).toHaveBeenCalledTimes(1);
    expect(onLatestResponseSpy).not.toHaveBeenCalled();

    // Phase 1: AI is thinking/responding (streaming chunks)
    act(() => {
      setMockStreamState({
        isStreaming: true,
        text: 'Quantum tunneling allows particles',
      });
    });

    act(() => {
      setMockStreamState({
        isStreaming: true,
        text: 'Quantum tunneling allows particles to pass through [[Energy Barriers]].',
      });
    });
    expect(onLatestResponseSpy).not.toHaveBeenCalled();

    // Phase 2: Stream finishes (isStreaming -> false)
    act(() => {
      setMockStreamState({
        isStreaming: false,
        text: 'Quantum tunneling allows particles to pass through [[Energy Barriers]].',
      });
    });

    act(() => {
      jest.runAllTimers();
    });

    // Must trigger completion callback once with final text — never loop on sessions/onLatestResponse updates
    expect(onLatestResponseSpy).toHaveBeenCalledTimes(1);
    expect(onLatestResponseSpy).toHaveBeenCalledWith(
      'Quantum tunneling allows particles to pass through [[Energy Barriers]].'
    );
    expect(screen.getByTestId('resonance-count')).toHaveTextContent('1');

    const errorCalls = consoleErrorSpy.mock.calls.map((c) => c.join(' '));
    expect(errorCalls.some((msg) => msg.includes('Maximum update depth exceeded'))).toBe(false);
  });


  it('shows only the Q&A question while passing answer length and scope to the model', () => {
    const question = 'Why does tunneling happen?';
    const modelPrompt = 'Give a detailed answer about the selected concept. ' + question;
    render(<ChatPanel isOpen onClose={jest.fn()} topic="Quantum Physics" initialMessage={{ content: question, modelPrompt }} initialMode="chat" />);
    act(() => { jest.runAllTimers(); });
    expect(screen.getByText(question, { exact: true })).toBeInTheDocument();
    expect(screen.queryByText(modelPrompt, { exact: true })).not.toBeInTheDocument();
    expect(mockStartStream).toHaveBeenCalledWith(expect.objectContaining({ question: modelPrompt, answerLength: undefined }));
    const userTurn = harnessSessions.find(s => s.id === 'session-1')?.messages.find(message => message.role === 'user');
    expect(userTurn).toMatchObject({ content: question, modelPrompt });
  });

  it('handles stream errors during Explain in Chat once without re-entering a render loop', () => {
    const onLatestResponseSpy = jest.fn();

    render(
      <ChatPanel
        isOpen={true}
        onClose={jest.fn()}
        topic="Quantum Physics"
        initialMessage="Explain Wave-Particle Duality"
        initialMode="chat"
        onLatestResponse={onLatestResponseSpy}
      />
    );

    act(() => {
      jest.runAllTimers();
    });
    expect(mockStartStream).toHaveBeenCalledTimes(1);
    expect(onLatestResponseSpy).not.toHaveBeenCalled();
    const updateCallsBeforeError = mockUpdateSession.mock.calls.length;

    act(() => {
      setMockStreamState({
        isStreaming: false,
        error: 'Network timeout',
      });
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(onLatestResponseSpy).not.toHaveBeenCalled();
    expect(mockUpdateSession.mock.calls.length).toBe(updateCallsBeforeError + 1);
    const latestSession = harnessSessions.find((s) => s.id === 'session-1');
    const lastMessage = latestSession?.messages[latestSession.messages.length - 1];
    expect(lastMessage?.role).toBe('ai');
    expect(lastMessage?.content).toContain('something went wrong');
    const errorCalls = consoleErrorSpy.mock.calls.map((c) => c.join(' '));
    expect(errorCalls.some((msg) => msg.includes('Maximum update depth exceeded'))).toBe(false);
  });

  it('renders MindMap with real TooltipProvider + MindMapToolbar + Button across parent re-renders and Expand/Collapse All without loop errors', () => {
    const data = createMockMindMapData();
    const onExplainInChat = jest.fn();
    const onSaveMap = jest.fn();
    const onGenerateNewMap = jest.fn();
    const onStartQuiz = jest.fn();
    const onAIPersonaChange = jest.fn();
    const onRegenerate = jest.fn();

    function CanvasLikeWrapper({ resonance }: { resonance: string[] }) {
      return (
        <TooltipProvider delayDuration={300}>
          <MindMap
            data={data}
            isSaved={true}
            onSaveMap={onSaveMap}
            onExplainInChat={onExplainInChat}
            onGenerateNewMap={onGenerateNewMap}
            onStartQuiz={onStartQuiz}
            generatingNode={null}
            selectedLanguage="en"
            onAIPersonaChange={onAIPersonaChange}
            aiPersona="Teacher"
            onRegenerate={onRegenerate}
            isRegenerating={false}
            canRegenerate={true}
            status="idle"
            resonanceNodes={resonance}
          />
        </TooltipProvider>
      );
    }

    const { rerender } = render(<CanvasLikeWrapper resonance={[]} />);

    // Simulate repeated parent updates while AI chat streams/completes
    for (let i = 0; i < 15; i++) {
      rerender(<CanvasLikeWrapper resonance={i % 2 === 0 ? ['Node A'] : []} />);
    }

    // Verify toolbar Expand All / Collapse All buttons remain functional with real Tooltip + Button
    const expandBtn = screen.getByRole('button', { name: 'Expand All' });
    fireEvent.click(expandBtn);
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();

    const errorCalls = consoleErrorSpy.mock.calls.map((c) => c.join(' '));
    expect(errorCalls.some((msg) => msg.includes('Maximum update depth exceeded'))).toBe(false);
  });
});
