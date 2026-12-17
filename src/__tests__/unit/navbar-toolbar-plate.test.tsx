import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Navbar } from '@/components/navbar';
import { MindMapToolbar } from '@/components/mind-map/mind-map-toolbar';
import { MindMap } from '@/components/mind-map';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createMockMindMapData } from '../helpers/test-data';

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

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: (props: any) => {
    const { fill, priority, sizes, ...rest } = props;
    return <span data-testid="mock-next-image" {...rest} />;
  },
}));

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
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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

jest.mock('@/contexts/notification-context', () => ({
  useNotifications: () => ({
    notifications: [],
    unreadCount: 0,
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    clearNotifications: jest.fn(),
  }),
}));

jest.mock('@/contexts/activity-context', () => ({
  useActivity: () => ({
    status: 'idle',
    activeTaskName: null,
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

jest.mock('@/app/actions', () => ({
  enhanceImagePromptAction: jest.fn(),
  translateMindMapAction: jest.fn(),
  explainNodeAction: jest.fn(),
  explainWithExampleAction: jest.fn(),
  summarizeTopicAction: jest.fn().mockResolvedValue({ summary: 'Test summary', error: null }),
  generateRelatedQuestionsAction: jest.fn(),
  generateQuizDepthNodesAction: jest.fn(),
  checkPollenBalanceAction: jest.fn(),
  mapToMindMapData: jest.fn(),
}));

jest.mock('@/app/actions/community', () => ({
  categorizeMindMapAction: jest.fn(),
  publishMindMapAction: jest.fn(),
}));

jest.mock('@/lib/tracker', () => ({
  trackNestedExpansion: jest.fn(),
  trackImageGenerated: jest.fn(),
  trackMapCreated: jest.fn(),
}));

jest.mock('jspdf', () => ({
  jsPDF: jest.fn().mockImplementation(() => ({
    addPage: jest.fn(),
    save: jest.fn(),
    setFontSize: jest.fn(),
    text: jest.fn(),
    internal: {
      pageSize: { getHeight: () => 297, getWidth: () => 210 },
    },
  })),
}));

jest.mock('katex', () => ({
  __esModule: true,
  default: { renderToString: jest.fn((s: string) => s) },
}));

describe('Navbar & Toolbar Heavy-Frosted Neural Glass Plate Rework', () => {
  it('defines cohesive heavy-frosted obsidian plate tokens in globals.css without low-opacity bleed-through', () => {
    const globalsCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );

    const plateRuleMatch = globalsCss.match(
      /\.neural-glass,\s*\.glassmorphism,\s*\.neumorphic-glass,\s*\.soft-glass-card,\s*\.glass-panel,\s*\.clay-navbar\s*\{([\s\S]*?)\}/
    );
    expect(plateRuleMatch).not.toBeNull();
    const plateBody = plateRuleMatch![1];

    expect(plateBody).toContain('rgba(13, 16, 28, 0.94)');
    expect(plateBody).toContain('rgba(8, 10, 19, 0.96)');
    expect(plateBody).toContain('blur(28px) saturate(160%)');
    expect(plateBody).toContain('rgba(255, 255, 255, 0.11)');

    // Ensure old translucent plate alphas were removed from floating plates
    expect(plateBody).not.toContain('0.72');
    expect(plateBody).not.toContain('0.76');
    expect(plateBody).not.toContain('0.78');

    // Verify popover plate opacity was bumped as well
    const popoverMatch = globalsCss.match(/\.clay-popover\s*\{([\s\S]*?)\}/);
    expect(popoverMatch).not.toBeNull();
    expect(popoverMatch![1]).toContain('rgba(15, 19, 32, 0.95)');
    expect(popoverMatch![1]).toContain('rgba(9, 11, 20, 0.97)');
    expect(popoverMatch![1]).toContain('blur(24px) saturate(155%)');
  });

  it('renders Navbar with top viewport scrim, clay-navbar plate, and recessed center nav group', () => {
    const { container } = render(<Navbar />);

    const header = container.querySelector('header');
    expect(header).toHaveClass('fixed', 'inset-x-0', 'top-0', 'z-[100]', 'pointer-events-none');
    expect(header?.previousElementSibling).toHaveClass('h-[var(--navbar-height)]');

    const scrim = screen.getByTestId('navbar-top-scrim');
    expect(scrim).toHaveAttribute('aria-hidden', 'true');
    expect(scrim).toHaveClass('pointer-events-none', 'h-[76px]', '-z-10', 'bg-gradient-to-b');

    const navbarPlate = container.querySelector('.clay-navbar');
    expect(navbarPlate).toBeInTheDocument();

    const nav = container.querySelector('nav');
    expect(nav).toHaveClass('bg-white/[0.04]', 'border-white/[0.09]', 'shadow-inner');
  });

  it.each([false, true])('renders the shared toolbar with plain copy wording (public: %s)', (isPublic) => {
    const makeCopy = jest.fn();
    render(
      <TooltipProvider>
        <MindMapToolbar
          isAllExpanded={false}
          onToggleExpandAll={jest.fn()}
          isCopied={false}
          onCopyPath={jest.fn()}
          isSaved={true}
          onSave={jest.fn()}
          onOpenAiContent={jest.fn()}
          onOpenNestedMaps={jest.fn()}
          onOpenGallery={jest.fn()}
          onDuplicate={makeCopy}
          isDuplicating={false}
          onRegenerate={jest.fn()}
          isRegenerating={false}
          canRegenerate={true}
          nestedExpansionsCount={0}
          imagesCount={0}
          viewMode="accordion"
          onViewModeChange={jest.fn()}
          onPublish={jest.fn()}
          isPublishing={false}
          isPublic={isPublic}
        />
      </TooltipProvider>
    );

    const toolbar = screen.getByRole('toolbar', { name: 'Mind map toolbar' });
    expect(toolbar).toHaveClass(
      'pointer-events-auto',
      'neural-glass',
      'border-white/[0.12]',
      'ring-1',
      'ring-black/45'
    );
    expect(toolbar.parentElement).toHaveClass('fixed', 'top-[var(--canvas-toolbar-top)]', 'z-50', 'pointer-events-none');

    expect(within(toolbar).queryByRole('combobox', { name: 'Map language' })).not.toBeInTheDocument();
    const copyButton = within(toolbar).getByRole('button', { name: 'Make a copy' });
    fireEvent.click(copyButton);
    expect(makeCopy).toHaveBeenCalledTimes(1);
    expect(within(toolbar).queryByRole('button', { name: /fork map|duplicate map/i })).not.toBeInTheDocument();

    const exploreBtn = screen.getByRole('button', { name: 'Explore View' });
    expect(exploreBtn).toHaveClass('bg-white/[0.12]', 'text-white');
    expect(exploreBtn.parentElement).toHaveClass('bg-black/35', 'border-white/[0.08]');

    const mapBtn = screen.getByRole('button', { name: 'Branch View' });
    expect(mapBtn).toHaveClass('text-zinc-400', 'hover:text-zinc-100');
    const bulkControl = within(toolbar).getByRole('button', { name: 'Expand All' });
    expect(bulkControl).toHaveTextContent('Expand All');
    expect(bulkControl.closest('.hidden')).toBeNull();
  });

  it('keeps Branch View available when resizing the live Canvas to a phone', () => {
    const map = createMockMindMapData();
    render(
      <TooltipProvider>
        <MindMap
          data={map}
          isSaved={true}
          onSaveMap={jest.fn()}
          onExplainInChat={jest.fn()}
          onGenerateNewMap={jest.fn()}
          onStartQuiz={jest.fn()}
          generatingNode={null}
          selectedLanguage="en"
          onAIPersonaChange={jest.fn()}
          aiPersona="Teacher"
          onRegenerate={jest.fn()}
          isRegenerating={false}
          canRegenerate={false}
          status="idle"
        />
      </TooltipProvider>
    );

    const canvasScrim = screen.getByTestId('canvas-top-scrim');
    expect(canvasScrim).toHaveClass('fixed', 'top-0', 'z-40', 'h-32', 'pointer-events-none');

    fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));

    expect(screen.queryByTestId('canvas-top-scrim')).not.toBeInTheDocument();

    const branch = screen.getByRole('region', { name: 'Branch View workspace' });
    expect(branch.closest('[data-canvas-branch-viewport]')?.parentElement).toBe(document.body);
    expect(within(branch).getByRole('region', { name: 'Connected branches' })).toBeInTheDocument();
    expect(within(branch).getByRole('button', { name: 'Fit map' })).toBeInTheDocument();
    expect(within(branch).getByRole('button', { name: 'Zoom In' })).toBeEnabled();
    const viewport = jest.replaceProperty(window, 'innerWidth', 390);
    try {
      fireEvent(window, new Event('resize'));
      expect(screen.getByRole('button', { name: 'Branch View' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('region', { name: 'Branch View workspace' })).toBeInTheDocument();
    } finally {
      viewport.restore();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Explore View' }));
    expect(document.querySelector('[data-canvas-branch-viewport]')).not.toBeInTheDocument();
  });
  it('closes Image Studio immediately and keeps Canvas interactive while the gallery image is rendering', async () => {
    const previousFetch = globalThis.fetch;
    let finish!: (response: Response) => void;
    const imagePost = new Promise<Response>(resolve => { finish = resolve; });
    globalThis.fetch = jest.fn((_url, options) => options?.method === 'POST' ? imagePost : Promise.resolve({
      ok: true,
      json: async () => ({ available: true, models: [{ id: 'free-model', label: 'Free image model', provider: 'Test' }] }),
    } as Response));

    try {
      const map = createMockMindMapData({ id: 'background-image-test-map', topic: 'Sample topic' });
      render(
        <TooltipProvider>
          <MindMap
            data={map} isSaved onSaveMap={jest.fn()} onExplainInChat={jest.fn()}
            onGenerateNewMap={jest.fn()} onStartQuiz={jest.fn()} generatingNode={null}
            selectedLanguage="en" onAIPersonaChange={jest.fn()}
            aiPersona="Teacher" onRegenerate={jest.fn()} isRegenerating={false}
            canRegenerate={false} status="idle"
          />
        </TooltipProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
      fireEvent.click(screen.getByRole('button', { name: 'Generate image for Linear Regression' }));
      const studio = await screen.findByRole('dialog', { name: 'Generate image' });
      await waitFor(() => expect(within(studio).getByRole('button', { name: 'Generate image' })).toBeEnabled());
      fireEvent.click(within(studio).getByRole('button', { name: 'Generate image' }));
      expect(screen.queryByRole('dialog', { name: 'Generate image' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
      expect(screen.getByRole('button', { name: 'Branch View' })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByRole('button', { name: /Image Gallery.*1 generating/ }));
      expect(within(await screen.findByRole('dialog', { name: 'Image Gallery' })).getByRole('status')).toHaveTextContent('Generating image');
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      await act(async () => finish({
        ok: true,
        json: async () => ({ imageUrl: 'data:image/png;base64,AAAA', model: 'Free image model', provider: 'Test', modelId: 'free-model' }),
      } as Response));
      expect(screen.queryByRole('dialog', { name: 'Image Gallery' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Image Gallery (1)' }));
      expect(within(await screen.findByRole('dialog', { name: 'Image Gallery' })).queryByRole('status')).not.toBeInTheDocument();
    } finally {
      globalThis.fetch = previousFetch;
    }
  }, 15000);

});

it('links the guest navbar action directly to the login page', () => {
  render(<Navbar />);
  expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
});
