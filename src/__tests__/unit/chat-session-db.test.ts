/** @jest-environment node */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { deleteChatSession, saveChatSession } from '@/lib/supabase-db';
import type { ChatSession } from '@/types/chat';

const session: ChatSession = {
  id: 'existing', mapId: null, mapTitle: 'General', title: 'Example', messages: [],
  weakTags: [], quizHistory: [], createdAt: 1000, updatedAt: 2000,
};

function clientWithResponse(response: Response) {
  const fetchMock = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>().mockResolvedValue(response);
  const client = createClient('https://db.example.test', 'fixture-key', {
    global: { fetch: fetchMock },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, fetchMock };
}

it('uses owner-scoped updates and refuses to recreate a missing session', async () => {
  const { client, fetchMock } = clientWithResponse(Response.json([]));
  await expect(saveChatSession(client, 'owner', session, false)).rejects.toThrow('no longer exists');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, request] = fetchMock.mock.calls[0];
  expect(request?.method).toBe('PATCH');
  expect(new URL(String(url)).searchParams.get('id')).toBe('eq.existing');
  expect(new URL(String(url)).searchParams.get('user_id')).toBe('eq.owner');
});

it.each([
  ['save', (client: SupabaseClient) => saveChatSession(client, 'owner', session, false)],
  ['delete', (client: SupabaseClient) => deleteChatSession(client, 'owner', session.id)],
] as const)('propagates a Supabase %s error even when fetch resolves', async (_operation, write) => {
  const { client } = clientWithResponse(Response.json({ message: 'permission denied', code: '42501' }, { status: 403 }));
  await expect(write(client)).rejects.toMatchObject({ code: '42501', message: 'permission denied' });
});
