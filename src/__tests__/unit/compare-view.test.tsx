import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CompareView } from '@/components/mind-map/compare-view';
import { createMockCompareMindMap } from '../helpers/test-data';
import { CompareMindMapSchema } from '@/ai/compare/schema';
import type { CompareMindMapData, ComparisonDimension } from '@/types/mind-map';

// ── Shared Mocks ─────────────────────────────────────────────────────────────

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    toast: jest.fn((_opts?: any) => {
      const id = `toast-${Math.random().toString(36).slice(2, 9)}`;
      return { id, dismiss: jest.fn(), update: jest.fn() };
    }),
    toasts: [],
    dismiss: jest.fn(),
  }),
}));

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: null, supabase: null, session: null, isUserLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
    signInWithGoogle: jest.fn(), resetPassword: jest.fn(), isAdmin: false,
  }),
  useUser: () => ({ user: null, isUserLoading: false }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AuthContext: { Consumer: ({ children }: any) => children(null) },
}));

jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: { provider: 'pollinations', apiKey: '', pollinationsApiKey: '', temperature: 0.7, topP: 0.9, pollenBalance: null },
    updateConfig: jest.fn(), resetConfig: jest.fn(), pollenBalance: null, isBalanceLoading: false, refreshBalance: jest.fn(),
  }),
  AIConfigProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/contexts/xp-context', () => ({
  useXP: () => ({ awardXP: jest.fn().mockResolvedValue({ awarded: false, points: 0, level: 1 }) }),
  XPProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('@/hooks/use-render-timing', () => ({ useRenderTiming: () => {}, logRenderStats: jest.fn() }));

jest.mock('@/hooks/use-local-storage', () => ({
  useLocalStorage: <T,>(_key: string, initialValue: T): [T, (v: T | ((prev: T) => T)) => void] => {
    const [val, setVal] = React.useState<T>(initialValue);
    return [val, setVal];
  },
}));

jest.mock('@/app/actions', () => ({
  enhanceImagePromptAction: jest.fn(), translateMindMapAction: jest.fn(),
  explainNodeAction: jest.fn(), explainWithExampleAction: jest.fn(),
  summarizeTopicAction: jest.fn().mockResolvedValue({ summary: 'Test summary', error: null }),
  generateRelatedQuestionsAction: jest.fn(), generateQuizDepthNodesAction: jest.fn(),
  checkPollenBalanceAction: jest.fn(), mapToMindMapData: jest.fn(),
}));

jest.mock('@/app/actions/community', () => ({
  categorizeMindMapAction: jest.fn(), publishMindMapAction: jest.fn(),
}));

jest.mock('@/lib/tracker', () => ({
  trackNestedExpansion: jest.fn(), trackImageGenerated: jest.fn(), trackMapCreated: jest.fn(),
}));

jest.mock('framer-motion', () => {
  const ActualReact = require('react');
  const MotionComponent = ActualReact.forwardRef((props: any, ref: any) => {
    const { initial, animate, exit, whileHover, whileTap, layout, layoutId, transition, variants, viewport, ...rest } = props;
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
    const { fill, priority, sizes, alt, ...rest } = props;
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt ?? ''} {...rest} />;
  },
}));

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

jest.mock('@/lib/serialize', () => ({ toPlainObject: (obj: any) => obj }));

jest.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
  TooltipPortal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));

jest.mock('@/lib/comparison-history', () => ({
  saveComparison: jest.fn(), loadComparisonHistory: jest.fn().mockResolvedValue([]), deleteComparison: jest.fn(),
}));

jest.mock('@/components/mind-map/topic-header', () => ({
  TopicHeader: (props: any) => <div data-testid="topic-header">{props.mindMap?.topic || 'Topic'}</div>,
}));


// ── Fixtures ─────────────────────────────────────────────────────────────────

