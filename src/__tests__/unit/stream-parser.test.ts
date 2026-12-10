/** @jest-environment node */
import { encodeChatStreamEvent, readChatStream } from '@/lib/stream-parser';
import type { ChatStreamEvent } from '@/lib/stream-parser';

const encoder = new TextEncoder();
const encode = (...events: ChatStreamEvent[]) =>
  new Uint8Array(Buffer.concat(events.map(event => encodeChatStreamEvent(encoder, event))));

function stream(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach(chunk => controller.enqueue(chunk));
      controller.close();
    },
  });
}

const prose = 'T: R: C: O: [ERROR] 🧭\n{"type":"error"}\r\n';
const reply = encode(
  { type: 'reasoning', delta: 'Think first' },
  { type: 'text', delta: prose },
  { type: 'tool-call', name: 'search', args: { query: 'T: R:' } },
  { type: 'tool-result', result: 42 },
  { type: 'text', delta: 'Done ✅' },
  { type: 'done' },
);

async function expectReply(chunks: Uint8Array[]) {
  const events: unknown[] = [];
  await readChatStream(stream(...chunks), {
    onReasoning: delta => events.push(['reasoning', delta]),
    onText: delta => events.push(['text', delta]),
    onToolCall: call => events.push(['call', call]),
    onToolResult: result => events.push(['result', result]),
  });
  expect(events).toEqual([
    ['reasoning', 'Think first'],
    ['text', prose],
    ['call', { name: 'search', args: { query: 'T: R:' } }],
    ['result', 42],
    ['text', 'Done ✅'],
  ]);
}

it('reads coalesced frames and preserves text at every byte split', async () => {
  await expectReply([reply]);
  for (let split = 1; split < reply.length; split++) {
    await expectReply([reply.slice(0, split), reply.slice(split)]);
  }
  await expectReply(Array.from(reply, byte => Uint8Array.of(byte)));
});

it('reports provider errors at every byte split without adding the message to the answer', async () => {
  const errorReply = encode(
    { type: 'text', delta: 'Partial answer' },
    { type: 'error', message: 'Provider disconnected 🛑' },
  );
  for (let split = 0; split < errorReply.length; split++) {
    const onText = jest.fn();
    await expect(readChatStream(stream(errorReply.slice(0, split), errorReply.slice(split)), { onText }))
      .rejects.toThrow('Provider disconnected 🛑');
    expect(onText.mock.calls).toEqual([['Partial answer']]);
  }
});

it.each(['[ERROR] Legacy provider failure\n', '{"type":"text","delta":7}\n', '{"type":"unexpected"}\n'])(
  'rejects invalid frames without rendering them',
  async frame => {
    const onText = jest.fn();
    await expect(readChatStream(stream(encoder.encode(frame)), { onText })).rejects.toThrow('could not be read');
    expect(onText).not.toHaveBeenCalled();
  },
);

it('rejects an early EOF with or without an incomplete trailing frame', async () => {
  const first = encode({ type: 'text', delta: 'Partial' });
  for (const tail of ['', '{"type":"done"}']) {
    const onText = jest.fn();
    await expect(readChatStream(stream(first, encoder.encode(tail)), { onText })).rejects.toThrow('ended early');
    expect(onText.mock.calls).toEqual([['Partial']]);
  }
});

it('propagates a transport failure', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.error(new Error('Connection lost')); },
  });
  await expect(readChatStream(body, {})).rejects.toThrow('Connection lost');
  expect(body.locked).toBe(false);
});

it('cancels a pending read on abort and releases the reader', async () => {
  const cancel = jest.fn();
  const body = new ReadableStream<Uint8Array>({ cancel });
  const controller = new AbortController();
  const pending = readChatStream(body, {}, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
});
