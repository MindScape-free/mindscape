/**
 * Home page hero smoke test — locks in behaviors that were previously broken:
 *
 *   1. Topic input is wired to `setTopic` (typing updates the controlled value)
 *      — previously it referenced an undefined `handleTopicChange`.
 *   2. Multi-source mode renders `SourcePillList` with the active sources
 *      — previously `SourcePillList` was used but never imported.
 *   3. Depth defaults to 'auto', and auto-depth resolution calls
 *      `resolveDepthWithConfidence(topic)` before navigating to /canvas
 *      — previously that function was used but never imported.
 */

import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import HomeClient from '@/app/HomeClient';
import { safeSetItem } from '@/lib/storage';
import { parsePdfContent } from '@/lib/pdf-processor';
import { stagePdfUpload } from '@/lib/pdf-upload-draft';

// ── Shared mock state (jest.mock factories may only close over vars prefixed 'mock') ──

const mockPush = jest.fn();
const mockPreferenceRead = jest.fn().mockResolvedValue({ data: null, error: null });
const mockSupabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mockPreferenceRead }) }) }) };
let mockUser: { id: string } | null = { id: 'user-1' };
const mockToast = jest.fn();
const mockSources: any[] = [];
const mockAddSource = jest.fn();
const mockResolveDepth = jest.fn().mockReturnValue({
  depth: 'deep',
  confidence: 85,
  reasons: ['test fixture'],
  suggestedItems: { min: 10, max: 20, label: 'Deep' },
});

// ── next/navigation (overrides the jest.setup global mock with a shared push) ──

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    refresh: jest.fn(),
  }),
  useSearchParams: () => ({ get: jest.fn() }),
  usePathname: () => '/',
}));

// ── Contexts / hooks HomeClient depends on ─────────────────────────────────

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    toast: mockToast,
    toasts: [],
    dismiss: jest.fn(),
  }),
}));

jest.mock('@/lib/auth-context', () => ({
  useUser: () => ({ user: mockUser, isUserLoading: false }),
  useAuth: () => ({ user: mockUser, supabase: mockSupabase, isUserLoading: false }),
}));

jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: {
      provider: 'pollinations',
      pollinationsApiKey: 'test-key', // makes isSetupComplete true for submit tests
      openrouterApiKey: '',
      nvidiaApiKey: '',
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

jest.mock('@/lib/supabase-db', () => ({
  getSupabaseClient: () => ({}),
}));

jest.mock('@/lib/tracker', () => ({
  trackGenerationStart: jest.fn(),
  analytics: {
    trackLandingPageViewed: jest.fn(),
  },
}));

jest.mock('@/lib/storage', () => ({
  safeSetItem: jest.fn(),
}));

jest.mock('@/lib/pdf-processor', () => ({
  parsePdfContent: jest.fn(),
}));

jest.mock('@/lib/pdf-upload-draft', () => ({
  stagePdfUpload: jest.fn(),
  removePdfUpload: jest.fn(),
}));

jest.mock('@/lib/image-processor', () => ({
  resizeImage: jest.fn(),
}));

// Auto-depth resolution — return a fixed suggestion so we can assert the call
jest.mock('@/lib/depth-analysis', () => ({
  resolveDepthWithConfidence: (...args: any[]) => mockResolveDepth(...args),
}));

// ── useMultiSource — controlled source list (SourcePillList reads `sources`) ──

jest.mock('@/hooks/use-multi-source', () => ({
  useMultiSource: () => ({
    sources: mockSources,
    addSource: mockAddSource,
    addFile: jest.fn(),
    removeSource: jest.fn(),
    clearSources: jest.fn(),
    isProcessing: false,
    canGenerate: mockSources.filter((s: any) => s.status === 'ready').length >= 1,
    contextUsage: 0,
  }),
}));

// ── Child components (mock to keep the hero focused) ───────────────────────

// SourcePillList is NOT mocked — we assert the real component renders the sources.
jest.mock('@/components/ui/select', () => {
  const React = require('react');
  const SelectCtx = (React.createContext as any)({
    value: undefined,
    onValueChange: () => {},
  });
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <SelectCtx.Provider value={{ value, onValueChange }}>{children}</SelectCtx.Provider>
    ),
    SelectTrigger: ({ children }: any) => <button type="button">{children}</button>,
    SelectContent: ({ children }: any) => <div>{children}</div>,
    SelectItem: ({ value, children }: any) => {
      const ctx = React.useContext(SelectCtx);
      return (
        <div
          role="option"
          aria-selected={ctx.value === value}
          onClick={() => ctx.onValueChange(value)}
        >
          {children}
        </div>
      );
    },
  };
});

