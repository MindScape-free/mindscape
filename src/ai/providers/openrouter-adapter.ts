import { getMapGenerationSignal } from '@/lib/map-generation-progress-server';
import {
  IAIProvider,
  AIRequest,
  AIResponse,
  AIProviderCapability,
  ProviderHealthStatus,
  AIStreamCallback,
} from './types';
import { postProcess } from './post-processor';
import { mapModel } from './model-mapper';

// Prefer a verified structured-text model over random routing for map generation.
// Keep a second free route for unavailable models or invalid map output.
const MAP_PRIMARY_MODEL = 'nvidia/nemotron-3.5-super-vl:free';
const FREE_ROUTER = 'openrouter/free';
const STRUCTURED_MAP_TASKS = new Set(['generate-mind-map', 'generate-mind-map-from-text', 'generate-mindmap-website']);

export class OpenRouterAdapter implements IAIProvider {
  readonly name = 'openrouter';

  private healthStatus: ProviderHealthStatus = {
    status: 'healthy',
    successRate: 1.0,
    p95LatencyMs: 2000,
    consecutiveFailures: 0,
    totalCalls: 0,
  };

  supports(capability: AIProviderCapability): boolean {
    return ['fast', 'creative', 'reasoning', 'coding'].includes(capability);
  }

  health(): ProviderHealthStatus {
    return this.healthStatus;
  }

  private resolveModel(request: AIRequest): string {
    if (request.exactModel && request.model) return request.model;
    return mapModel(this.name, request.images?.length || request.schema ? undefined : request.model) || 'openrouter/free';
  }

  private messages(request: AIRequest) {
    const content = request.images?.length
      ? [{ type: 'text', text: request.userPrompt }, ...request.images.map(image => ({
          type: 'image_url',
          image_url: { url: `data:${image.inlineData.mimeType};base64,${image.inlineData.data}` },
        }))]
      : request.userPrompt;
    return [{ role: 'system', content: request.systemPrompt }, { role: 'user', content }];
  }

  private routing(request: AIRequest) {
    if (request.exactModel) return { provider: { require_parameters: true, max_price: { prompt: 0, completion: 0, request: 0, image: 0 } } };
    return request.schema ? { provider: { require_parameters: true } } : {};
  }

  /**
   * Shared: build a RequestInit with consistent headers and timeout.
   */
  private buildFetchOptions(body: any, apiKey: string, signal?: AbortSignal): RequestInit {
    return {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://mindscape.vercel.app',
        'X-Title': 'MindScape',
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal,
    };
  }