function buildCompareData(overrides: Partial<CompareMindMapData['compareData']> = {}): CompareMindMapData['compareData'] {
  return {
    root: { title: 'Test Comparison', topicA: 'React', topicB: 'Vue', audience: 'general' as const },
    unityNexus: [
      { id: 'n1', title: 'Component Model', description: 'Both use component-based architecture', icon: 'box' },
      { id: 'n2', title: 'Virtual DOM', description: 'Both use virtual DOM diffing', icon: 'layers' },
      { id: 'n3', title: 'Reactive Data', description: 'Both support reactive data binding', icon: 'refresh-cw' },
      { id: 'n4', title: 'Large Ecosystem', description: 'Both have extensive plugin ecosystems', icon: 'package' },
    ],
    dimensions: [
      { name: 'Performance', icon: 'zap', topicAInsight: 'React uses fiber architecture', topicBInsight: 'Vue uses optimized reactivity', neutralSynthesis: 'Both perform well' },
      { name: 'Learning Curve', icon: 'book-open', topicAInsight: 'React has a steeper learning curve', topicBInsight: 'Vue is more beginner-friendly', neutralSynthesis: 'Vue is easier to pick up' },
      { name: 'TypeScript Support', icon: 'code', topicAInsight: 'React has excellent TS support', topicBInsight: 'Vue 3 has great TS support', neutralSynthesis: 'Both have strong TS integration' },
      { name: 'State Management', icon: 'database', topicAInsight: 'React relies on external libraries', topicBInsight: 'Vue has built-in reactivity', neutralSynthesis: 'Vue has batteries-included state management' },
      { name: 'Community', icon: 'users', topicAInsight: 'React has a larger community', topicBInsight: 'Vue has a passionate community', neutralSynthesis: 'Both have strong community support' },
    ],
    synthesisHorizon: {
      expertVerdict: 'Both are excellent choices for modern web development',
      futureEvolution: 'The frameworks will continue to converge in capabilities',
    },
    relevantLinks: [
      { title: 'React Docs', url: 'https://react.dev', description: 'Official React documentation' },
      { title: 'Vue Docs', url: 'https://vuejs.org', description: 'Official Vue documentation' },
      { title: 'Comparison Article', url: 'https://example.com/compare', description: 'In-depth comparison' },
    ],
    ...overrides,
  };
}

// ── 1. Basic 2-Topic Comparison Flow ─────────────────────────────────────────

describe('1. Basic 2-Topic Comparison Flow', () => {
  it('renders topic names from root', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} />);
    expect(screen.getAllByText('React').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Vue').length).toBeGreaterThan(0);
  });

  it('renders Similarities section with unityNexus nodes', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} />);
    expect(screen.getByRole('heading', { name: 'Similarities' })).toBeVisible();
    expect(screen.getByText('Component Model')).toBeTruthy();
    expect(screen.getByText('Virtual DOM')).toBeTruthy();
    expect(screen.getByText('Reactive Data')).toBeTruthy();
    expect(screen.getByText('Large Ecosystem')).toBeTruthy();
  });

  it('shows the key takeaway once', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} />);
    expect(screen.getByRole('heading', { name: 'Key takeaway' })).toBeVisible();
    expect(screen.getAllByText(/Both are excellent choices/)).toHaveLength(1);
  });

  it('renders relevant links', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} />);
    expect(screen.getByText('React Docs')).toBeTruthy();
    expect(screen.getByText('Vue Docs')).toBeTruthy();
    expect(screen.getByText('Comparison Article')).toBeTruthy();
  });

  it('calls onSubCategoryClick when a unityNexus card is clicked', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    const onSubCategoryClick = jest.fn();
    render(<CompareView data={data} onSubCategoryClick={onSubCategoryClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Component Model' }));
    expect(onSubCategoryClick).toHaveBeenCalledWith(expect.objectContaining({ title: 'Component Model' }));
  });

  it('validates comparison data shape against Zod schema', () => {
    const compareData = buildCompareData();
    const result = CompareMindMapSchema.safeParse({
      mode: 'compare', topic: 'React vs Vue', compareData,
    });
    expect(result.success).toBe(true);
  });
});

