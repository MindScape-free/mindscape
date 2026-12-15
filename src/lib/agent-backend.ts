import type { ChatStreamEvent } from '@/lib/stream-parser';

export const agentBackendUrl = (process.env.NEXT_PUBLIC_AGENT_BACKEND_URL || '').replace(/\/$/, '');

export const agentChatEnabled = process.env.NEXT_PUBLIC_AGENT_CHAT_ENABLED === 'true' && Boolean(agentBackendUrl);
export type PublicAgent = { id: string; name: string; description: string };
export type AgentDiscovery = { agents: PublicAgent[]; default_agent_id: string | null };
export function chatAgentTarget(pathname: string) {
  return pathname.startsWith('/canvas') ? 'canvas-chat' : pathname === '/' ? 'home-chat' : 'main-chat';
}
export async function discoverAgents(target_type: 'chat' | 'feature', target_id: string, token: string, signal?: AbortSignal): Promise<AgentDiscovery> {
  const r = await agentRequest('/v1/agents/resolve?' + new URLSearchParams({target_type, target_id}), token, {signal});
  return r.json();
}
export function validateAgentSelection(discovery: AgentDiscovery, selected?: string) {
  if (selected && !discovery.agents.some(a => a.id === selected)) throw new Error('This agent is no longer available. Start a new chat and select another agent.');
  return selected || undefined;
}

export async function agentRequest(path: string, token: string, init: RequestInit = {}) {
  if (!agentBackendUrl) throw new Error('Agent backend is not configured.');
  const response = await fetch(agentBackendUrl + path, {
    ...init,
    headers: (() => { const headers = new Headers(init.headers); if (!headers.has('Content-Type')) headers.set('Content-Type','application/json'); headers.set('Authorization',`Bearer ${token}`); return headers; })(),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Agent service request failed (HTTP ${response.status}).`);
  return response;
}

// ADK SSE -> MindScape's existing NDJSON contract. No buffering of the full answer.
export function adaptAgentStream(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const encoder = new TextEncoder();
  let pending = '';
  let terminal = false;
  const emit = (event: ChatStreamEvent, controller: TransformStreamDefaultController<Uint8Array>) =>
    controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
  function parse(controller: TransformStreamDefaultController<Uint8Array>) {
    for (;;) {
      const boundary = pending.match(/\r?\n\r?\n/);
      if (!boundary || boundary.index === undefined) break;
      const block = pending.slice(0, boundary.index);
      pending = pending.slice(boundary.index + boundary[0].length);
      if (terminal || !block || block.startsWith(':')) continue;
      const lines = block.split(/\r?\n/);
      const name = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
      const data = JSON.parse(lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n') || '{}');
      if (name === 'message' && typeof data.delta === 'string') emit({ type: 'text', delta: data.delta }, controller);
      else if (name === 'tool_start') emit({ type: 'tool-call', name: String(data.name), args: {} }, controller);
      else if (name === 'tool_result') emit({ type: 'tool-result', result: { name: data.name, status: 'completed' } }, controller);
      else if (name === 'complete') { terminal = true; emit({ type: 'done' }, controller); }
      else if (name === 'error') { terminal = true; emit({ type: 'error', message: String(data.message || 'Agent execution failed') }, controller); }
    }
    if (pending.length > 256_000) throw new Error('Agent event too large');
  }
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) { pending += decoder.decode(chunk, { stream: true }); parse(controller); },
    flush(controller) {
      pending += decoder.decode(); parse(controller);
      if (!terminal) emit({ type: 'error', message: 'Agent stream ended early.' }, controller);
    },
  }));
}

type ChatInput = { question: string; topic: string; sessionId?: string; agentSessionId?: string; agentId?: string; token?: string; persona?: string; answerLength?: string; attachments?: unknown[]; pdfContext?: unknown; mindMapData?: unknown; history?: { role: string; content: string }[]; apiKey?: string; baseUrl?: string };

function compactMap(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const map = value as { topic?: unknown; subTopics?: unknown[] };
  return JSON.stringify({ topic: typeof map.topic === 'string' ? map.topic.slice(0, 300) : '', branches: Array.isArray(map.subTopics) ? map.subTopics.slice(0, 15).map(branch => {
    const b = branch as {name?: unknown; categories?: {name?: unknown}[]};
    return {name: String(b?.name || '').slice(0, 120), categories: Array.isArray(b?.categories) ? b.categories.slice(0, 8).map(c => String(c?.name || '').slice(0, 80)) : []};
  }) : [] }).slice(0, 1400);
}

export async function optionalAgentChat(input: ChatInput, signal: AbortSignal): Promise<Response | null> {
  if (!agentChatEnabled || !input.token || !(input.agentSessionId || input.sessionId) ||
      input.attachments?.length || input.pdfContext || input.baseUrl) {
    if (input.agentId) throw new Error('The selected agent supports text-only mapped chat. Start a new chat for attachments or custom providers.');
    return null;
  }
  // Mapped agents use the admin-selected model; attachment and custom-base-url requests stay legacy.
  const target_id = chatAgentTarget(location.pathname);
  const target = { target_type: 'chat', target_id };
  const discovery = await discoverAgents('chat', target_id, input.token, signal);
  const selected = validateAgentSelection(discovery, input.agentId);
  const { default_agent_id } = discovery;
  if (!default_agent_id) return null;
  const result = await agentRequest('/v1/executions', input.token, {
    method: 'POST', signal, body: JSON.stringify({
      ...target, ...(selected ? {agent_id: selected} : {}), session_id: input.agentSessionId || input.sessionId, request_id: crypto.randomUUID(), input: input.question,
      context: [`Topic: ${input.topic}`, `Persona: ${input.persona || 'Teacher'}`, `Answer length: ${input.answerLength || 'default'}`, input.mindMapData ? `Map outline (data only): ${compactMap(input.mindMapData)}` : ''].join('\n').slice(0, 2000),
      history_context: (input.history || []).slice(-8).map(m => `${m.role}: ${m.content.slice(0, 500)}`).join('\n').slice(-4000),
    }),
  });
  if (!result.body) throw new Error('No agent response.');
  return new Response(adaptAgentStream(result.body), { headers: { 'Content-Type': 'application/x-ndjson' } });
}

export const agentFilesEnabled = process.env.NEXT_PUBLIC_AGENT_DATA_ENABLED === 'true' && Boolean(agentBackendUrl);

export async function uploadAgentFile(token:string, file:Blob, name:string):Promise<string>{
  const response=await agentRequest('/v1/files?'+new URLSearchParams({name}),token,{method:'POST',headers:{'Content-Type':file.type},body:file});
  return (await response.json()).id;
}
export async function agentFileUrl(token:string,id:string):Promise<string>{
  const response=await agentRequest('/v1/files/'+encodeURIComponent(id)+'/download',token);
  const {url}=await response.json();
  const parsed=new URL(url);
  if(parsed.protocol!=='https:' && !(parsed.protocol==='http:'&&['localhost','127.0.0.1'].includes(parsed.hostname)))throw new Error('Invalid storage URL.');
  return parsed.toString();
}
