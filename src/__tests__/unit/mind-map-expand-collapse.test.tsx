import React from 'react';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { MindMap } from '@/components/mind-map';
import { summarizeTopicAction } from '@/app/actions';
import {
  getAccordionCategoryId,
  getAccordionSubTopicId,
  getAllAccordionExpansionIds,
  getAllTreeCollapsibleIds,
  getComparePanelKeys,
  getInitialOpenSubTopics,
  getInitialTreeCollapsed,
  getTreeCategoryId,
  getTreeSubCategoryId,
  getTreeSubTopicId,
  isAccordionAllExpanded,
  isCompareAllExpanded,
  isTreeAllExpanded,
} from '@/lib/mind-map-expansion';
import { createMockCompareMindMap, createMockMindMapData } from '../helpers/test-data';
import type { CompareMindMapData, MindMapWithId, SingleMindMapData } from '@/types/mind-map';

// ── Shared Mocks ─────────────────────────────────────────────────────────────

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    toast: jest.fn(() => ({ id: 'toast-1', dismiss: jest.fn(), update: jest.fn() })),
    toasts: [],
    dismiss: jest.fn(),
  }),
}));

let mockDefaultView: 'explore' | 'branch' = 'explore';
jest.mock('@/hooks/use-account-map-preferences', () => ({
  useAccountMapPreferences: () => ({ defaultMapView: mockDefaultView, defaultDepth: 'auto' }),
}));

let mockSignedIn = false;
const mockCanvasUser = { id: 'canvas-audit-user' };

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: mockSignedIn ? mockCanvasUser : null,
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
  AIConfigProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/hooks/use-summary-voice-pack', () => ({
  useSummaryVoicePack: () => ({ status: 'idle', progress: null, preload: jest.fn(), generate: jest.fn() }),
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
  };
});

jest.mock('next/image', () => ({
  __esModule: true,
  default: (props: any) => {
    const { fill, priority, sizes, ...rest } = props;
    return <span data-testid="mock-next-image" {...rest} />;
  },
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

jest.mock('@/lib/serialize', () => ({
  toPlainObject: (obj: any) => obj,
}));

jest.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
  TooltipPortal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/lib/comparison-history', () => ({
  saveComparison: jest.fn(),
  loadComparisonHistory: jest.fn().mockResolvedValue([]),
  deleteComparison: jest.fn(),
}));


// ── Fixtures ─────────────────────────────────────────────────────────────────