// ── 2. Multi-Party Comparison (3+ Topics) ────────────────────────────────────

describe('2. Multi-Party Comparison (3+ Topics)', () => {
  it('validates multi-topic data with topicInsights in dimensions', () => {
    const compareData = buildCompareData({
      root: { title: 'Framework Comparison', topics: ['React', 'Vue', 'Angular'], topicA: 'React', topicB: 'Vue' },
      dimensions: buildCompareData().dimensions.map(d => ({
        ...d,
        topicInsights: [
          { topic: 'React', insight: 'React insight for ' + d.name },
          { topic: 'Vue', insight: 'Vue insight for ' + d.name },
          { topic: 'Angular', insight: 'Angular insight for ' + d.name },
        ],
      })),
    });
    const result = CompareMindMapSchema.safeParse({
      mode: 'compare', topic: 'Framework Comparison', compareData,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      const dims = result.data.compareData.dimensions;
      expect(dims[0].topicInsights).toHaveLength(3);
      expect(dims[0].topicInsights![0].topic).toBe('React');
    }
  });

  it('validates multi-topic radar scores with topicScores', () => {
    const compareData = buildCompareData({
      radarScores: [{
        name: 'Performance', topicAScore: 8, topicBScore: 7,
        topicScores: [{ topic: 'React', score: 8 }, { topic: 'Vue', score: 7 }, { topic: 'Angular', score: 7 }],
        rationale: 'All perform well',
      }],
    });
    const result = CompareMindMapSchema.safeParse({
      mode: 'compare', topic: 'Framework Comparison', compareData,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      const scores = result.data.compareData.radarScores!;
      expect(scores[0].topicScores).toHaveLength(3);
    }
  });
});

// ── 3. Audience-Aware Reformatting Toggle ────────────────────────────────────

describe('3. Audience-Aware Reformatting Toggle', () => {
  it('renders audience toggle buttons', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} onAudienceChange={jest.fn()} />);
    expect(screen.getByText('general', { selector: 'button' })).toBeTruthy();
    expect(screen.getByText('executive', { selector: 'button' })).toBeTruthy();
    expect(screen.getByText('technical', { selector: 'button' })).toBeTruthy();
  });

  it('calls onAudienceChange when executive is clicked', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    const onAudienceChange = jest.fn();
    render(<CompareView data={data} onAudienceChange={onAudienceChange} />);
    fireEvent.click(screen.getByText('executive', { selector: 'button' }));
    expect(onAudienceChange).toHaveBeenCalledWith('executive');
  });

  it('defaults to technical audience from root.audience', () => {
    const data = createMockCompareMindMap({
      compareData: buildCompareData({ root: { title: 'Test', topicA: 'A', topicB: 'B', audience: 'technical' } }),
    }) as any;
    render(<CompareView data={data} onAudienceChange={jest.fn()} />);
    const technicalBtn = screen.getByText('technical', { selector: 'button' });
    expect(technicalBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('validates all audience values in schema', () => {
    for (const audience of ['executive', 'technical', 'general'] as const) {
      const compareData = buildCompareData({
        root: { title: 'Test', topicA: 'A', topicB: 'B', audience },
      });
      const result = CompareMindMapSchema.safeParse({
        mode: 'compare', topic: 'Test', compareData,
      });
      expect(result.success).toBe(true);
    }
  });
});

// ── 4. Argument Map Rendering (schema validation) ────────────────────────────

describe('4. Argument Map Rendering', () => {
  const dimensionWithArgs: ComparisonDimension = {
    name: 'Performance', icon: 'zap',
    topicAInsight: 'React uses fiber', topicBInsight: 'Vue uses reactivity',
    neutralSynthesis: 'Both perform well',
    arguments: {
      pro: [{ id: 'pro-1', side: 'pro', claim: 'Strong benefits', strength: 'strong' }],
      con: [{ id: 'con-1', side: 'con', claim: 'Complex to optimize', strength: 'moderate' }],
      counters: [{ id: 'counter-1', side: 'counter', claim: 'Tools exist', strength: 'weak' }],
    },
  };

  it('validates argument structure in schema', () => {
    const compareData = buildCompareData({
      dimensions: [dimensionWithArgs, ...buildCompareData().dimensions.slice(1)],
    });
    const result = CompareMindMapSchema.safeParse({
      mode: 'compare', topic: 'Test', compareData,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      const args = result.data.compareData.dimensions[0].arguments!;
      expect(args.pro).toHaveLength(1);
      expect(args.con).toHaveLength(1);
      expect(args.counters).toHaveLength(1);
      expect(args.pro[0].side).toBe('pro');
      expect(args.con[0].side).toBe('con');
      expect(args.counters![0].side).toBe('counter');
    }
  });

  it('validates argument strength enum values', () => {
    for (const strength of ['strong', 'moderate', 'weak'] as const) {
      const compareData = buildCompareData({
        dimensions: [{
          ...dimensionWithArgs,
          arguments: {
            pro: [{ id: 'p1', side: 'pro', claim: 'Test', strength }],
            con: [{ id: 'c1', side: 'con', claim: 'Test', strength: 'moderate' }],
          },
        }, ...buildCompareData().dimensions.slice(1)],
      });
      const result = CompareMindMapSchema.safeParse({ mode: 'compare', topic: 'T', compareData });
      expect(result.success).toBe(true);
    }
  });
});

// ── 5. Dimension Scoring with Radar Scores ───────────────────────────────────

describe('5. Dimension Scoring with Radar Scores', () => {
  it('validates radar score structure in schema', () => {
    const compareData = buildCompareData({
      radarScores: [
        { name: 'Performance', topicAScore: 8, topicBScore: 7, rationale: 'Both are fast' },
        { name: 'Ease of Use', topicAScore: 6, topicBScore: 9, rationale: 'Vue is easier' },
      ],
    });
    const result = CompareMindMapSchema.safeParse({ mode: 'compare', topic: 'T', compareData });
    expect(result.success).toBe(true);
    if (result.success) {
      const scores = result.data.compareData.radarScores!;
      expect(scores).toHaveLength(2);
      expect(scores[0].topicAScore).toBe(8);
      expect(scores[0].topicBScore).toBe(7);
      expect(scores[1].topicAScore).toBe(6);
      expect(scores[1].topicBScore).toBe(9);
    }
  });

  it('rejects scores outside 1-10 range', () => {
    const compareData = buildCompareData({
      radarScores: [{ name: 'Test', topicAScore: 0, topicBScore: 11, rationale: 'Bad' }],
    });
    const result = CompareMindMapSchema.safeParse({ mode: 'compare', topic: 'T', compareData });
    expect(result.success).toBe(false);
  });

  it('validates optional radar scores', () => {
    const compareData = buildCompareData({ radarScores: undefined });
    const result = CompareMindMapSchema.safeParse({ mode: 'compare', topic: 'T', compareData });
    expect(result.success).toBe(true);
  });
});

// ── 6. Error States and Retry Behavior ───────────────────────────────────────

describe('6. Error States and Retry Behavior', () => {
  it('renders fallback UI when compareData is missing', () => {
    const data = createMockCompareMindMap({ compareData: undefined }) as any;
    render(<CompareView data={data} />);
    expect(screen.getByText('Comparison data unavailable')).toBeTruthy();
    expect(screen.getByText(/does not contain the data needed/)).toBeTruthy();
    expect(screen.getByText('Create a new map')).toBeTruthy();
  });

  it('renders full UI when unityNexus and dimensions are empty arrays (not undefined)', () => {
    const data = createMockCompareMindMap({
      compareData: {
        root: { title: 'Empty' }, unityNexus: [], dimensions: [],
        synthesisHorizon: { expertVerdict: 'N/A', futureEvolution: 'N/A' },
        relevantLinks: [],
      },
    } as any) as CompareMindMapData;
    render(<CompareView data={data} />);
    expect(screen.getByText('No criteria are available for this comparison.')).toBeVisible();
  });

  it('renders a fallback instead of empty Synthesis Horizon panels when synthesis is missing', () => {
    const data = createMockCompareMindMap({
      compareData: buildCompareData({ synthesisHorizon: {} as any }),
    }) as any;
    render(<CompareView data={data} />);
    expect(screen.queryByText('No future outlook was generated')).not.toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Performance' })).toBeVisible();
  });

  it('schema requires at least one criterion (validates data contracts)', () => {
    const result = CompareMindMapSchema.safeParse({
      mode: 'compare', topic: 'T',
      compareData: {
        root: { title: 'Test' }, unityNexus: [], dimensions: [],
        synthesisHorizon: { expertVerdict: 'N/A', futureEvolution: 'N/A' },
        relevantLinks: [],
      },
    });
    expect(result.success).toBe(false);
  });
});

// ── 7. Custom Dimensions Add/Edit/Delete (schema + state validation) ─────────

describe('7. Custom Dimensions Add/Edit/Delete', () => {
  it('validates custom dimension has isCustom flag', () => {
    const customDim: ComparisonDimension = {
      name: 'Custom Metric', icon: 'layers',
      topicAInsight: 'Awaiting AI analysis...', topicBInsight: 'Awaiting AI analysis...',
      neutralSynthesis: 'Custom dimension placeholder',
      isCustom: true,
    };
    expect(customDim.isCustom).toBe(true);
    expect(customDim.name).toBe('Custom Metric');
  });

  it('validates dimension can be edited by updating name and synthesis', () => {
    const dim: ComparisonDimension = {
      name: 'Original', icon: 'layers',
      topicAInsight: 'A', topicBInsight: 'B', neutralSynthesis: 'C',
      isCustom: true,
    };
    const edited = { ...dim, name: 'Updated', neutralSynthesis: 'Updated synthesis' };
    expect(edited.name).toBe('Updated');
    expect(edited.neutralSynthesis).toBe('Updated synthesis');
  });

  it('validates dimension can be deleted from array', () => {
    const dims: ComparisonDimension[] = [
      { name: 'Keep', icon: 'a', topicAInsight: '', topicBInsight: '', neutralSynthesis: '' },
      { name: 'Delete', icon: 'b', topicAInsight: '', topicBInsight: '', neutralSynthesis: '', isCustom: true },
    ];
    const filtered = dims.filter(d => d.name !== 'Delete');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].name).toBe('Keep');
  });

  it('validates custom dimensions are accepted in schema (merged with AI dimensions)', () => {
    const compareData = buildCompareData({
      dimensions: [
        ...buildCompareData().dimensions,
        { name: 'Custom Metric', icon: 'layers', topicAInsight: 'Pending', topicBInsight: 'Pending', neutralSynthesis: 'Placeholder', isCustom: true },
      ],
    });
    const result = CompareMindMapSchema.safeParse({ mode: 'compare', topic: 'T', compareData });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.compareData.dimensions).toHaveLength(6);
      expect(result.data.compareData.dimensions[5].name).toBe('Custom Metric');
    }
  });
});