  async generateStream(request: AIRequest, onChunk: AIStreamCallback): Promise<AIResponse> {
    const startTime = Date.now();
    this.healthStatus.totalCalls++;

    const model = this.resolveModel(request);
    const apiKey = request.apiKey || process.env.OPENROUTER_API_KEY || '';

    // Guard: Require API key
    if (!apiKey) {
      const errMsg = 'Authentication failed: OpenRouter API key missing. Please configure OPENROUTER_API_KEY in environment variables.';
      this.healthStatus.status = 'degraded';
      throw new Error(errMsg);
    }

    const messages = this.messages(request);

    const controller = new AbortController();
    const timeout = request.timeout || 120_000;
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    /**
     * Send a streaming request. Returns the response directly — caller handles SSE parsing.
     */
    const attemptStream = async (modelToUse: string): Promise<Response> => {
      const body: any = {
        model: modelToUse,
        messages,
        stream: true,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens || 2048,
      };

      if (request.schema) body.response_format = { type: 'json_object' };
      Object.assign(body, this.routing(request));

      return fetch('https://openrouter.ai/api/v1/chat/completions', {
        ...this.buildFetchOptions(body, apiKey),
        signal: request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal,
      });
    };

    try {
      const response = await attemptStream(model);
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error('OpenRouter request failed (' + response.status + '): ' + (detail?.error?.message || response.statusText));
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No readable stream from OpenRouter');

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
          if (delta) {
            fullText += delta;
            onChunk({ text: delta, done: false, model: actualModel });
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
          buffer = lines.pop() || '';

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

      // Update health
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 1) / 10;
      this.healthStatus.consecutiveFailures = 0;
      this.healthStatus.status = 'healthy';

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
      this.healthStatus.consecutiveFailures++;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 0) / 10;
      if (this.healthStatus.consecutiveFailures >= 3) {
        this.healthStatus.status = 'down';
      } else {
        this.healthStatus.status = 'degraded';
      }

      if (fetchError.name === 'AbortError' && !request.signal?.aborted) {
        throw new Error(`OpenRouter streaming timed out after ${timeout}ms`);
      }
      throw fetchError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    const startTime = Date.now();
    this.healthStatus.totalCalls++;

    const isMap = Boolean(request.strict && request.schema && !request.images?.length
      && STRUCTURED_MAP_TASKS.has(request.taskType || ''));
    const models = isMap && !request.exactModel ? [MAP_PRIMARY_MODEL, FREE_ROUTER] : [this.resolveModel(request)];
    const apiKey = request.apiKey || process.env.OPENROUTER_API_KEY || '';
    if (!apiKey) {
      this.healthStatus.status = 'degraded';
      throw new Error('Authentication failed: OpenRouter API key missing. Please configure OPENROUTER_API_KEY in environment variables.');
    }
    const deadline = startTime + (request.timeout || (await import('@/lib/env')).getEnv().aiProviderTimeout || 120_000);
    const messages = this.messages(request);
    let failure: unknown;
    try {
      for (const [index, model] of models.entries()) {
        request.signal?.throwIfAborted();
        const remaining = deadline - Date.now();
        if (remaining < 500) break;
        const timeout = index === 0 && models.length > 1 ? Math.ceil(remaining * 0.7) : remaining;
        const body = {
          model, messages, temperature: request.temperature ?? (isMap ? 0.2 : 0.7),
          max_tokens: request.maxTokens || (isMap ? 4096 : 2048),
          // Keep the completion budget for the map JSON itself, not hidden reasoning.
          ...(isMap && !request.exactModel ? { reasoning: { effort: 'none', exclude: true } } : {}),
          ...(request.schema ? { response_format: { type: 'json_object' } } : {}),
          ...this.routing(request),
        };
        try {
          const timeoutSignal = AbortSignal.timeout(timeout);
          const requestSignal = request.signal
            ? AbortSignal.any([timeoutSignal, request.signal])
            : timeoutSignal;
          const response = await fetch('https://openrouter.ai/api/v1/chat/completions',
            this.buildFetchOptions(body, apiKey, requestSignal));
          if (!response.ok) {
            const detail = await response.json().catch(() => null);
            const error = new Error('OpenRouter request failed (' + response.status + '): ' + (detail?.error?.message || response.statusText));
            // Changing models cannot repair credentials, billing, or shared rate limits.
            if ([401, 402, 403, 429].includes(response.status)) {
              failure = error;
              break;
            }
            throw error;
          }
          const responseData = await response.json();
          const choice = responseData?.choices?.[0];
          const rawText = choice?.message?.content || '';
          if (!rawText) throw new Error('OpenRouter response contains empty content.');
          if (isMap && choice?.finish_reason === 'length') throw new Error('OpenRouter map output was truncated.');
          const parsedContent = postProcess(rawText, request.schema, request.strict);
          this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 1) / 10;
          this.healthStatus.consecutiveFailures = 0;
          this.healthStatus.status = 'healthy';
          return {
            content: parsedContent.data, raw: rawText, provider: this.name,
            model: typeof responseData.model === 'string' ? responseData.model : model,
            latencyMs: Date.now() - startTime,
            usage: { promptTokens: responseData.usage?.prompt_tokens || 0, completionTokens: responseData.usage?.completion_tokens || 0 },
            repairApplied: parsedContent.repairApplied, salvaged: parsedContent.salvaged,
          };
        } catch (error) {
          request.signal?.throwIfAborted();
          if (isMap) console.warn('[OpenRouter] Map model attempt failed:', model, error instanceof Error ? error.name : 'unknown');
          failure = error;
        }
      }
      throw failure ?? new Error('OpenRouter request timed out.');
    } catch (error: any) {
      getMapGenerationSignal()?.throwIfAborted();
      this.healthStatus.consecutiveFailures++;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 0) / 10;
      if (this.healthStatus.consecutiveFailures >= 3) {
        this.healthStatus.status = 'down';
      } else {
        this.healthStatus.status = 'degraded';
      }
      throw error;
    }
  }
}