function buildUuidSingleMap(overrides: Partial<SingleMindMapData> = {}): SingleMindMapData & { id: string } {
  return createMockMindMapData({
    id: 'map-uuid-1',
    topic: 'Introduction to Machine Learning',
    summary: 'Existing summary so auto-summarize does not run.',
    subTopics: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Machine Learning',
        icon: 'cpu',
        categories: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Supervised Learning',
            icon: 'book-open',
            subCategories: [
              {
                id: '33333333-3333-4333-8333-333333333331',
                name: 'Linear Regression',
                description: 'Predicts continuous values',
                icon: 'trending-up',
                tags: [],
              },
              {
                id: '33333333-3333-4333-8333-333333333332',
                name: 'Classification',
                description: 'Categorizes data',
                icon: 'filter',
                tags: [],
              },
            ],
          },
          {
            id: '22222222-2222-4222-8222-222222222223',
            name: 'Unsupervised Learning',
            icon: 'layers',
            subCategories: [
              {
                id: '33333333-3333-4333-8333-333333333333',
                name: 'Clustering',
                description: 'Groups similar data',
                icon: 'circle',
                tags: [],
              },
            ],
          },
        ],
      },
      {
        id: '11111111-1111-4111-8111-111111111112',
        name: 'Deep Learning',
        icon: 'brain',
        categories: [
          {
            id: '22222222-2222-4222-8222-222222222224',
            name: 'Neural Networks',
            icon: 'network',
            subCategories: [
              {
                id: '33333333-3333-4333-8333-333333333334',
                name: 'CNNs',
                description: 'Convolutional Neural Networks',
                icon: 'image',
                tags: [],
              },
              {
                id: '33333333-3333-4333-8333-333333333335',
                name: 'RNNs',
                description: 'Recurrent Neural Networks',
                icon: 'refresh-cw',
                tags: [],
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  }) as unknown as SingleMindMapData & { id: string };
}

function buildCompareMapWithSources(): CompareMindMapData & { id: string } {
  const base = createMockCompareMindMap({
    id: 'compare-uuid-1',
    topic: 'React vs Vue',
    summary: 'Existing summary.',
  }) as unknown as CompareMindMapData & { id: string };

  return {
    ...base,
    compareData: {
      root: { title: 'React vs Vue', topicA: 'React', topicB: 'Vue', audience: 'general' },
      unityNexus: [
        { id: 'nexus-1', title: 'Component Model', description: 'Both use components', icon: 'box' },
      ],
      dimensions: [
        {
          name: 'State Management',
          icon: 'database',
          topicAInsight: 'React relies on hooks and external stores.',
          topicBInsight: 'Vue provides built-in reactivity and Pinia.',
          neutralSynthesis: 'Both ecosystems have mature state management.',
          sources: [
            { claim: 'Pinia is the official Vue store.', url: 'https://pinia.vuejs.org', confidence: 'high' },
          ],
        },
        {
          name: 'Learning Curve',
          icon: 'compass',
          topicAInsight: 'JSX and hooks require mental model shift.',
          topicBInsight: 'Single-file templates feel familiar to HTML authors.',
          neutralSynthesis: 'Vue is often quicker to pick up initially.',
        },
      ],
      synthesisHorizon: {
        expertVerdict: 'Both are great UI frameworks.',
        futureEvolution: 'Compiler optimizations continue to converge.',
      },
      relevantLinks: [],
    },
  };
}

function mapElement(data: MindMapWithId, isStreamingPreview = false, onShare?: () => Promise<{ url: string; description: string }>) {
  return (
    <MindMap
      data={data}
      isStreamingPreview={isStreamingPreview}
      isSaved={true}
      onSaveMap={jest.fn()}
      onShare={onShare}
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
  );
}

function renderMindMap(data: MindMapWithId, isStreamingPreview = false) {
  return render(mapElement(data, isStreamingPreview));
}

// ── Unit Tests: Expansion Helpers ────────────────────────────────────────────

describe('mind-map-expansion helpers', () => {
  it('resolves UUIDs when present and deterministic fallbacks when absent', () => {
    expect(getAccordionSubTopicId({ id: 'uuid-st' }, 0)).toBe('uuid-st');
    expect(getAccordionSubTopicId({}, 2)).toBe('topic-2');
    expect(getAccordionCategoryId({ id: 'uuid-cat' }, 0, 1)).toBe('uuid-cat');
    expect(getAccordionCategoryId(undefined, 1, 2)).toBe('cat-1-2');

    expect(getTreeSubTopicId({ id: 'uuid-st' }, 0)).toBe('uuid-st');
    expect(getTreeSubTopicId(undefined, 1)).toBe('st-1');
    expect(getTreeCategoryId({ id: 'uuid-cat' }, 'st-1', 0)).toBe('uuid-cat');
    expect(getTreeCategoryId(undefined, 'st-1', 2)).toBe('st-1-cat-2');
    expect(getTreeSubCategoryId({ id: 'uuid-sub' }, 'cat-1', 0)).toBe('uuid-sub');
    expect(getTreeSubCategoryId(undefined, 'cat-1', 3)).toBe('cat-1-sub-3');
  });

  it('computes initial open subtopics and accordion expansion checks using real IDs', () => {
    const map = buildUuidSingleMap();
    expect(getInitialOpenSubTopics(map)).toEqual(['11111111-1111-4111-8111-111111111111']);

    const { subTopicIds, categoryIds } = getAllAccordionExpansionIds(map.subTopics);
    expect(subTopicIds).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '11111111-1111-4111-8111-111111111112',
    ]);
    expect(categoryIds).toEqual([
      '22222222-2222-4222-8222-222222222222',
      '22222222-2222-4222-8222-222222222223',
      '22222222-2222-4222-8222-222222222224',
    ]);

    expect(isAccordionAllExpanded(map.subTopics, subTopicIds, categoryIds)).toBe(true);
    expect(isAccordionAllExpanded(map.subTopics, subTopicIds, categoryIds.slice(0, 2))).toBe(false);
    expect(isAccordionAllExpanded([], [], [])).toBe(false);
  });

  it('computes tree collapsed sets using real UUIDs and excludes leaf nodes', () => {
    const map = buildUuidSingleMap();
    const initial = getInitialTreeCollapsed(map);
    expect(Array.from(initial)).toEqual(getAllTreeCollapsibleIds(map));
    expect(isTreeAllExpanded(map, initial)).toBe(false);
    expect(isTreeAllExpanded(map, new Set())).toBe(true);

    const allCollapsible = getAllTreeCollapsibleIds(map);
    expect(allCollapsible).toHaveLength(5); // 2 subtopics + 3 categories
    expect(isTreeAllExpanded(map, new Set(allCollapsible))).toBe(false);
  });

  it('computes compare panel keys including optional sources', () => {
    const compareMap = buildCompareMapWithSources();
    const keys = getComparePanelKeys(compareMap.compareData.dimensions, []);
    expect(keys).toEqual(['insight:dim-0', 'sources:dim-0', 'insight:dim-1']);
    expect(isCompareAllExpanded(compareMap.compareData.dimensions, [], new Set(keys))).toBe(true);
    expect(
      isCompareAllExpanded(
        compareMap.compareData.dimensions,
        [],
        new Set(['insight:dim-0', 'insight:dim-1'])
      )
    ).toBe(false);
  });
});

