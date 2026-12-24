export type ChatStreamEvent =
  | { type: 'text' | 'reasoning'; delta: string }
  | { type: 'tool-call'; name: string; args: unknown }
  | { type: 'tool-result'; result: unknown }
  | { type: 'proposal'; proposal: unknown }
  | { type: 'error'; message: string }
  | { type: 'done' };

interface StreamEventHandlers {
  onText?: (text: string) => void;
  onReasoning?: (text: string) => void;
  onToolCall?: (call: { name: string; args: unknown }) => void;
  onToolResult?: (result: unknown) => void;
  onProposal?: (proposal: unknown) => void;
}

const invalidFrame = 'The chat response could not be read. Please try again.';

export function encodeChatStreamEvent(encoder: TextEncoder, event: ChatStreamEvent) {
  return encoder.encode(JSON.stringify(event) + '\n');
}

function parseFrame(line: string): ChatStreamEvent {
  let frame: unknown;
  try {
    frame = JSON.parse(line);
  } catch {
    throw new Error(invalidFrame);
  }

  if (typeof frame === 'object' && frame !== null && 'type' in frame) {
    switch (frame.type) {
      case 'text':
      case 'reasoning':
        if ('delta' in frame && typeof frame.delta === 'string') {
          return { type: frame.type, delta: frame.delta };
        }
        break;
      case 'tool-call':
        if ('name' in frame && typeof frame.name === 'string' && 'args' in frame) {
          return { type: frame.type, name: frame.name, args: frame.args };
        }
        break;
      case 'tool-result':
        if ('result' in frame) return { type: frame.type, result: frame.result };
        break;
      case 'proposal':
        if ('proposal' in frame) return { type: frame.type, proposal: frame.proposal };
        break;
      case 'error':
        if ('message' in frame && typeof frame.message === 'string' && frame.message.trim()) {
          return { type: frame.type, message: frame.message };
        }
        break;
      case 'done':
        return { type: frame.type };
    }
  }

  throw new Error(invalidFrame);
}

/** Read newline-delimited JSON frames, buffering incomplete lines across network reads. */
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  handlers: StreamEventHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const cancelRead = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', cancelRead, { once: true });

  let pending = '';
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) throw new Error('The chat response ended early. Please try again.');

      try {
        pending += decoder.decode(value, { stream: true });
      } catch {
        throw new Error(invalidFrame);
      }

      let start = 0;
      for (let end = pending.indexOf('\n'); end !== -1; end = pending.indexOf('\n', start)) {
        signal?.throwIfAborted();
        const event = parseFrame(pending.slice(start, end));
        start = end + 1;

        switch (event.type) {
          case 'text': handlers.onText?.(event.delta); break;
          case 'reasoning': handlers.onReasoning?.(event.delta); break;
          case 'tool-call': handlers.onToolCall?.({ name: event.name, args: event.args }); break;
          case 'tool-result': handlers.onToolResult?.(event.result); break;
          case 'proposal': handlers.onProposal?.(event.proposal); break;
          case 'error': throw new Error(event.message);
          case 'done': return;
        }
      }
      pending = pending.slice(start);
    }
  } finally {
    signal?.removeEventListener('abort', cancelRead);
    cancelRead();
    reader.releaseLock();
  }
}
