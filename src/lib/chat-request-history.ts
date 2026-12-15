import type { ChatMessage } from '@/types/chat';

export function buildChatHistory(messages: readonly Pick<ChatMessage, 'role' | 'content'>[]) {
  return messages.slice(-10).map(({ role, content }) => ({
    role: role === 'ai' ? 'assistant' as const : 'user' as const,
    content,
  }));
}
