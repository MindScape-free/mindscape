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
import { isFreeLlmAutoModel } from './model-mapper';

const DEFAULT_FREELLMAPI_BASE_URL = 'http://127.0.0.1:31415/v1';
const DEFAULT_FREELLMAPI_MODEL = 'auto';

/**
 * FreeLLMAPI Adapter
 *
 * Connects MindScape to a local or remote FreeLLMAPI OpenAI-compatible router
 * (default: http://127.0.0.1:31415/v1, model: auto).
 */
export class FreeLlmApiAdapter implements IAIProvider {
  readonly name = 'freellmapi';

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

  private resolveBaseUrl(request: AIRequest): string {
    const raw =
      request.baseUrl ||
      process.env.FREELLMAPI_BASE_URL ||
      DEFAULT_FREELLMAPI_BASE_URL;
    return raw.replace(/\/+$/, '');
  }

  private resolveApiKey(request: AIRequest): string {
    return request.apiKey || process.env.FREELLMAPI_API_KEY || '';
  }

  private resolveModel(request: AIRequest): string {
    const routing = request.model || process.env.FREELLMAPI_MODEL;
    return isFreeLlmAutoModel(routing) ? routing : DEFAULT_FREELLMAPI_MODEL;
  }

  private buildMessages(request: AIRequest): any[] {
    const messages: any[] = [{ role: 'system', content: request.systemPrompt }];

    if (request.images && request.images.length > 0) {
      const userContent: any[] = [{ type: 'text', text: request.userPrompt }];
      for (const img of request.images) {
        userContent.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.inlineData.mimeType};base64,${img.inlineData.data}`,
          },
        });
      }
      messages.push({ role: 'user', content: userContent });
    } else {
      messages.push({ role: 'user', content: request.userPrompt });
    }

    return messages;
  }

  private buildFetchOptions(body: any, apiKey: string, signal?: AbortSignal): RequestInit {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    return {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(body),
      signal,
    };
  }

  private recordOutcome(success: boolean): void {
    if (success) {
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 1) / 10;
      this.healthStatus.consecutiveFailures = 0;
      this.healthStatus.status = 'healthy';
    } else {
      this.healthStatus.consecutiveFailures++;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 0) / 10;
      this.healthStatus.lastErrorAt = Date.now();
      this.healthStatus.status =
        this.healthStatus.consecutiveFailures >= 3 ? 'down' : 'degraded';
    }
  }

  private async extractErrorDetails(response: Response): Promise<string> {
    let errDetails = response.statusText || `HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        errDetails = errBody.error.message;
      } else if (typeof errBody?.error === 'string') {
        errDetails = errBody.error;
      }
    } catch {
      try {
        const txt = await response.text();
        if (txt) errDetails = txt.slice(0, 300);
      } catch {
        // Keep statusText
      }
    }
    return errDetails;
  }

  async generateStream(request: AIRequest, onChunk: AIStreamCallback): Promise<AIResponse> {
    const startTime = Date.now();
    this.healthStatus.totalCalls++;

    const baseUrl = this.resolveBaseUrl(request);
    const model = this.resolveModel(request);
    const apiKey = this.resolveApiKey(request);

    if (!apiKey) {
      this.healthStatus.status = 'degraded';
      throw new Error(
        'Authentication failed: FreeLLMAPI key missing. Please configure FREELLMAPI_API_KEY in environment variables or Profile > AI Lab.'
      );
    }

    const timeout =
      request.timeout ||
      (await import('@/lib/env')).getEnv().aiProviderTimeout ||
      120_000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const body: any = {
        model,
        messages: this.buildMessages(request),
        stream: true,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens || 4096,
      };

      if (request.schema) {
        body.response_format = { type: 'json_object' };
      }

      const response = await fetch(
        `${baseUrl}/chat/completions`,
        this.buildFetchOptions(body, apiKey, request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal)
      );

      if (!response.ok) {
        const errDetails = await this.extractErrorDetails(response);
        throw new Error(`FreeLLMAPI stream error (${response.status}): ${errDetails}`);
      }

      const streamType = response.headers?.get('content-type');
      if (streamType && !streamType.includes('text/event-stream')) {
        throw new Error('FreeLLMAPI returned a non-event-stream response. Check the connected server URL in Profile > AI Lab.');
      }
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('No readable stream from FreeLLMAPI');
      }

      const decoder = new TextDecoder();
      let fullText = '';
      let actualModel = model;
      let buffer = '';
      let emittedDone = false;

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) return;

        const data = trimmed.slice(6).trim();
        if (data === '[DONE]') {
          emittedDone = true;
          onChunk({ text: '', done: true, model: actualModel });
          return;
        }
        try {
          const parsed = JSON.parse(data);
          if (typeof parsed.model === 'string' && parsed.model.trim()) actualModel = parsed.model;
          const deltaObj = parsed.choices?.[0]?.delta;
          const delta = deltaObj?.content || '';
          const reasoningDelta =
            deltaObj?.reasoning_content || deltaObj?.reasoning || '';
          if (delta || reasoningDelta) {
            fullText += delta;
            onChunk({
              text: delta,
              reasoning: reasoningDelta || undefined,
              done: false,
              model: actualModel,
            });
          }
        } catch {
          // Skip unparseable SSE chunks
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        const chunk = decoder.decode(value || new Uint8Array(), { stream: !done });
        buffer += chunk;

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          processLine(line);
        }

        if (done) break;
      }

      if (buffer.trim()) {
        processLine(buffer);
      }
      if (!fullText.trim()) throw new Error('FreeLLMAPI returned an empty content stream.');
      if (!emittedDone) {
        onChunk({ text: '', done: true, model: actualModel });
      }

      const latencyMs = Date.now() - startTime;
      this.recordOutcome(true);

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
      this.recordOutcome(false);

      if (fetchError.name === 'AbortError' && !request.signal?.aborted) {
        throw new Error(`FreeLLMAPI streaming timed out after ${timeout}ms`);
      }
      throw fetchError;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: AIRequest): Promise<AIResponse> {
    const startTime = Date.now();
    this.healthStatus.totalCalls++;

    const baseUrl = this.resolveBaseUrl(request);
    const model = this.resolveModel(request);
    const apiKey = this.resolveApiKey(request);

    if (!apiKey) {
      this.healthStatus.status = 'degraded';
      throw new Error(
        'Authentication failed: FreeLLMAPI key missing. Please configure FREELLMAPI_API_KEY in environment variables or Profile > AI Lab.'
      );
    }

    const timeout =
      request.timeout ||
      (await import('@/lib/env')).getEnv().aiProviderTimeout ||
      120_000;

    const timeoutSignal = AbortSignal.timeout(timeout);
    const requestSignal = request.signal
      ? AbortSignal.any([timeoutSignal, request.signal])
      : timeoutSignal;
    const sendRequest = async (useResponseFormat: boolean): Promise<Response> => {
      const body: any = {
        model,
        messages: this.buildMessages(request),
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens || 4096,
      };

      if (useResponseFormat && request.schema) {
        body.response_format = { type: 'json_object' };
      }

      return fetch(
        `${baseUrl}/chat/completions`,
        this.buildFetchOptions(body, apiKey, requestSignal)
      );
    };

    try {
      let response = await sendRequest(Boolean(request.schema));

      if (!response.ok) {
        let errDetails = await this.extractErrorDetails(response);

        // Some routed models reject response_format; retry once without it
        if (
          !request.exactModel &&
          response.status === 400 &&
          request.schema &&
          /response_format|json_object/i.test(errDetails)
        ) {
          console.warn(
            `⚠️ [FreeLLMAPI] Model "${model}" rejected response_format, retrying without it.`
          );
          request.signal?.throwIfAborted();
          response = await sendRequest(false);
          if (!response.ok) {
            errDetails = await this.extractErrorDetails(response);
            throw new Error(`FreeLLMAPI Error (${response.status}): ${errDetails}`);
          }
        } else {
          if (response.status === 401 || response.status === 403) {
            throw new Error(`Authentication failed: FreeLLMAPI key is invalid (${errDetails}).`);
          }
          throw new Error(`FreeLLMAPI Error (${response.status}): ${errDetails}`);
        }
      }

      const responseData = await response.json().catch(() => {
        throw new Error('FreeLLMAPI endpoint returned non-JSON. Check the connected server URL in Profile > AI Lab.');
      });
      const rawText = responseData?.choices?.[0]?.message?.content || '';

      if (!rawText) {
        throw new Error('FreeLLMAPI response contains empty content (retryable)');
      }

      const parsedContent = postProcess(rawText, request.schema, request.strict);
      const latencyMs = Date.now() - startTime;
      this.recordOutcome(true);

      return {
        content: parsedContent.data,
        raw: rawText,
        provider: this.name,
        model: responseData?.model || model,
        latencyMs,
        usage: {
          promptTokens: responseData?.usage?.prompt_tokens || 0,
          completionTokens: responseData?.usage?.completion_tokens || 0,
        },
        repairApplied: parsedContent.repairApplied,
        salvaged: parsedContent.salvaged,
      };
    } catch (error: any) {
      getMapGenerationSignal()?.throwIfAborted();
      this.recordOutcome(false);
      throw error;
    }
  }
}
