import type { MindMapData } from '@/types/mind-map';
import type { AIActionOptions } from '@/app/actions/core-actions';
import type { GenerateMindMapFromImageInput } from '@/app/actions/generation';
import type { GenerateMindMapInput } from '@/ai/flows/generate-mind-map';
import type { GenerateMindMapFromTextInput } from '@/ai/schemas/generate-mind-map-from-text-schema';
import type { generateMindMapFromWebsiteAction } from '@/app/actions/generation';
import {
  isMapGenerationLogEvent,
  isMapGenerationPartial,
  isMapGenerationStage,
  type MapGenerationLogEvent,
  type MapGenerationPartial,
  type MapGenerationStage,
} from './map-generation-progress';

type LinkInput = Parameters<typeof generateMindMapFromWebsiteAction>[0];
type Inputs = {
  topic: GenerateMindMapInput & { useSearch?: boolean };
  text: GenerateMindMapFromTextInput;
  pdf: GenerateMindMapFromTextInput;
  image: GenerateMindMapFromImageInput;
  website: LinkInput;
  youtube: LinkInput;
  'guest-topic': { topic: string };
  'guest-text': { text: string; topic?: string };
  'guest-pdf': { text: string; topic?: string };
  'guest-image': { imageDataUri: string; topic?: string };
  'guest-website': { url: string; topic?: string };
  'guest-youtube': { url: string; topic?: string };
};

type Result = { data: MindMapData | null; error: string | null };

export async function readMapGeneration(
  response: Response,
  onStage: (stage: MapGenerationStage) => void,
  onEvent?: (event: MapGenerationLogEvent) => void,
  onPartial?: (partial: MapGenerationPartial) => void,
): Promise<Result> {
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const error = await response.json().catch(() => null);
    return { data: null, error: typeof error?.error === 'string' ? error.error : 'Could not start map generation. Try again.' };
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      if (pending.length > 16_000_000) break;
      let end = pending.indexOf('\n');
      while (end !== -1) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        if (line) {
          const event = JSON.parse(line);
          if (event.type === 'stage' && isMapGenerationStage(event.stage)) onStage(event.stage);
          if (event.type === 'event' && isMapGenerationLogEvent(event.event)) onEvent?.(event.event);
          if (event.type === 'partial' && isMapGenerationPartial(event.partial)) onPartial?.(event.partial);
          if (event.type === 'result') return event.result;
        }
        end = pending.indexOf('\n');
      }
    }
  } catch { /* An interrupted response is not permission to resubmit. */ }
  finally { void reader.cancel().catch(() => {}); }
  return { data: null, error: 'The connection ended before the mind map was ready. Try again.' };
}

export async function requestMapGeneration<K extends keyof Inputs>(
  kind: K,
  input: Inputs[K],
  options: AIActionOptions | undefined,
  onStage: (stage: MapGenerationStage) => void,
  signal?: AbortSignal,
  onEvent?: (event: MapGenerationLogEvent) => void,
  onPartial?: (partial: MapGenerationPartial) => void,
  agentId?: string,
): Promise<Result> {
  onStage('preparing');
  const response = await fetch('/api/map-generation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, input, ...(agentId ? { agentId } : { options }) }),
    signal,
  });
  return readMapGeneration(response, onStage, onEvent, onPartial);
}
