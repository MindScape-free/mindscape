import 'server-only';
import { randomUUID } from 'node:crypto';
import { getAgentAccessToken } from '@/lib/require-auth';
import { adaptAgentStream } from '@/lib/agent-backend';
import { readChatStream } from '@/lib/stream-parser';

export async function mappedFeature(task: string, systemPrompt: string, userPrompt: string, schema: { parse: (value: unknown) => unknown }): Promise<{ data: unknown } | null> {
  const base = process.env.AGENT_BACKEND_URL?.replace(/\/$/, '');
  if (process.env.AGENT_FEATURES_ENABLED !== 'true' || !base || !['generate-mind-map', 'generate-quiz'].includes(task)) return null;
  if (systemPrompt.length + userPrompt.length > 9900) return null;
  const token = await getAgentAccessToken();
  if (!token) return null; // Guest workflows keep their existing path.
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const signal = AbortSignal.timeout(60_000);
  const target = {target_type: 'feature', target_id: task};
  const discovery = await fetch(base + '/v1/agents/resolve?' + new URLSearchParams(target), {headers, signal, cache: 'no-store'});
  if (!discovery.ok) throw new Error('Agent discovery failed');
  const {default_agent_id} = await discovery.json();
  if (!default_agent_id) return null;
  const response = await fetch(base + '/v1/executions', {
    method: 'POST', headers, signal, cache: 'no-store',
    body: JSON.stringify({...target,agent_id:default_agent_id,session_id:randomUUID(),request_id:randomUUID(),
      input: systemPrompt + '\n\n' + userPrompt}),
  });
  if (!response.ok || !response.body) throw new Error('Mapped feature execution failed');
  let output = '';
  await readChatStream(adaptAgentStream(response.body), {onText: text => {
    output += text;
    if (output.length > 256000) throw new Error('Agent output too large');
  }}, signal);
  // Preserve the existing workflow's schema; never return malformed model data to the UI.
  return {data: schema.parse(JSON.parse(output))};
}