// ── Component Tests: Accordion Mode ──────────────────────────────────────────

describe('MindMap Expand All / Collapse All — Accordion Mode', () => {
  it('initializes first UUID subtopic open, expands all topics/categories/leaves, and collapses all', () => {
    const map = buildUuidSingleMap();
    renderMindMap(map);

    // Initial state: first subtopic open (its categories visible), categories collapsed (leaves hidden)
    expect(screen.getByText('Supervised Learning')).toBeVisible();
    expect(screen.getByText('Unsupervised Learning')).toBeVisible();
    expect(screen.queryByText('Linear Regression')).not.toBeInTheDocument();
    expect(screen.queryByText('CNNs')).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: 'Expand All' });
    fireEvent.click(toggleBtn);

    const conceptActionGroups = screen.getAllByRole('group', { name: 'Concept actions' });
    expect(conceptActionGroups.length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Generate sub-map for Supervised Learning' })).toHaveClass('sm:bg-white/5', 'rounded-xl');
    for (const group of conceptActionGroups) {
      for (const button of within(group).getAllByRole('button')) expect(button).toHaveClass('bg-white/5', 'rounded-xl');
    }

    // Every subtopic, category, and leaf card should now be visible
    expect(screen.getByText('Linear Regression')).toBeVisible();
    expect(screen.getByText('Classification')).toBeVisible();
    expect(screen.getByText('Clustering')).toBeVisible();
    expect(screen.getByText('CNNs')).toBeVisible();
    expect(screen.getByText('RNNs')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Collapse All hides all categories and leaves
    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(screen.queryByText('Linear Regression')).not.toBeInTheDocument();
    expect(screen.queryByText('CNNs')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();
  });

  it('syncs toolbar button state when subtopics and categories are toggled individually', () => {
    const map = buildUuidSingleMap();
    renderMindMap(map);

    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();

    // Open second subtopic ("Deep Learning") and all three categories manually
    fireEvent.click(screen.getByText('Deep Learning'));
    fireEvent.click(screen.getByText('Supervised Learning'));
    fireEvent.click(screen.getByText('Unsupervised Learning'));
    fireEvent.click(screen.getByText('Neural Networks'));

    expect(screen.getByText('Linear Regression')).toBeVisible();
    expect(screen.getByText('CNNs')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Collapse one category manually -> toolbar must revert to Expand All
    fireEvent.click(screen.getByText('Neural Networks'));
    expect(screen.queryByText('CNNs')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();
  });

  it('works identically for legacy maps without UUIDs', () => {
    const legacyMap = createMockMindMapData({
      id: 'legacy-1',
      summary: 'Legacy summary',
      subTopics: [
        {
          name: 'Legacy Topic A',
          icon: 'cpu',
          categories: [
            {
              name: 'Legacy Cat A1',
              icon: 'book-open',
              subCategories: [{ name: 'Legacy Leaf A1', description: 'desc', icon: 'circle', tags: [] }],
            },
          ],
        },
        {
          name: 'Legacy Topic B',
          icon: 'brain',
          categories: [
            {
              name: 'Legacy Cat B1',
              icon: 'layers',
              subCategories: [{ name: 'Legacy Leaf B1', description: 'desc', icon: 'circle', tags: [] }],
            },
          ],
        },
      ],
    });

    renderMindMap(legacyMap);

    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByText('Legacy Leaf A1')).toBeVisible();
    expect(screen.getByText('Legacy Leaf B1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(screen.queryByText('Legacy Leaf A1')).not.toBeInTheDocument();
    expect(screen.queryByText('Legacy Leaf B1')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();
  });
});

// ── Component Tests: Tree / Branch View ─────────────────────────────────────────

describe('MindMap Expand All / Collapse All — Tree (Map) View', () => {
  it('shows Expand/Collapse All button in Branch View and expands/collapses UUID nodes cleanly', () => {
    const map = buildUuidSingleMap();
    renderMindMap(map);

    // Switch to Branch View
    fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
    expect(screen.getByRole('region', { name: 'Branch View workspace' })).toBeInTheDocument();

    // Initially only top-level branches are shown until explicitly expanded.
    expect(screen.getByText('Machine Learning')).toBeInTheDocument();
    expect(screen.queryByText('Supervised Learning')).not.toBeInTheDocument();
    expect(screen.queryByText('Linear Regression')).not.toBeInTheDocument();
    expect(screen.queryByText('CNNs')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();

    // Click Expand All -> all subcategories appear
    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByText('Linear Regression')).toBeInTheDocument();
    expect(screen.getByText('Classification')).toBeInTheDocument();
    expect(screen.getByText('Clustering')).toBeInTheDocument();
    expect(screen.getByText('CNNs')).toBeInTheDocument();
    expect(screen.getByText('RNNs')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Click Collapse All -> subtopics remain, categories & subcategories are hidden
    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(screen.getByText('Machine Learning')).toBeInTheDocument();
    expect(screen.getByText('Deep Learning')).toBeInTheDocument();
    expect(screen.queryByText('Supervised Learning')).not.toBeInTheDocument();
    expect(screen.queryByText('Linear Regression')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();
  });

  it('syncs isAllExpanded when toggling individual Tree nodes and switching between Accordion and Map views', () => {
    const map = buildUuidSingleMap();
    renderMindMap(map);

    // Expand all in Accordion
    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Switch to Branch View -> Branch View starts partially collapsed, so toolbar must show Expand All!
    fireEvent.click(screen.getByRole('button', { name: 'Branch View' }));
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();

    // Expand all in Branch View
    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Collapse one category individually in Tree View -> toolbar flips back to Expand All
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Neural Networks' }));
    expect(screen.queryByText('CNNs')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();

    // Re-expand that category -> toolbar flips back to Collapse All
    fireEvent.click(screen.getByRole('button', { name: 'Expand Neural Networks' }));
    expect(screen.getByText('CNNs')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Switch back to Accordion View -> Accordion is still fully expanded
    fireEvent.click(screen.getByRole('button', { name: 'Explore View' }));
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();
  });
});

// ── Component Tests: Compare Mode ────────────────────────────────────────────

describe('MindMap Expand All / Collapse All — Compare Mode', () => {
  it('expands criterion actions and sources while keeping takeaways visible', () => {
    renderMindMap(buildCompareMapWithSources() as unknown as MindMapWithId);
    const actions = () => screen.getAllByRole('button', { name: 'Actions' });
    expect(screen.getByText(/Both ecosystems have mature state management/)).toBeVisible();
    expect(screen.getByText('Pinia is the official Vue store.')).not.toBeVisible();
    expect(actions()[0]).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByText('Pinia is the official Vue store.')).toBeVisible();
    expect(actions()[0]).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(actions()[0]);
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeVisible();
    fireEvent.click(actions()[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse All' }));
    expect(actions()[0]).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Pinia is the official Vue store.')).not.toBeVisible();
    expect(screen.getByText(/Both ecosystems have mature state management/)).toBeVisible();
  });
});

// ── Component Tests: Map Change Reset ────────────────────────────────────────

describe('MindMap Expand All / Collapse All — Map Identity Reset', () => {
  it('resets expansion state when a different map is passed to MindMap', () => {
    const map1 = buildUuidSingleMap({ id: 'map-1' });
    const map2 = buildUuidSingleMap({
      id: 'map-2',
      topic: 'Systems Architecture',
      subTopics: [
        {
          id: 'aaaa1111-1111-4111-8111-111111111111',
          name: 'Distributed Systems',
          icon: 'server',
          categories: [
            {
              id: 'bbbb2222-2222-4222-8222-222222222222',
              name: 'Consensus',
              icon: 'layers',
              subCategories: [
                {
                  id: 'cccc3333-3333-4333-8333-333333333333',
                  name: 'Raft',
                  description: 'Leader election protocol',
                  icon: 'circle',
                  tags: [],
                },
              ],
            },
          ],
        },
      ],
    });

    const commonProps = {
      isSaved: true,
      onSaveMap: jest.fn(),
      onExplainInChat: jest.fn(),
      onGenerateNewMap: jest.fn(),
      onStartQuiz: jest.fn(),
      generatingNode: null,
      selectedLanguage: 'en',
      onLanguageChange: jest.fn(),
      onAIPersonaChange: jest.fn(),
      aiPersona: 'Teacher' as const,
      onRegenerate: jest.fn(),
      isRegenerating: false,
      canRegenerate: false,
      status: 'idle' as const,
    };

    const { rerender } = render(<MindMap data={map1} {...commonProps} />);

    fireEvent.click(screen.getByRole('button', { name: 'Expand All' }));
    expect(screen.getByRole('button', { name: 'Collapse All' })).toBeInTheDocument();

    // Switch to map2 in-place (simulating CanvasClient keying by activeMindMapIndex)
    rerender(<MindMap data={map2} {...commonProps} />);

    // First subtopic of map2 is open, category is collapsed, toolbar resets to Expand All
    expect(screen.getByText('Consensus')).toBeVisible();
    expect(screen.queryByText('Raft')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand All' })).toBeInTheDocument();
  });
});

it('opens standard maps in the account’s preferred Branch View and allows a temporary override', () => {
  mockDefaultView = 'branch';
  try {
    renderMindMap(buildUuidSingleMap());
    expect(screen.queryByTestId('canvas-top-scrim')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explore View' }));
    expect(screen.getByTestId('canvas-top-scrim')).toBeInTheDocument();
  } finally {
    mockDefaultView = 'explore';
  }
});

it('does not apply Branch View to a comparison', () => {
  mockDefaultView = 'branch';
  try {
    renderMindMap(createMockCompareMindMap() as any);
    expect(screen.getByTestId('canvas-top-scrim')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Branch View' })).not.toBeInTheDocument();
  } finally {
    mockDefaultView = 'explore';
  }
});

it('lets learners read and toggle streamed branches while withholding map actions', () => {
  mockDefaultView = 'branch';
  const data: MindMapWithId = {
    id: 'preview', topic: 'Solar System', mode: 'single',
    subTopics: [{
      id: 'stream-b-0', name: 'Inner Planets', icon: 'sparkles',
      categories: [{
        id: 'stream-c-0-0', name: 'Rocky Worlds', icon: 'sparkles',
        subCategories: [{ id: 'stream-s-0-0-0', name: 'Venus', description: 'Second planet.' }],
      }],
    }],
  };
  try {
    const { rerender } = renderMindMap({ ...data, subTopics: [] }, true);
    const heading = screen.getByRole('heading', { name: 'Solar System' });
    expect(screen.queryByText('Map outline')).not.toBeInTheDocument();
    const overview = screen.getByRole('region', { name: 'Map at a glance' });
    expect(within(overview).getAllByText('0')).toHaveLength(3);
    expect(screen.queryByText('No Content Found')).not.toBeInTheDocument();
    rerender(mapElement(data, true));
    expect(screen.getByRole('heading', { name: 'Solar System' })).toBe(heading);
    expect(screen.getByRole('region', { name: 'Map at a glance' })).toBe(overview);
    expect(within(overview).getAllByText('1')).toHaveLength(3);
    expect(screen.getByText('Second planet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /quiz|chat|save|generate image|edit|expand all/i })).toBeNull();
    const branch = screen.getByRole('button', { name: /Inner Planets/i });
    fireEvent.keyDown(branch, { key: 'Enter' });

    expect(branch).toHaveAttribute('aria-expanded', 'false');
    rerender(mapElement({
      ...data,
      subTopics: [...data.subTopics, {
        id: 'stream-b-1', name: 'Outer Planets', icon: 'sparkles',
        categories: [{
          id: 'stream-c-1-0', name: 'Gas Giants', icon: 'sparkles',
          subCategories: [{ id: 'stream-s-1-0-0', name: 'Jupiter', description: 'Largest planet.' }],
        }],
      }],
    }, true));
    expect(branch).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Largest planet.')).toBeInTheDocument();
    expect(within(overview).getAllByText('2')).toHaveLength(3);
    fireEvent.keyDown(branch, { key: ' ' });
    expect(screen.getByText('Second planet.')).toBeInTheDocument();
  } finally {
    mockDefaultView = 'explore';
  }
});

describe('Canvas summary recovery', () => {
  const summarize = jest.mocked(summarizeTopicAction);
  afterEach(() => {
    mockSignedIn = false;
    summarize.mockReset();
    summarize.mockResolvedValue({ summary: 'Test summary', error: null });
  });

  it('keeps the previous summary when regenerate fails', async () => {
    summarize.mockResolvedValueOnce({ summary: null, error: 'Provider unavailable' });
    renderMindMap(buildUuidSingleMap({ summary: '- This saved summary must remain readable.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Map Summary' }));
    expect(await screen.findByText(/^This saved summary must remain readable/)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Regenerate summary' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Generate again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Regenerate summary' })).toBeInTheDocument());
    expect(screen.getByText(/^This saved summary must remain readable/)).toBeInTheDocument();
    expect(summarize).toHaveBeenCalledTimes(1);
  });

  it('does not rerun automatic summary generation immediately after a thrown request', async () => {
    mockSignedIn = true;
    summarize.mockRejectedValueOnce(new Error('Transport error'));
    summarize.mockImplementationOnce(() => new Promise(() => {}));
    renderMindMap(buildUuidSingleMap({ summary: '' }));
    await act(async () => {});
    expect(summarize).toHaveBeenCalledTimes(1);
  });
});

describe('Canvas share feedback', () => {
  const url = 'https://example.test/canvas?publicMapId=sample';
  const prepareLink = jest.fn(async () => ({ url, description: 'This link is public.' }));
  const previousClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  afterEach(() => {
    if (previousClipboard) Object.defineProperty(navigator, 'clipboard', previousClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    prepareLink.mockClear();
  });

  it('shows a copyable URL instead of claiming success when clipboard access is denied', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('Clipboard blocked'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(mapElement(buildUuidSingleMap({ isPublic: true }), false, prepareLink));
    fireEvent.click(screen.getByRole('button', { name: 'Share Link' }));
    expect(await screen.findByRole('textbox', { name: 'Share link' })).toHaveValue(url);
    expect(writeText).toHaveBeenCalledWith(url);
    expect(prepareLink).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Link copied' })).not.toBeInTheDocument();
  });

  it('only shows the copied checkmark after clipboard success', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(mapElement(buildUuidSingleMap({ isPublic: true }), false, prepareLink));
    fireEvent.click(screen.getByRole('button', { name: 'Share Link' }));
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(screen.queryByRole('textbox', { name: 'Share link' })).not.toBeInTheDocument();
  });
});
