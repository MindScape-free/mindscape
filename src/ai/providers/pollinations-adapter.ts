import { getMapGenerationSignal } from '@/lib/map-generation-progress-server';
/**
 * Pollinations AI Adapter
 *
 * Implements the IAIProvider interface for Pollinations.ai with its own
 * model selection, retry, JSON repair, and deep extraction logic
 * (the legacy generateContentWithPollinations client was removed).
 */

import {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIProviderCapability,
  ProviderHealthStatus,
  AIStreamCallback,
} from './types';
import { postProcess, isReasoningOnly } from './post-processor';
import { discoverFreePollinationsModel } from './pollinations-free-catalog';

// ── Health Tracking (internal to adapter) ──────────────────────────────

let successCount = 0;
let failureCount = 0;
let consecutiveFailures = 0;
let lastErrorAt: number | undefined;
const latencyWindow: number[] = [];
const MAX_WINDOW = 50;

function recordLatency(ms: number) {
  latencyWindow.push(ms);
  if (latencyWindow.length > MAX_WINDOW) latencyWindow.shift();
}

function getP95Latency(): number {
  if (latencyWindow.length === 0) return 0;
  const sorted = [...latencyWindow].sort((a, b) => a - b);
  const idx = Math.floor(sorted.length * 0.95);
  return sorted[Math.min(idx, sorted.length - 1)];
}

// ── Adapter Implementation ─────────────────────────────────────────────

export class PollinationsAdapter implements IAIProvider {
  readonly name = 'pollinations';

  private readonly BASE_URL = 'https://gen.pollinations.ai/v1/chat/completions';
  private readonly STREAM_URL = 'https://gen.pollinations.ai/v1/chat/completions';

  supports(capability: AIProviderCapability): boolean {
    return ['fast', 'creative', 'reasoning', 'coding'].includes(capability);
  }

  health(): ProviderHealthStatus {
    const total = successCount + failureCount;
    const rate = total > 0 ? successCount / total : 1;
    let status: 'healthy' | 'degraded' | 'down' = 'healthy';
    if (consecutiveFailures > 5) status = 'down';
    else if (consecutiveFailures > 2 || (total >= 5 && rate < 0.75)) status = 'degraded';

    return {
      status,
      successRate: rate,
      p95LatencyMs: getP95Latency(),
      lastErrorAt,
      consecutiveFailures,
      totalCalls: total,
    };
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    const startTime = Date.now();
    const attempt = request.attempt || 0;
    const model = request.exactModel && request.model ? request.model : await discoverFreePollinationsModel(request);

    try {
      const raw = await this.callAPI(request, model, attempt);

      // Reasoning-only check
      if (isReasoningOnly(raw, request.schema, attempt >= 1)) {
        throw new Error('Pollinations returned reasoning-only or empty data (retryable)');
      }

      // Post-process
      const { data, repairApplied, salvaged } = postProcess(raw, request.schema, request.strict);

      const latencyMs = Date.now() - startTime;
      recordLatency(latencyMs);
      successCount++;
      consecutiveFailures = 0;

      return {
        content: data,
        raw: typeof raw === 'string' ? raw : JSON.stringify(raw),
        provider: this.name,
        model,
        latencyMs,
        repairApplied,
        salvaged,
      };
    } catch (error: any) {
      getMapGenerationSignal()?.throwIfAborted();
      failureCount++;
      consecutiveFailures++;
      lastErrorAt = Date.now();
      recordLatency(Date.now() - startTime);
      throw error;
    }
  }

  async generateStream(request: AIRequest, onChunk: AIStreamCallback): Promise<AIResponse> {
    const startTime = Date.now();
    const model = request.exactModel && request.model ? request.model : await discoverFreePollinationsModel(request, true);
    const apiKey = request.apiKey;

    const messages = this.buildMessages(request);
    const body: any = {
      messages,
      model: request.exactModel ? model : model.trim().replace(/\s+/g, '-').toLowerCase(),
      stream: true,
      max_tokens: request.maxTokens || 2048,
    };
    if (request.schema) body.response_format = { type: 'json_object' };
    if (request.exactModel && request.temperature !== undefined) {
      body.temperature = request.temperature;
    }

    const controller = new AbortController();
    const { getEnv } = await import('@/lib/env');
    const timeout = request.timeout || getEnv().aiProviderTimeout || 120_000;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const headers: any = {
      'Content-Type': 'application/json',
    };
    if (apiKey && apiKey.trim() !== '') {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      const response = await fetch(this.STREAM_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal,
      });

      if (!response.ok) await this.handleErrorResponse(response);

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No readable stream');

      const decoder = new TextDecoder();
      let fullText = '';
      let actualModel = model;
      let buffer = '';
      let emittedDone = false;

      const processLine = (line: string): boolean => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) return false;