jest.mock('@/components/ui/button', () => ({
  Button: ({ children, ...props }: any) => <button type="button" {...props}>{children}</button>,
}));

jest.mock('@/components/ui/badge', () => ({
  Badge: ({ children }: any) => <span>{children}</span>,
}));

jest.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: any) => <>{children}</>,
  DropdownMenuContent: ({ children }: any) => <>{children}</>,
  DropdownMenuItem: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
  DropdownMenuTrigger: ({ children }: any) => <>{children}</>,
}));

jest.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: any) => <>{children}</>,
  Tooltip: ({ children }: any) => <>{children}</>,
  TooltipTrigger: ({ children }: any) => <>{children}</>,
  TooltipContent: () => null,
}));

jest.mock('@/components/onboarding-wizard', () => ({
  OnboardingWizard: () => <div data-testid="onboarding-wizard" />,
  TRIGGER_ONBOARDING_EVENT: 'mindscape:onboarding',
}));

jest.mock('@/components/error-boundary', () => ({
  ErrorBoundary: ({ children }: any) => <>{children}</>,
}));

jest.mock('@/components/home/section-container', () => ({
  SectionContainer: ({ children }: any) => <section>{children}</section>,
}));

jest.mock('@/components/home/process-step', () => ({
  ProcessStep: () => <div data-testid="process-step" />,
}));

jest.mock('@/components/home/quick-start-grid', () => ({
  QuickStartGrid: () => <div data-testid="quick-start" />,
}));

jest.mock('@/components/home/recent-maps', () => ({
  RecentMaps: () => <div data-testid="recent-maps" />,
}));

jest.mock('@/components/home/stats-counter', () => ({
  StatsCounter: () => <div data-testid="stats-counter" />,
}));

jest.mock('@/components/home/source-type-cards', () => ({
  SourceTypeCards: () => <div data-testid="source-type-cards" />,
}));

jest.mock('@/components/home/faq-section', () => ({
  FAQSection: () => <div data-testid="faq" />,
}));

// ── Heavy deps ─────────────────────────────────────────────────────────────