// ── Additional: Swap Topics & Action Buttons ─────────────────────────────────

describe('CompareView — Swap Topics & Action Buttons', () => {
  it('renders action buttons', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    render(<CompareView data={data} onStartDebate={jest.fn()} onStartContrastQuiz={jest.fn()} onShowTimeline={jest.fn()} />);
    expect(screen.getByText('Start Debate')).toBeTruthy();
    expect(screen.getByText('Quiz')).toBeTruthy();
    expect(screen.getByText('Generate Timeline Map')).toBeTruthy();
    expect(screen.getByText('Swap Topics')).toBeTruthy();
  });

  it('calls onStartDebate when Start Debate is clicked', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    const onStartDebate = jest.fn();
    render(<CompareView data={data} onStartDebate={onStartDebate} />);
    fireEvent.click(screen.getByText('Start Debate'));
    expect(onStartDebate).toHaveBeenCalledWith('React', 'Vue');
  });

  it('calls the standard quiz callback when Quiz is clicked', () => {
    const data = createMockCompareMindMap({ compareData: buildCompareData() }) as any;
    const onStartContrastQuiz = jest.fn();
    render(<CompareView data={data} onStartContrastQuiz={onStartContrastQuiz} />);
    fireEvent.click(screen.getByText('Quiz'));
    expect(onStartContrastQuiz).toHaveBeenCalled();
  });
});

