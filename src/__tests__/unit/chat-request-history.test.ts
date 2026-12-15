import { buildChatHistory } from '@/lib/chat-request-history';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('chat history request boundaries', () => {
  const panel = readFileSync(join(process.cwd(), 'src/components/chat-panel.tsx'), 'utf8');
  const history = (body: string) =>
    Array.from(body.matchAll(/history: (.*),\r?$/gm), ([, value]) => value);

  it('sends only prior turns for a new question', () => {
    const send = panel.split('const handleSend =')[1].split('startStream({')[1];
    expect(history(send)[0]).toBe('buildChatHistory(currentMessages)');
  });

  it('uses only turns before the question being regenerated', () => {
    const regenerate = panel.split('const handleRegenerate =')[1].split('startStream({')[1];
    expect(history(regenerate)[0]).toBe('buildChatHistory(messages.slice(0, userMessageIndex))');
  });
});

describe('buildChatHistory', () => {
  it('preserves chronological speaker roles and limits history to ten turns', () => {
    const messages = Array.from({ length: 12 }, (_, i) => ({
      content: String(i),
      role: (i % 2 === 0 ? 'user' : 'ai') as 'user' | 'ai',
    }));
    expect(buildChatHistory(messages)).toEqual(
      messages.slice(2).map(({ content, role }) => ({
        content, role: role === 'ai' ? 'assistant' : 'user',
      })),
    );
    expect(buildChatHistory([])).toEqual([]);
  });
});
