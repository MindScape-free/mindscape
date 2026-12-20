import { z } from 'zod';
import { orchestrate } from '@/ai/providers/orchestrator';
import { checkRateLimit } from '@/lib/rate-limit';
import { verifyAdminRequest } from '@/lib/supabase-server';
import { withAgentExecution } from '@/server/agents/agent-execution';
import { AgentRoutingError } from '@/server/agents/model-catalog';
import { AGENT_AUTO_CATEGORIES, AGENT_PROVIDERS } from '@/types/agents';

export const runtime = 'nodejs';
export const maxDuration = 30;
const TIMEOUT_MS = 20_000;
const MAX_BODY_BYTES = 8192;
const input = z.object({
  category: z.enum(AGENT_AUTO_CATEGORIES),
  provider: z.enum(AGENT_PROVIDERS),
  brief: z.string().trim().min(1).max(1000),
}).strict();
const output = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(240).default(''),
  systemPrompt: z.string().trim().min(1).max(2000),
  // The shared JSON post-processor supplies a default icon. It is not part of an AI draft.
  icon: z.unknown().optional(),
}).strict().transform(({ name, description, systemPrompt }) => ({ name, description, systemPrompt }));

function reply(body: object, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
}

class BriefTooLarge extends Error {}

async function readBrief(req: Request): Promise<unknown> {
  if (Number(req.headers.get('content-length')) > MAX_BODY_BYTES) throw new BriefTooLarge();
  if (!req.body) return null;
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw new BriefTooLarge();
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function POST(req: Request) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authorized || !auth.uid) return reply({ error: 'Admin access required.' }, auth.uid ? 403 : 401);

  let body: unknown;
  try {
    body = await readBrief(req);
  } catch (error) {
    return error instanceof BriefTooLarge
      ? reply({ error: 'Keep your brief under 1,000 characters.' }, 413)
      : reply({ error: 'Enter a valid agent brief.' }, 400);
  }
  const parsed = input.safeParse(body);
  if (!parsed.success) return reply({ error: 'Choose a job and provider, and enter a brief of up to 1,000 characters.' }, 400);
  const { category, provider, brief } = parsed.data;

  const limit = await checkRateLimit(auth.uid, 'agentDraft');
  if (!limit.success) {
    return reply({ error: 'Too many drafts. Wait a minute or continue manually.' }, 429, {
      'Retry-After': String(Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))),
    });
  }

  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  const signal = AbortSignal.any([req.signal, deadline]);
  try {
    const result = await withAgentExecution(provider, category, '', () => orchestrate({
      systemPrompt: [
        'Draft an editable teaching persona for MindScape, a visual learning app.',
        'Use the brief only to infer the learning audience, tone, and teaching approach.',
        'Keep the supplied job fixed. For Chat, describe how to explain and answer; for Mind Map Builder, describe how to organize and explain concepts.',
        'Do not suggest tools, external actions, credentials, provider/model changes, or changing the app\'s output format.',
        'Return one JSON object with name (short and specific), description (one short sentence), and systemPrompt (two to five concise teaching instructions). No extra fields.',
      ].join('\n'),
      userPrompt: JSON.stringify({ job: category === 'chat' ? 'Chat' : 'Mind Map Builder', brief }),
      schema: output,
      strict: true,
      maxTokens: 1024,
      timeout: TIMEOUT_MS,
      signal,
      taskType: 'draft-agent-persona',
      userId: auth.uid,
    }, { verifiedUserId: auth.uid }));
    if (signal.aborted) signal.throwIfAborted();
    const draft = output.safeParse(result.content);
    if (!draft.success) return reply({ error: 'AI returned an incomplete draft. Try again or continue manually.' }, 502);
    return reply({ draft: draft.data });
  } catch (error) {
    if (req.signal.aborted) return reply({ error: 'Draft cancelled.' }, 499);
    if (deadline.aborted) return reply({ error: 'Drafting timed out. Try again or continue manually.' }, 504);
    if (error instanceof AgentRoutingError) {
      return reply({ error: `${error.message} You can still create the draft manually.` }, 503);
    }
    return reply({ error: 'Could not draft with AI. Try again or continue manually.' }, 502);
  }
}