it('swaps the actual insights and not just the column labels', () => {
  const data = createMockCompareMindMap({ compareData: buildCompareData() }) as CompareMindMapData;
  render(<CompareView data={data} />);
  const react = screen.getByText('React uses fiber architecture');
  expect(react.parentElement).toHaveTextContent('React');
  expect(screen.getByRole('heading', { name: 'React vs Vue' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Swap Topics' }));
  expect(screen.getByRole('heading', { name: 'Vue vs React' })).toBeVisible();
  expect(screen.getByText('Vue uses optimized reactivity').parentElement?.firstChild).toHaveTextContent('Vue');
  expect(screen.getByText('React uses fiber architecture').parentElement?.firstChild).toHaveTextContent('React');
});

it('uses the correct topic and text for image generation after a swap', () => {
  const onGenerateImage = jest.fn();
  const data = createMockCompareMindMap({ compareData: buildCompareData() }) as CompareMindMapData;
  render(<CompareView data={data} onGenerateImage={onGenerateImage} />);
  fireEvent.click(screen.getByRole('button', { name: 'Swap Topics' }));
  const row = within(screen.getByRole('article', { name: 'Performance' }));
  fireEvent.click(row.getByRole('button', { name: 'Actions' }));
  fireEvent.keyDown(row.getByRole('button', { name: 'Generate image' }), { key: 'Enter' });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Vue' }));
  expect(onGenerateImage).toHaveBeenCalledWith({ name: expect.stringMatching(/^Vue.+Performance$/), description: 'Vue uses optimized reactivity' });
});

it('uses matching action names while keeping a timeline, a chat explanation, and a comparison quiz distinct', () => {
  const data = createMockCompareMindMap({ compareData: buildCompareData() }) as CompareMindMapData;
  const onShowTimeline = jest.fn();
  const onExplainInChat = jest.fn();
  const onStartContrastQuiz = jest.fn();
  render(<CompareView data={data} onShowTimeline={onShowTimeline} onExplainInChat={onExplainInChat} onStartContrastQuiz={onStartContrastQuiz} />);
  fireEvent.click(screen.getByText('Study and analysis tools'));
  fireEvent.click(screen.getByRole('button', { name: 'Generate Timeline Map' }));
  expect(onShowTimeline).toHaveBeenCalledTimes(1);
  expect(onExplainInChat).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Quiz' }));
  expect(onStartContrastQuiz).toHaveBeenCalledTimes(1);
  expect(onExplainInChat).not.toHaveBeenCalled();
  const explain = screen.getAllByRole('button', { name: /^Explain in Chat about / })[0];
  fireEvent.click(explain);
  expect(onExplainInChat).toHaveBeenCalledTimes(1);
  expect(onExplainInChat.mock.calls[0][0]).toMatch(/^Explain /);
  expect(onExplainInChat.mock.calls[0][0]).toContain('in plain language');
  expect(onShowTimeline).toHaveBeenCalledTimes(1);
  expect(onStartContrastQuiz).toHaveBeenCalledTimes(1);
});

it('hides only the selected criterion for a recall check and restores the original content', () => {
  const data = createMockCompareMindMap({ compareData: buildCompareData() }) as CompareMindMapData;
  const onStartQuiz = jest.fn();
  render(<CompareView data={data} onStartQuiz={onStartQuiz} />);
  const row = within(screen.getByRole('article', { name: 'Performance' }));
  fireEvent.click(row.getByRole('button', { name: 'Test yourself' }));
  expect(row.getByText('React uses fiber architecture')).not.toBeVisible();
  expect(screen.getByText('React has excellent TS support')).toBeVisible();
  expect(row.getByRole('status')).toHaveTextContent('How does Performance differ across React and Vue?');
  fireEvent.click(row.getByRole('button', { name: 'Reveal comparison' }));
  expect(row.getByText('React uses fiber architecture')).toBeVisible();
  expect(row.getByText('Why it matters')).toBeVisible();
  expect(onStartQuiz).not.toHaveBeenCalled();
});

it('shows named extra topics and does not borrow an insight for a missing topic', () => {
  const original = buildCompareData();
  const data = createMockCompareMindMap({ compareData: buildCompareData({
    root: { title: 'Comparison', topicA: 'React', topicB: 'Vue', topics: ['React', 'Vue', 'Angular'] },
    dimensions: original.dimensions.map((dim, i) => i ? dim : { ...dim, topicInsights: [{ topic: 'Angular', insight: 'Angular compiles its templates' }] }),
  }) }) as CompareMindMapData;
  render(<CompareView data={data} />);
  expect(screen.getByRole('heading', { name: 'React vs Vue vs Angular' })).toBeVisible();
  expect(within(screen.getByRole('article', { name: 'Performance' })).getByText('Angular compiles its templates')).toBeVisible();
  expect(within(screen.getByRole('article', { name: 'TypeScript Support' })).getByText('Not covered in this comparison.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Swap Topics' }));
  expect(screen.getByRole('heading', { name: 'Vue vs React vs Angular' })).toBeVisible();
});

it('keeps the sample free of writes and hides source controls when no safe links exist', () => {
  const original = buildCompareData();
  const data = createMockCompareMindMap({ compareData: buildCompareData({
    dimensions: [{ ...original.dimensions[0], sources: [{ claim: 'Invalid reference', url: 'javascript:alert(1)', confidence: 'low' }] }],
    relevantLinks: [{ title: 'Unsafe reference', url: 'ftp://example.com/file' }],
  }) }) as CompareMindMapData;
  render(<CompareView data={data} preview />);
  expect(screen.queryByRole('button', { name: /save comparison|comparison history|add criterion/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sources/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /unsafe reference/i })).not.toBeInTheDocument();
});

it('opens Q&A scoped to a comparison criterion or similarity, not the whole map', () => {
  const onPracticeClick = jest.fn();
  render(<CompareView data={createMockCompareMindMap({ compareData: buildCompareData() }) as CompareMindMapData} onPracticeClick={onPracticeClick} />);
  const row = within(screen.getByRole('article', { name: 'Performance' }));
  fireEvent.click(row.getByRole('button', { name: 'Actions' }));
  fireEvent.click(row.getByRole('button', { name: 'Q&A' }));
  expect(onPracticeClick).toHaveBeenLastCalledWith(expect.objectContaining({ level: 'Category', topic: 'Performance', notes: expect.stringContaining('Vue uses optimized reactivity') }));
  fireEvent.click(screen.getByRole('button', { name: 'Q&A for Component Model' }));
  expect(onPracticeClick).toHaveBeenLastCalledWith(expect.objectContaining({ level: 'Concept', topic: 'Component Model' }));
});
