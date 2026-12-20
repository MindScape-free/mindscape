import type { ChatMessage } from '@/types/chat';
import { normalizeLegacyNodeQA } from '@/lib/practice-scope';

export function buildChatHistory(messages: readonly Pick<ChatMessage, 'role' | 'content'>[]) {
  return messages.slice(-10).map(({ role, content }) => ({
    role: role === 'ai' ? 'assistant' as const : 'user' as const,
    content,
  }));
}

/** Legacy chats have no reply ID. Ignore interleaved chat cards, but never cross another answer. */
export function findChatReplyPrompt(messages: readonly ChatMessage[], replyIndex: number): number {
  const reply = messages[replyIndex];
  if (reply?.role !== 'ai' || reply.type !== 'text') return -1;
  if (reply.replyToMessageId) {
    return messages.findIndex((message, index) =>
      index < replyIndex && message.id === reply.replyToMessageId && message.role === 'user' && message.type === 'text'
    );
  }
  for (let index = replyIndex - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.type === 'text') return message.role === 'user' ? index : -1;
  }
  return -1;
}

/** Older records may lack a message ID. Keep valid IDs stable and repair ambiguous keys on load. */
export function normalizeSavedChatMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  const knownIds = new Set(messages.map(message => message?.id).filter(Boolean));
  const usedIds = new Set<string>();
  return messages.flatMap((message, index) => {
    if (!message || (message.role !== 'user' && message.role !== 'ai')) return [];
    let id = message.id;
    if (typeof id !== 'string' || !id.trim() || usedIds.has(id)) {
      id = `legacy-message-${index}`;
      while (knownIds.has(id) || usedIds.has(id)) id += '-';
    }
    usedIds.add(id);
    return [normalizeLegacyNodeQA(id === message.id ? message : { ...message, id })];
  });
}
