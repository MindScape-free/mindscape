import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AgentManagement from '@/components/admin/AgentManagement';
import { useAuth } from '@/lib/auth-context';
import { DEFAULT_AGENT_CATALOG, DEFAULT_BUILTIN_AGENTS } from '@/lib/agent-workspace';

jest.mock('@/lib/agent-backend', () => ({
  agentBackendUrl: 'https://agents.example.test',
  agentRequest: jest.fn(),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));

let originalFetch: typeof global.fetch;
beforeEach(() => {
  originalFetch = global.fetch;
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    isAdmin: true,
    isUserLoading: false,
    session: { access_token: 'test-session' },
  } as never);
});
afterEach(() => {
  global.fetch = originalFetch;
});

test('does not request admin data without permission', () => {
  const fetchSpy = jest.fn();
  global.fetch = fetchSpy;
  jest.mocked(useAuth).mockReturnValue({ isAdmin: false, isUserLoading: false } as never);
  render(<AgentManagement />);
  expect(screen.getByText('Access restricted.', { exact: false })).toBeVisible();
  expect(fetchSpy).not.toHaveBeenCalled();
});

test('keeps the agent list working even if catalog or ADK billing requests fail', async () => {
  global.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/admin/agents')) {
      return {
        ok: true,
        json: async () => ({
          agents: DEFAULT_BUILTIN_AGENTS,
          persisted: true,
          connectedProviders: { cloudflare: true, pollinations: true, openrouter: false },
        }),
      } as Response;
    }
    if (url.endsWith('/api/admin/agents/catalog')) {
      return { ok: false, status: 500, json: async () => ({ error: 'Catalog down' }) } as Response;
    }
    if (url.includes('/api/admin/agents/')) {
      return {
        ok: true,
        json: async () => ({ agent: DEFAULT_BUILTIN_AGENTS[0], history: [], persisted: true }),
      } as Response;
    }
    throw new Error('Network error');
  });

  render(<AgentManagement standalone />);
  expect(await screen.findByText(/Shared catalog failed to load/i)).toBeVisible();
  expect(screen.getByRole('button', { name: /Image Studio live/i })).toBeVisible();
});

test('supports add -> save draft -> test -> publish -> rollback lifecycle', async () => {
  let currentAgents = [...DEFAULT_BUILTIN_AGENTS];
  let historyList = [
    {
      id: 'hist-1',
      agentId: 'agent-custom-1',
      revision: 2,
      action: 'published',
      config: DEFAULT_BUILTIN_AGENTS[0].draftConfig,
      routing: { destinations: ['library-map-thumbnail'], access: 'authenticated', isDefault: false },
      actor: 'admin-1',
      createdAt: '2026-12-17T10:00:00.000Z',
    },
  ];

  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';

    if (url.endsWith('/api/admin/agents') && method === 'GET') {
      return {
        ok: true,
        json: async () => ({
          agents: currentAgents,
          persisted: true,
          connectedProviders: { cloudflare: true, pollinations: false, openrouter: false },
        }),
      } as Response;
    }
    if (url.endsWith('/api/admin/agents') && method === 'POST') {
      const created = {
        ...DEFAULT_BUILTIN_AGENTS[0],
        id: 'agent-custom-1',
        name: 'Cover Studio v2',
        status: 'draft' as const,
        isBuiltin: false,
        draftRevision: 1,
        lastTestedRevision: null,
        publishedConfig: null,
        publishedRevision: null,
      };
      currentAgents = [...currentAgents, created];
      return { ok: true, status: 201, json: async () => ({ id: created.id, agent: created }) } as Response;
    }
    if (url.endsWith('/api/admin/agents/catalog')) {
      return { ok: true, json: async () => ({ catalog: DEFAULT_AGENT_CATALOG, persisted: true }) } as Response;
    }
    if (url.endsWith('/api/admin/agents/agent-custom-1') && method === 'PUT') {
      const updated = {
        ...currentAgents.find(a => a.id === 'agent-custom-1')!,
        draftRevision: 2,
        lastTestedRevision: null,
      };
      currentAgents = currentAgents.map(a => (a.id === updated.id ? updated : a));
      return { ok: true, json: async () => ({ agent: updated, history: historyList, persisted: true }) } as Response;
    }
    if (url.endsWith('/api/admin/agents/agent-custom-1') && method === 'POST') {
      const body = JSON.parse(String(init?.body || '{}'));
      const target = currentAgents.find(a => a.id === 'agent-custom-1')!;
      if (body.action === 'test') {
        const tested = {
          ...target,
          lastTestedRevision: target.draftRevision,
          lastTestSummary: { ok: true, summary: 'Rendered 1024x576 image.', outputPreview: 'Refined prompt', testedAt: new Date().toISOString() },
        };
        currentAgents = currentAgents.map(a => (a.id === tested.id ? tested : a));
        return { ok: true, json: async () => ({ agent: tested, history: historyList, persisted: true }) } as Response;
      }
      if (body.action === 'publish') {
        const published = {
          ...target,
          status: 'live' as const,
          publishedRevision: target.draftRevision,
          publishedConfig: target.draftConfig,
        };
        currentAgents = currentAgents.map(a => (a.id === published.id ? published : a));
        return { ok: true, json: async () => ({ agent: published, history: historyList, persisted: true }) } as Response;
      }
      if (body.action === 'rollback') {
        const rolled = {
          ...target,
          draftRevision: 3,
          publishedRevision: 3,
        };
        currentAgents = currentAgents.map(a => (a.id === rolled.id ? rolled : a));
        historyList = [...historyList, { ...historyList[0], id: 'hist-2', revision: 3, action: 'rolled_back' }];
        return { ok: true, json: async () => ({ agent: rolled, history: historyList, persisted: true }) } as Response;
      }
    }
    if (url.includes('/api/admin/agents/')) {
      const id = decodeURIComponent(url.split('/').pop() || '');
      return {
        ok: true,
        json: async () => ({
          agent: currentAgents.find(a => a.id === id) || currentAgents[0],
          history: id === 'agent-custom-1' ? historyList : [],
          persisted: true,
        }),
      } as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  });

  render(<AgentManagement />);
  await screen.findByRole('button', { name: /Image Studio live/i });

  // Add draft agent
  fireEvent.click(screen.getByRole('button', { name: 'Add agent' }));
  fireEvent.change(await screen.findByLabelText('Agent name'), { target: { value: 'Cover Studio v2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));

  await screen.findByRole('heading', { name: 'Cover Studio v2' });
  expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();

  // Edit and save draft — must stay on Settings tab (not snap back to Overview)
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText('Agent name'), { target: { value: 'Cover Studio v2 Revised' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(screen.getByText(/Draft rev 2/)).toBeVisible());
  expect(screen.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-pressed', 'true');

  // Test draft
  fireEvent.click(screen.getByRole('button', { name: 'Test draft' }));
  fireEvent.click(screen.getByRole('button', { name: /Run test on rev 2/i }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled());

  // Publish
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  await waitFor(() => expect(screen.getByText(/Live rev 2/)).toBeVisible());

  // Rollback from History
  fireEvent.click(screen.getByRole('button', { name: 'History' }));
  fireEvent.click(screen.getByRole('button', { name: 'Roll back' }));
  await waitFor(() => expect(screen.getByText(/Live rev 3/)).toBeVisible());
});
