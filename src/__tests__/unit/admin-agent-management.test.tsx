import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AgentManagement from '@/components/admin/AgentManagement';
import { agentRequest } from '@/lib/agent-backend';
import { useAuth } from '@/lib/auth-context';

jest.mock('@/lib/agent-backend', () => ({
  agentBackendUrl: 'https://agents.example.test',
  agentRequest: jest.fn(),
  adaptAgentStream: jest.fn(),
}));
jest.mock('@/lib/auth-context', () => ({ useAuth: jest.fn() }));

const saved = { id: 'fixture-agent', name: 'Study guide', model: 'test-model', enabled: false, instruction: 'Explain clearly' };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({ isAdmin: true, isUserLoading: false, session: { access_token: 'test-session' } } as never);
  jest.mocked(agentRequest).mockImplementation(async (path, _token, init) => ({
    json: async () => init?.method ? { id: saved.id } : path.endsWith('/agents') ? [saved] : [],
  }) as Response);
});

test('opens routing and keeps the selected agent and existing endpoints', async () => {
  render(<AgentManagement />);
  fireEvent.click(await screen.findByRole('button', { name: 'Study guide Disabled' }));
  fireEvent.click(screen.getByRole('button', { name: 'Routing' }));
  expect(screen.getByLabelText('Agent')).toHaveValue(saved.id);
  fireEvent.change(screen.getByLabelText('Target identifier'), { target: { value: 'canvas-chat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save mapping' }));
  await waitFor(() => expect(agentRequest).toHaveBeenCalledWith('/v1/admin/mappings', 'test-session', expect.objectContaining({ method: 'POST', body: expect.stringContaining('canvas-chat') })));
});

test('the form updates the existing JSON payload without dropping the model alias', async () => {
  render(<AgentManagement />);
  fireEvent.click(await screen.findByRole('button', { name: 'Study guide Disabled' }));
  fireEvent.change(screen.getByLabelText('Agent name'), { target: { value: 'Revised study guide' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save agent' }));
  await waitFor(() => expect(agentRequest).toHaveBeenCalledWith('/v1/admin/agents/fixture-agent', 'test-session', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ name: 'Revised study guide', model: 'test-model', enabled: false, instruction: 'Explain clearly' }),
  })));
});

test('does not request admin data without permission', () => {
  jest.mocked(useAuth).mockReturnValue({ isAdmin: false, isUserLoading: false } as never);
  render(<AgentManagement />);
  expect(screen.getByText('Access restricted.', { exact: false })).toBeVisible();
  expect(agentRequest).not.toHaveBeenCalled();
});
