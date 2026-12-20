/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LibraryClient } from '@/app/library/LibraryClient';

const mockSuggestRelatedTopics = jest.fn().mockResolvedValue({ topics: ['Orbital Mechanics', 'Exoplanets'] });
const mockGenerateRelatedQuestions = jest.fn().mockResolvedValue({ data: { questions: ['Hidden question?'] } });
const mockRefreshBalance = jest.fn();

const sampleMap = {
  id: 'map-1',
  topic: 'Solar System',
  summary: 'Overview of planets and moons orbiting the Sun.',
  mode: 'single',
  depth: 'medium',
  ai_persona: 'Teacher',
  node_count: 12,
  is_public: false,
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
  content: { subTopics: [] },
};

const mockSupabase: any = {
  from: () => {
    const result = { data: [sampleMap], error: null, count: 1 };
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      is: () => chain,
      or: () => chain,
      order: () => chain,
      range: () => chain,
      abortSignal: () => chain,
      single: () => Promise.resolve({ data: { content: { subTopics: [] }, mode: 'single' }, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (err: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return chain;
  },
};

jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'test@example.com' },
    supabase: mockSupabase,
    loading: false,
  }),
}));

jest.mock('@/contexts/ai-config-context', () => ({
  useAIConfig: () => ({
    config: { provider: 'pollinations' },
    refreshBalance: mockRefreshBalance,
  }),
}));

jest.mock('@/contexts/notification-context', () => ({
  useNotifications: () => ({
    addNotification: jest.fn(),
    updateNotification: jest.fn(),
  }),
}));

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: jest.fn(), dismiss: jest.fn(), toasts: [] }),
}));

jest.mock('@/app/actions/community', () => ({
  categorizeMindMapAction: jest.fn(),
  suggestRelatedTopicsAction: (...args: unknown[]) => mockSuggestRelatedTopics(...args),
  publishMindMapAction: jest.fn(),
  removeFromCommunityAction: jest.fn(),
}));

jest.mock('@/app/actions', () => ({
  enhanceImagePromptAction: jest.fn(),
  generateRelatedQuestionsAction: (...args: unknown[]) => mockGenerateRelatedQuestions(...args),
}));

beforeAll(() => {
  (global as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
});

it('Quick Details requests Related Topics only and skips unused related-questions AI call', async () => {
  render(<LibraryClient />);

  const previewTrigger = await screen.findByRole('button', { name: /Quick Details/i });
  mockRefreshBalance.mockClear();
  fireEvent.click(previewTrigger);

  await waitFor(() => {
    expect(mockSuggestRelatedTopics).toHaveBeenCalledTimes(1);
  });
  expect(await screen.findByText('Orbital Mechanics')).toBeInTheDocument();
  expect(screen.getByText('Exoplanets')).toBeInTheDocument();
  expect(mockGenerateRelatedQuestions).not.toHaveBeenCalled();
  expect(mockRefreshBalance).toHaveBeenCalled();
});
