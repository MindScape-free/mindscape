import { toDate, type ChatMessage, type ChatSession, type PinnedMessage, type PinnedMessageContent } from '@/types/chat';

type MapPin = { mapId: string; pin: PinnedMessage };
type ChatPinSource = { sessionId: string; messageId: string };
type ListedPin = { mapId?: string; pin: PinnedMessage; chatSources: ChatPinSource[] };

export function pinnedMessageId(pin: PinnedMessage) {
  return pin.response?.messageId || pin.soloMessage?.messageId || pin.question?.messageId;
}

function snapshot(message: ChatMessage): PinnedMessageContent {
  return { messageId: message.id, role: message.role, content: message.content, timestamp: message.timestamp };
}

/** All Pins joins the existing map snapshots with pins already saved in chat histories. */
export function collectChatPins(sessions: ChatSession[], mapPins: MapPin[] = []): ListedPin[] {
  const listed: ListedPin[] = mapPins.map(item => ({ ...item, chatSources: [] }));
  const mapIndex = new Map(listed.map(item => [JSON.stringify([item.mapId, pinnedMessageId(item.pin)]), item]));
  for (const session of sessions) {
    session.messages.forEach((message, index) => {
      if (!message.isPinned || message.type !== 'text') return;
      const chatSource = { sessionId: session.id, messageId: message.id };
      const existing = mapIndex.get(JSON.stringify([session.mapId, message.id]));
      if (existing) {
        existing.chatSources.push(chatSource);
        return;
      }
      const previous = session.messages[index - 1];
      const question = message.role === 'ai' && previous?.role === 'user' && previous.type === 'text' ? previous : undefined;
      const pin: PinnedMessage = {
        id: `chat:${session.id}:${message.id}`,
        sessionId: session.id,
        createdAt: message.pinnedAt ?? toDate(message.timestamp).getTime(),
        ...(question ? { question: snapshot(question), response: snapshot(message) } : { soloMessage: snapshot(message) }),
      };
      listed.push({ pin, chatSources: [chatSource] });
    });
  }
  return listed.sort((a, b) => b.pin.createdAt - a.pin.createdAt);
}
