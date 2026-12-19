import { z } from 'zod';
import {
  generateMindMapAction, generateMindMapFromTextAction, generateMindMapFromPdfAction,
  generateMindMapFromImageAction, generateMindMapFromWebsiteAction, generateYouTubeMindMapAction,
} from '@/app/actions/generation';
import {
  ghostGenerateMindMap, ghostGenerateFromText, ghostGenerateFromPdf,
  ghostGenerateFromImage, ghostGenerateFromWebsite, ghostGenerateFromYouTube,
} from '@/app/ghost-actions';
import { withMapGenerationProgress } from '@/lib/map-generation-progress-server';
import type { MapGenerationStage } from '@/lib/map-generation-progress';
import { verifyApiUser } from '@/lib/supabase-server';
import { runWithVerifiedUserId } from '@/lib/require-auth';

export const runtime = 'nodejs';
export const maxDuration = 180;

const MAX_BYTES = 16 * 1024 * 1024;
const optionsSchema = z.object({
  provider: z.enum(['freellmapi', 'openrouter', 'nvidia', 'pollinations']).optional(),
  model: z.string().max(256).optional(),
  apiKey: z.string().max(4096).optional(),
}).optional();
const common = z.object({
  targetLang: z.string().max(80).optional(),
  persona: z.string().max(300).optional(),
  context: z.string().max(1_000_000).optional(),
  sessionId: z.string().max(256).optional(),
});
const depth = z.enum(['low', 'medium', 'deep', 'auto']).optional().transform(value => value === 'auto' ? undefined : value);
const topic = common.extend({
  topic: z.string().max(2000), parentTopic: z.string().max(2000).optional(),
  useSearch: z.boolean().optional(), depth: z.enum(['quick', 'balanced', 'detailed', 'auto']).optional().transform(value => value === 'auto' ? undefined : value),
});
const text = common.extend({ text: z.string().max(1_000_000), depth: z.enum(['low', 'medium', 'deep', 'auto']).default('auto') });
const image = common.extend({ imageDataUri: z.string().max(15 * 1024 * 1024), depth });
const link = common.extend({ url: z.string().max(2048), depth });
const guest = z.object({ topic: z.string().max(2000).optional() });

const schema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('topic'), input: topic, options: optionsSchema }),
  z.object({ kind: z.literal('text'), input: text, options: optionsSchema }),
  z.object({ kind: z.literal('pdf'), input: text, options: optionsSchema }),
  z.object({ kind: z.literal('image'), input: image, options: optionsSchema }),
  z.object({ kind: z.literal('website'), input: link, options: optionsSchema }),
  z.object({ kind: z.literal('youtube'), input: link, options: optionsSchema }),
  z.object({ kind: z.literal('guest-topic'), input: z.object({ topic: z.string().max(2000) }) }),
  z.object({ kind: z.literal('guest-text'), input: guest.extend({ text: z.string().max(1_000_000) }) }),
  z.object({ kind: z.literal('guest-pdf'), input: guest.extend({ text: z.string().max(1_000_000) }) }),
  z.object({ kind: z.literal('guest-image'), input: guest.extend({ imageDataUri: z.string().max(15 * 1024 * 1024) }) }),
  z.object({ kind: z.literal('guest-website'), input: guest.extend({ url: z.string().max(2048) }) }),
  z.object({ kind: z.literal('guest-youtube'), input: guest.extend({ url: z.string().max(2048) }) }),
]);

function generate(job: z.infer<typeof schema>) {
  // The original actions still apply session checks, guest quotas and input limits.
  switch (job.kind) {
    case 'topic': return generateMindMapAction(job.input, job.options);
    case 'text': return generateMindMapFromTextAction(job.input, job.options);
    case 'pdf': return generateMindMapFromPdfAction(job.input, job.options);
    case 'image': return generateMindMapFromImageAction(job.input, job.options);
    case 'website': return generateMindMapFromWebsiteAction(job.input, job.options);
    case 'youtube': return generateYouTubeMindMapAction(job.input, job.options);
    case 'guest-topic': return ghostGenerateMindMap(job.input);
    case 'guest-text': return ghostGenerateFromText(job.input);
    case 'guest-pdf': return ghostGenerateFromPdf(job.input);
    case 'guest-image': return ghostGenerateFromImage(job.input);
    case 'guest-website': return ghostGenerateFromWebsite(job.input);
    case 'guest-youtube': return ghostGenerateFromYouTube(job.input);
  }
}

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') return Response.json({ error: 'Request must come from MindScape.' }, { status: 403 });
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '') || !request.body) {
    return Response.json({ error: 'Expected a map request as JSON.' }, { status: 415 });
  }
  if (Number(request.headers.get('content-length')) > MAX_BYTES) {
    return Response.json({ error: 'The map request is too large.' }, { status: 413 });
  }

  const reader = request.body.getReader();
  let raw = '';
  try {
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BYTES) return Response.json({ error: 'The map request is too large.' }, { status: 413 });
      raw += decoder.decode(chunk.value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    return Response.json({ error: 'Could not read the map request.' }, { status: 400 });
  } finally {
    void reader.cancel().catch(() => {});
  }
  const job = (() => {
    try { return schema.safeParse(JSON.parse(raw)); } catch { return null; }
  })();
  if (!job?.success) return Response.json({ error: 'This map request has invalid inputs.' }, { status: 400 });

  const isGuest = job.data.kind.startsWith('guest-');
  let verifiedUserId: string | null = null;
  if (!isGuest) {
    const auth = await verifyApiUser(request);
    if (!auth.authorized || !auth.uid) {
      return Response.json({ error: 'Authentication required. Please sign in.' }, { status: 401 });
    }
    verifiedUserId = auth.uid;
  }

  let cancelled = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let last: MapGenerationStage | undefined;
      const send = (event: object) => {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
      };
      const report = (stage: MapGenerationStage) => {
        if (last === stage) return;
        last = stage;
        send({ type: 'stage', stage });
      };
      const sendEvent = (event: unknown) => {
        send({ type: 'event', event });
      };
      const sendPartial = (partial: unknown) => {
        send({ type: 'partial', partial });
      };
      const runJob = () => (verifiedUserId
        ? runWithVerifiedUserId(verifiedUserId, () => generate(job.data))
        : generate(job.data));
      void withMapGenerationProgress(report, async () => {
        report('preparing');
        try {
          const { data, error } = await runJob();
          send({ type: 'result', result: { data, error } });
        } catch {
          send({ type: 'result', result: { data: null, error: 'Could not generate the mind map. Try again.' } });
        } finally {
          if (!cancelled) controller.close();
        }
      }, sendEvent, sendPartial);
    },
    cancel() { cancelled = true; },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
