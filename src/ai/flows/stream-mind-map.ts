import { jsonrepair } from 'jsonrepair';
import type { ZodTypeAny, z } from 'zod';
import type { AIProvider } from '@/ai/client-dispatcher';
import { orchestrateStream } from '@/ai/providers/orchestrator';
import {
  getMapGenerationSignal,
  hasMapGenerationPartialListener,
  reportMapGenerationPartial,
} from '@/lib/map-generation-progress-server';
import { extractPartialMindMap } from '@/lib/partial-mind-map';
import { getAgentExecution } from '@/server/agents/agent-execution';

export interface StreamMindMapJsonOptions<S extends ZodTypeAny> {
  systemPrompt: string;
  userPrompt: string;
  schema: S;
  strict?: boolean;
  maxTokens?: number;
  images?: { inlineData: { mimeType: string; data: string } }[];
  provider?: AIProvider;
  apiKey?: string;
  apiKeys?: Record<string, string>;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  model?: string;
  capability?: 'fast' | 'creative' | 'reasoning' | 'coding';
  timeout?: number;
  freeOnly?: boolean;
  taskType: string;
}

/**
 * Streams a structured mind-map JSON response via the orchestrator and emits
 * throttled partial previews to the live Canvas UI.
 *
 * Returns `null` when streaming is inactive or fails for standard (non-agent)
 * runs so callers can fall back seamlessly to non-streaming `generateContent()`.
 */
export async function tryStreamMindMapJson<S extends ZodTypeAny>(
  options: StreamMindMapJsonOptions<S>,
): Promise<z.infer<S> | null> {
  if (!hasMapGenerationPartialListener()) return null;

  const agentRun = getAgentExecution()?.category === 'mindmap';
  try {
    let buffer = '';
    let lastEmitMs = 0;
    let lastSignature = '';

    const streamRes = await orchestrateStream(
      {
        systemPrompt: `${options.systemPrompt}\n\nPlease respond with a valid JSON object matching the requested schema.`,
        userPrompt: options.userPrompt,
        images: options.images,
        schema: options.schema,
        strict: options.strict ?? true,
        maxTokens: options.maxTokens,
        baseUrl: options.baseUrl,
        model: options.model,
        capability: options.capability,
        apiKey: options.apiKey,
        timeout: options.timeout,
        taskType: options.taskType,
        freeOnly: options.freeOnly,
      },
      chunk => {
        if (chunk.done || !chunk.text) return;
        buffer += chunk.text;
        const now = Date.now();
        if (now - lastEmitMs < 250) return;
        lastEmitMs = now;
        const partial = extractPartialMindMap(buffer);
        if (!partial) return;
        const sig = JSON.stringify(partial);
        if (sig !== lastSignature) {
          lastSignature = sig;
          reportMapGenerationPartial(partial);
        }
      },
      {
        providerOverride: options.provider,
        apiKeys: options.apiKeys,
        baseUrls: options.baseUrls,
        taskType: options.taskType,
        freeOnly: options.freeOnly,
      },
    );

    const rawText = (streamRes.raw || buffer).trim();
    const jsonStart = rawText.indexOf('{');
    const cleaned = jsonStart >= 0 ? rawText.slice(jsonStart) : rawText;
    const parsed = JSON.parse(jsonrepair(cleaned));
    const validated = options.schema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }

    if (agentRun) {
      throw new Error('The selected Agent returned an invalid map. Retry or select another Agent.');
    }
    return null;
  } catch (streamErr) {
    getMapGenerationSignal()?.throwIfAborted();
    if (agentRun) throw streamErr;
    console.warn(
      `[${options.taskType}] Progressive stream fallback to standard call:`,
      streamErr instanceof Error ? streamErr.message : 'unknown',
    );
    return null;
  }
}
