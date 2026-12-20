import { collectChatPins } from '@/lib/chat-pins';
import type { ChatSession, PinnedMessage } from '@/types/chat';

const parseSession = (id: string, mapId: string | null, pinnedAt = 200): ChatSession => ({
  id, mapId, mapTitle: 'Learning', title: 'General Conversation', weakTags: [], quizHistory: [],
  createdAt: 1, updatedAt: 2,
  messages: [
    { id: 'question', type: 'text', role: 'user', content: 'How does it work?', timestamp: 100 },
    { id: 'response', type: 'text', role: 'ai', content: 'A helpful answer.', timestamp: 101, isPinned: true, pinnedAt },
  ],
});

it('lists replies from saved conversations, including persisted pins created before pinnedAt was set', () => {
  const general = parseSession('general', null);
  delete general.messages[1].pinnedAt;
  const other = parseSession('another', 'some-map', 300);
  const listed = collectChatPins([general, other]);
  expect(listed.map(row => row.pin.sessionId)).toEqual(['another', 'general']);
  expect(listed[1].pin).toMatchObject({ createdAt: 101, question: { content: 'How does it work?' }, response: { content: 'A helpful answer.' } });
  expect(listed[1].chatSources).toEqual([{ sessionId: 'general', messageId: 'response' }]);
});

it('deduplicates a map snapshot against its own chat session, not another map with the same message ID', () => {
  const pin: PinnedMessage = { id: 'map-pin', sessionId: 'map-a', createdAt: 500,
    response: { messageId: 'response', role: 'ai', content: 'Snapshot', timestamp: 101 } };
  const listed = collectChatPins([parseSession('a', 'map-a'), parseSession('b', 'map-b')], [{ mapId: 'map-a', pin }]);
  expect(listed.map(row => row.pin.id)).toEqual(['map-pin', 'chat:b:response']);
  expect(listed[0].chatSources).toEqual([{ sessionId: 'a', messageId: 'response' }]);
});