        const data = trimmed.slice(6).trim();
        if (data === '[DONE]') {
          emittedDone = true;
          onChunk({ text: '', done: true, model: actualModel });
          return true;
        }
        try {
          const parsed = JSON.parse(data);
          if (typeof parsed.model === 'string' && parsed.model.trim()) actualModel = parsed.model;
          const delta = parsed.choices?.[0]?.delta?.content || '';
          const reasoningDelta = parsed.choices?.[0]?.delta?.reasoning_content || '';
          if (delta || reasoningDelta) {
            fullText += delta;
            onChunk({ text: delta, reasoning: reasoningDelta, done: false, model: actualModel });
          }
        } catch { /* skip unparseable chunks */ }
        return false;
      };

      let streamDone = false;
      try {
        while (!streamDone) {
          const { done, value } = await reader.read();

          const chunk = decoder.decode(value || new Uint8Array(), { stream: !done });
          buffer += chunk;

          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep the last partial line in buffer

          for (const line of lines) {
            if (processLine(line)) {
              streamDone = true;
              break;
            }
          }

          if (done) break;
        }
      } finally {
        reader.releaseLock();
      }

      if (!streamDone && buffer.trim()) {
        processLine(buffer);
      }
      if (!emittedDone) {
        onChunk({ text: '', done: true, model: actualModel });
      }

      const latencyMs = Date.now() - startTime;
      recordLatency(latencyMs);
      successCount++;
      consecutiveFailures = 0;

      return {
        content: fullText,
        raw: fullText,
        provider: this.name,
        model: actualModel,
        latencyMs,
        repairApplied: false,
        salvaged: false,
      };
    } catch (fetchError: any) {
      getMapGenerationSignal()?.throwIfAborted();
      failureCount++;
      consecutiveFailures++;
      lastErrorAt = Date.now();
      recordLatency(Date.now() - startTime);
      if (fetchError.name === 'AbortError' && !request.signal?.aborted) {
        throw new Error(`Pollinations streaming timed out after ${timeout}ms`);
      }
      throw fetchError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // ── Internal API Call ──────────────────────────────────────────────

  private async callAPI(request: AIRequest, model: string, _attempt: number): Promise<any> {
    const apiKey = request.apiKey;

    const isStructured = request.schema || request.systemPrompt.toLowerCase().includes('json');
    const messages = this.buildMessages(request, isStructured);

    const body: any = {
      messages,
      model: request.exactModel ? model : model.trim().replace(/\s+/g, '-').toLowerCase(),
      stream: false,
    };

    // Response format
    if (request.schema) {
      body.response_format = { type: 'json_object' };
    }

    body.max_tokens = request.maxTokens || 8192;
    if (request.temperature !== undefined) body.temperature = request.temperature;

    const controller = new AbortController();
    const { getEnv } = await import('@/lib/env');
    const timeout = request.timeout || getEnv().aiProviderTimeout || 120_000;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const headers: any = {
      'Content-Type': 'application/json',
    };
    if (apiKey && apiKey.trim() !== '') {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      const response = await fetch(this.BASE_URL, {
        method: 'POST',
        redirect: request.exactModel ? 'error' : undefined,
        headers,
        body: JSON.stringify(body),
        signal: request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal,
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      const data = await response.json();
      let text = data.choices?.[0]?.message?.content || '';
      if (!text || text.trim() === '') {
        throw new Error('Pollinations returned empty content (retryable)');
      }

      // Strip markdown fences
      text = text.replace(/```json\n?|\n?```/g, '').trim();

      // Try parse
      try {
        return JSON.parse(text);
      } catch {
        // Return raw for post-processor to handle extraction/repair
        return text;
      }
    } catch (fetchError: any) {
      getMapGenerationSignal()?.throwIfAborted();
      if (fetchError.name === 'AbortError') {
        throw new Error(`Pollinations API request timed out (${timeout}ms)`);
      }
      throw fetchError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private buildMessages(request: AIRequest, isStructured?: boolean): any[] {
    const systemContent = isStructured
      ? `${request.systemPrompt}\n\nCRITICAL SAFETY & OUTPUT RULES:\n- Return ONLY the final structured JSON answer.\n- Do NOT include internal reasoning outside the JSON.\n- Output ONLY the raw JSON string, starting with '{' and ending with '}'.\n- NEVER include comments in the JSON.`
      : request.systemPrompt;

    const messages: any[] = [{ role: 'system', content: systemContent }];

    let userContent: any;
    if (request.images && request.images.length > 0) {
      userContent = [{ type: 'text', text: request.userPrompt }];
      request.images.forEach(img => {
        userContent.push({
          type: 'image_url',
          image_url: { url: `data:${img.inlineData.mimeType};base64,${img.inlineData.data}` }
        });
      });
    } else {
      userContent = request.userPrompt;
    }

    messages.push({ role: 'user', content: userContent });
    return messages;
  }

  private async handleErrorResponse(response: Response): Promise<never> {
    const status = response.status;
    let errorMessage = response.statusText;

    try {
      const errorBody = await response.json();
      if (errorBody?.error?.message) errorMessage = errorBody.error.message;
      else if (errorBody) errorMessage = JSON.stringify(errorBody);
    } catch {
      try { errorMessage = await response.text(); } catch { /* use statusText */ }
    }

    console.error(`❌ Pollinations API Error [${status}]: ${errorMessage}`);

    if (status === 402) {
      throw new Error(`InsufficientBalance: Your Pollinations API key has run out of pollen. Please top up at pollinations.ai or use a different key.`);
    }

    if (status === 401 || status === 403) {
      throw new Error('Authentication failed: Your API key is invalid or has no balance.');
    }

    throw new Error(`Pollinations API error: ${status} ${errorMessage}`);
  }
}
