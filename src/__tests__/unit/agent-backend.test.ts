/** @jest-environment node */
import { adaptAgentStream, chatAgentTarget, validateAgentSelection } from '@/lib/agent-backend';
import { readChatStream } from '@/lib/stream-parser';

function bytes(value: string) {
  const encoded = new TextEncoder().encode(value);
  return new ReadableStream<Uint8Array>({ start(c) {
    for (const byte of encoded) c.enqueue(Uint8Array.of(byte));
    c.close();
  }});
}
it('preserves fragmented UTF-8 SSE and terminal events', async () => {
  const onText = jest.fn();
  await readChatStream(adaptAgentStream(bytes(': heartbeat\n\nevent: message\ndata: {"delta":"Hello 🧠"}\n\nevent: complete\ndata: {}\n\n')), {onText});
  expect(onText).toHaveBeenCalledWith('Hello 🧠');
});
it('reports truncated streams as errors', async () => {
  await expect(readChatStream(adaptAgentStream(bytes('event: message\ndata: {"delta":"partial"}\n\n')), {})).rejects.toThrow('ended early');
});
it('does not display service error as model text', async () => {
  const onText = jest.fn();
  await expect(readChatStream(adaptAgentStream(bytes('event: error\ndata: {"message":"failed"}\n\n')), {onText})).rejects.toThrow('failed');
  expect(onText).not.toHaveBeenCalled();
});

it('scopes agent discovery to the current chat surface', () => {
  expect(chatAgentTarget('/')).toBe('home-chat');
  expect(chatAgentTarget('/canvas')).toBe('canvas-chat');
  expect(chatAgentTarget('/library')).toBe('main-chat');
});
it('only accepts explicit agents returned by authorized discovery', () => {
  const discovery = {agents:[{id:'a',name:'Tutor',description:'Study assistant'}],default_agent_id:'a'};
  expect(validateAgentSelection(discovery,'a')).toBe('a');
  expect(validateAgentSelection(discovery)).toBeUndefined();
  expect(()=>validateAgentSelection(discovery,'hidden')).toThrow('no longer available');
});