jest.mock('framer-motion', () => {
  const ActualReact = require('react');
  // IMPORTANT: create the component ONCE and return the same identity from the
  // Proxy. A fresh forwardRef per render would make React see a different
  // element.type each render, unmounting/remounting the motion.div subtree on
  // every re-render — which detaches DOM node references captured earlier in
  // a test (causing keyDown on a stale node to silently no-op).
  const MotionComponent = ActualReact.forwardRef((props: any, ref: any) => {
    const { initial, animate, exit, whileHover, whileTap, layout, layoutId, transition, variants, viewport, ...rest } = props;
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
  const iconProxy = new Proxy({}, {
    get: () => {
      const Icon = (props: any) => {
        const { size, className, ...rest } = props;
        return <svg data-testid="mock-icon" {...rest} />;
      };
      Icon.displayName = 'LucideIcon';
      return Icon;
    },
  });
  return iconProxy;
});

jest.mock('next/dynamic', () => {
  return () => {
    // ChatPanel receives isOpen/onClose/topic — don't leak them onto the DOM
    const LazyComp = ({ isOpen: _isOpen, onClose: _onClose, topic: _topic, ...rest }: any) => (
      <div data-testid="chat-panel" {...rest} />
    );
    LazyComp.displayName = 'LazyDynamic';
    return LazyComp;
  };
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('HomeClient hero — fixed behaviors', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockToast.mockClear();
    mockResolveDepth.mockClear();
    mockAddSource.mockReset();
    jest.mocked(safeSetItem).mockReset().mockReturnValue({ success: true } as ReturnType<typeof safeSetItem>);
    mockSources.length = 0;
  });

  it('renders the topic input and the depth selector defaults to Auto', () => {
    render(<HomeClient />);
    expect(screen.getByLabelText('Enter a topic, PDF, or URL')).toHaveAttribute('placeholder', 'Try: Why do stars explode?');
    // Stronger than getAllByText('Auto'): the depth TRIGGER renders the label
    // resolved from `depth` state (DEPTHS.find(d => d.id === depth)?.label), so
    // it shows 'Auto' only when depth is actually wired to the 'auto' option.
    // The SelectItem list renders every option unconditionally, so matching
    // that text alone could never prove the wiring.
    expect(screen.getByRole('button', { name: 'Auto' })).toBeInTheDocument();
  });

  it('selecting a depth option updates the selector (onValueChange wiring)', () => {
    render(<HomeClient />);

    // Click the 'Detailed' option in the depth Select — routes through the
    // Select's onValueChange into setDepth.
    fireEvent.click(screen.getByRole('option', { name: 'Detailed' }));

    // Trigger label re-resolves from the new depth state — proves the
    // Select → setDepth → label pipeline is wired end-to-end, and the default
    // 'Auto' trigger is gone (queryByRole: getByRole throws when absent).
    expect(screen.getByRole('button', { name: 'Detailed' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Auto' })).not.toBeInTheDocument();

    // Non-auto depth skips resolveDepthWithConfidence and navigates with the
    // selected depth — end-to-end proof the selector is wired to generation.
    const input = screen.getByLabelText('Enter a topic, PDF, or URL');
    fireEvent.change(input, { target: { value: 'quantum computing' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockResolveDepth).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('depth=detailed'));
  });

  it('typing in the topic input updates the controlled value (setTopic wiring)', () => {
    render(<HomeClient />);
    const input = screen.getByLabelText('Enter a topic, PDF, or URL');
    fireEvent.change(input, { target: { value: 'quantum computing' } });
    expect(input).toHaveValue('quantum computing');
  });

  it('multi-source mode renders the real SourcePillList with the active sources', () => {
    mockSources.push({
      id: 's1',
      type: 'pdf',
      label: 'My PDF',
      rawValue: 'file.pdf',
      content: 'contents',
      status: 'ready',
    });

    render(<HomeClient />);

    // Switch to multi-source mode
    fireEvent.click(screen.getByText('Combine Sources'));

    expect(screen.getByLabelText('Add a topic, URL, YouTube link, or note')).toHaveAttribute('placeholder', 'Start with a topic or paste a link');

    // Real SourcePillList renders the source count + label pill
    expect(screen.getByText('1 source added')).toBeInTheDocument();
    expect(screen.getByText('My PDF')).toBeInTheDocument();
  });

  it('auto depth resolves via resolveDepthWithConfidence and navigates with the resolved depth', () => {
    render(<HomeClient />);

    const input = screen.getByLabelText('Enter a topic, PDF, or URL');
    fireEvent.change(input, { target: { value: 'quantum computing' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(mockResolveDepth).toHaveBeenCalledWith('quantum computing');
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('depth=detailed'));
  });


  it('keeps Create Map and Combine Sources and does not offer Compare', () => {
    render(<HomeClient />);
    expect(screen.getByRole('tab', { name: 'Create Map' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Combine Sources' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Compare Topics' })).not.toBeInTheDocument();
  });

  it('generates from a topic directly in Combine Sources without requiring Add', () => {
    render(<HomeClient />);
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    fireEvent.change(screen.getByLabelText('Add a topic, URL, YouTube link, or note'), { target: { value: 'How stars form' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate mind map' }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('topic=How%20stars%20form'));
    expect(mockAddSource).not.toHaveBeenCalled();
  });

  it('generates from a pasted link in Combine Sources through the existing single-link route', () => {
    render(<HomeClient />);
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    fireEvent.change(screen.getByLabelText('Add a topic, URL, YouTube link, or note'), { target: { value: 'https://example.org/article' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate mind map' }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('sessionId=web-'));
    expect(mockAddSource).not.toHaveBeenCalled();
  });

  it('accepts one attached source, using its actual content without a stale Home topic', () => {
    mockSources.push({ id: '1', type: 'pdf', label: 'Study PDF', status: 'ready', content: 'PDF text' });
    render(<HomeClient />);
    fireEvent.change(screen.getByLabelText('Enter a topic, PDF, or URL'), { target: { value: 'Unrelated' } });
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate mind map' }));
    expect(safeSetItem).toHaveBeenCalledWith(expect.stringContaining('session-content-multi-'), { file: expect.stringContaining('PDF text'), text: '' });
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('depth=balanced'));
  });

  it('includes all ready sources and an unadded draft', async () => {
    mockSources.push(
      { id: '1', type: 'pdf', label: 'Study PDF', status: 'ready', content: 'PDF text' },
      { id: '2', type: 'website', label: 'Reference', status: 'ready', content: 'Article text' },
    );
    mockAddSource.mockResolvedValue({ id: '3', type: 'text', label: 'Note', status: 'ready', content: 'My notes' });
    render(<HomeClient />);
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    fireEvent.change(screen.getByLabelText('Add a topic, URL, YouTube link, or note'), { target: { value: 'My notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate mind map' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('depth=detailed')));
    const storage = jest.mocked(safeSetItem).mock.calls.find(([key]) => key.startsWith('session-content-multi-'));
    const sent = storage?.[1] as { file: string };
    expect(sent.file).toContain('PDF text');
    expect(sent.file).toContain('Article text');
    expect(sent.file).toContain('My notes');
  });

  it.each(['loading', 'error'])('does not silently omit a %s source', status => {
    mockSources.push(
      { id: '1', type: 'pdf', label: 'Study PDF', status: 'ready', content: 'PDF text' },
      { id: '2', type: 'website', label: 'Reference', status, content: '' },
    );
    render(<HomeClient />);
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    expect(screen.getByRole('button', { name: 'Generate mind map' })).toBeDisabled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps the user on Home with a helpful error if the source cannot be stored', () => {
    jest.mocked(safeSetItem).mockReturnValueOnce({ success: false } as ReturnType<typeof safeSetItem>);
    mockSources.push({ id: '1', type: 'pdf', label: 'Study PDF', status: 'ready', content: 'PDF text' });
    render(<HomeClient />);
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate mind map' }));
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not prepare this map' }));
    expect(mockPush).not.toHaveBeenCalled();
  });
});

it('rotates an example in each Home mode without entering a value', () => {
  jest.useFakeTimers();
  try {
    render(<HomeClient />);
    act(() => jest.advanceTimersByTime(5400));
    expect(screen.getByText('How do bees find flowers?')).toBeInTheDocument();
    expect(screen.getByLabelText('Enter a topic, PDF, or URL')).toHaveValue('');

    fireEvent.click(screen.getByText('Combine Sources'));
    act(() => jest.advanceTimersByTime(5400));
    expect(screen.getByText('Try: How do stars form?')).toBeInTheDocument();
    expect(screen.getByLabelText('Add a topic, URL, YouTube link, or note')).toHaveValue('');
  } finally {
    jest.useRealTimers();
  }
});

it('shows guests the account requirement before they enter combined sources', () => {
  mockUser = null;
  try {
    render(<HomeClient />);
    expect(screen.getByRole('link', { name: 'Explore MindScape in Canvas' })).toHaveAttribute('href', '/canvas?tour=mindscape');
    fireEvent.click(screen.getByRole('tab', { name: 'Combine Sources' }));
    expect(screen.queryByLabelText('Add a topic, URL, YouTube link, or note')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to combine sources' })).toHaveAttribute('href', '/login?redirect=%2F%3Fmode%3Dmulti');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Create Map' }));
    expect(screen.getByLabelText('Enter a topic, PDF, or URL')).toBeInTheDocument();
  } finally {
    mockUser = { id: 'user-1' };
  }
});

it('uses the account depth on Home and applies a one-off choice to a pasted link', async () => {
  mockPush.mockClear();
  mockResolveDepth.mockClear();
  mockPreferenceRead.mockClear();
  mockPreferenceRead.mockResolvedValueOnce({ data: { preferences: { default_depth: 'balanced' } }, error: null });
  render(<HomeClient />);
  await screen.findByRole('button', { name: 'Balanced' });
  fireEvent.click(screen.getByRole('option', { name: 'Quick' }));
  const input = document.getElementById('hero-topic-input') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'https://example.org/article' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('depth=quick'));
  expect(mockResolveDepth).not.toHaveBeenCalled();
  expect(mockPreferenceRead).toHaveBeenCalledTimes(1);
});

it('starts map creation with the saved AI persona and output language', async () => {
  mockPush.mockClear();
  mockPreferenceRead.mockResolvedValueOnce({ data: { preferences: { default_ai_persona: 'Cognitive Sage', default_depth: 'quick', preferred_language: 'hi' } }, error: null });
  render(<HomeClient />);
  await screen.findByRole('button', { name: 'Cognitive Sage' });
  const input = document.getElementById('hero-topic-input') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'How stars form' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('lang=hi&depth=quick&persona=sage'));
});

it('supports keyboard navigation between creation modes and ties the active tab to its panel', () => {
  render(<HomeClient />);
  const single = screen.getByRole('tab', { name: 'Create Map' });
  const multi = screen.getByRole('tab', { name: 'Combine Sources' });
  expect(single).toHaveAttribute('tabindex', '0');
  expect(multi).toHaveAttribute('tabindex', '-1');
  single.focus();
  fireEvent.keyDown(single, { key: 'ArrowRight' });
  expect(multi).toHaveFocus();
  expect(multi).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tabpanel', { name: 'Combine Sources' })).toHaveAttribute('id', multi.getAttribute('aria-controls'));
  fireEvent.keyDown(multi, { key: 'Home' });
  expect(single).toHaveFocus();
  expect(single).toHaveAttribute('aria-selected', 'true');
});

it('lets signed-in learners toggle phone settings without resetting their input', async () => {
  mockUser = { id: 'user-1' };
  await act(async () => { render(<HomeClient />); });
  const settings = screen.getByRole('button', { name: 'Map settings' });
  const input = screen.getByLabelText('Enter a topic, PDF, or URL');
  const provider = screen.getByRole('button', { name: /^Active AI provider:/ });
  expect(provider.parentElement).toContainElement(settings);
  expect(provider.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  fireEvent.change(input, { target: { value: 'How planets form' } });
  expect(settings).toHaveAttribute('aria-expanded', 'false');
  const options = document.getElementById(settings.getAttribute('aria-controls')!);
  expect(options).toHaveClass('!hidden');
  fireEvent.click(settings);
  expect(settings).toHaveAttribute('aria-expanded', 'true');
  expect(options).not.toHaveClass('!hidden');
  expect(options?.querySelectorAll('button')).toHaveLength(3);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(settings).toHaveAttribute('aria-expanded', 'false');
  expect(input).toHaveValue('How planets form');
});


describe('Create Map input and source validation', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockToast.mockClear();
    jest.mocked(safeSetItem).mockReset().mockReturnValue({ success: true });
    mockSources.length = 0;
  });
  it('does not submit a whitespace-only topic in Create Map', () => {
    mockUser = { id: 'user-1' };
    render(<HomeClient />);
    const input = screen.getByLabelText('Enter a topic, PDF, or URL');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Generate Mind Map' })).toBeDisabled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('stages the original PDF separately from the extracted text used for generation', async () => {
    mockUser = { id: 'user-1' };
    const pdf = new File(['%PDF-1.4'], 'source.pdf', { type: 'application/pdf' });
    Object.defineProperty(pdf, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
    jest.mocked(parsePdfContent).mockResolvedValueOnce({ content: 'Extracted text', pageCount: 1 });
    jest.mocked(stagePdfUpload).mockResolvedValueOnce(undefined);
    render(<HomeClient />);

    fireEvent.change(screen.getByLabelText('Upload file for mind map'), { target: { files: [pdf] } });
    await screen.findByText('source.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Generate Mind Map' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/canvas?sessionId=vision-')));

    const sessionId = new URL(mockPush.mock.calls[0][0], 'https://example.test').searchParams.get('sessionId');
    expect(stagePdfUpload).toHaveBeenCalledWith(sessionId, pdf);
    expect(safeSetItem).toHaveBeenCalledWith(`session-content-${sessionId}`, {
      file: 'Extracted text', text: '', originalFile: undefined, pdfDraft: true,
    });
  });

  it('routes a website with a long domain ending through the same source detector in both modes', () => {
    mockUser = { id: 'user-1' };
    render(<HomeClient />);
    fireEvent.change(screen.getByLabelText('Enter a topic, PDF, or URL'), { target: { value: 'example.technology/notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Mind Map' }));
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/canvas?sessionId=web-'));
  });

  it('keeps a Create Map website on Home when the source cannot be stored', () => {
    mockUser = { id: 'user-1' };
    jest.mocked(safeSetItem).mockReturnValueOnce({ success: false });
    render(<HomeClient />);
    fireEvent.change(screen.getByLabelText('Enter a topic, PDF, or URL'), { target: { value: 'https://example.org/lesson' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Mind Map' }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not prepare this map' }));
  });
});
