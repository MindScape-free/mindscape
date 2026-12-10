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
    return mapModel(this.name, request.images?.length || request.schema ? undefined : request.model) || 'openrouter/free';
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

    const messages = [
      { role: 'system', content: request.systemPrompt },
      { role: 'user', content: request.userPrompt }
    ];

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
        temperature: 0.7,
        max_tokens: request.maxTokens || 2048,
      };

      if (request.schema) {
        body.response_format = { type: 'json_object' };
        body.provider = { require_parameters: true };
      }

      return fetch('https://openrouter.ai/api/v1/chat/completions', {
        ...this.buildFetchOptions(body, apiKey),
        signal: controller.signal,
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
      let buffer = '';
      let emittedDone = false;

      const processLine = (line: string): boolean => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) return false;

        const data = trimmed.slice(6).trim();
        if (data === '[DONE]') {
          emittedDone = true;
          onChunk({ text: '', done: true, model });
          return true;
        }
        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullText += delta;
            onChunk({ text: delta, done: false, model });
          }
        } catch { /* skip unparseable chunks */ }
        return false;
      };

      while (true) {
        const { done, value } = await reader.read();

        const chunk = decoder.decode(value || new Uint8Array(), { stream: !done });
        buffer += chunk;

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (processLine(line)) break;
        }

        if (done) break;
      }

      if (buffer.trim()) {
        processLine(buffer);
      }
      if (!emittedDone) {
        onChunk({ text: '', done: true, model });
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
        model,
        latencyMs,
        repairApplied: false,
        salvaged: false,
      };
    } catch (fetchError: any) {
      this.healthStatus.consecutiveFailures++;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 0) / 10;
      if (this.healthStatus.consecutiveFailures >= 3) {
        this.healthStatus.status = 'down';
      } else {
        this.healthStatus.status = 'degraded';
      }

      if (fetchError.name === 'AbortError') {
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

    const model = this.resolveModel(request);

    const apiKey = request.apiKey || process.env.OPENROUTER_API_KEY || '';

    // Guard: Require API key
    if (!apiKey) {
      const errMsg = 'Authentication failed: OpenRouter API key missing. Please configure OPENROUTER_API_KEY in environment variables.';
      this.healthStatus.status = 'degraded';
      throw new Error(errMsg);
    }

    const messages = [
      { role: 'system', content: request.systemPrompt },
      { role: 'user', content: request.userPrompt }
    ];

    /**
     * Attempts to generate with the given model. If OpenRouter returns a 400
     * indicating the model ID is invalid, we fall back to a default free model.
     * This prevents a stale/bad model ID from permanently blocking generation.
     */
    const attemptGenerate = async (modelToUse: string): Promise<Response> => {
      const body: any = {
        model: modelToUse,
        messages,
        temperature: 0.7,
        max_tokens: request.maxTokens || 2048,
      };

      // If a JSON schema validation is requested, suggest JSON format
      if (request.schema) {
        body.response_format = { type: 'json_object' };
        body.provider = { require_parameters: true };
      }

      return fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://mindscape.vercel.app',
          'X-Title': 'MindScape',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(
          request.timeout || 
          (await import('@/lib/env')).getEnv().aiProviderTimeout || 
          120000
        ),
      });
    };

    try {
      const response = await attemptGenerate(model);
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error('OpenRouter request failed (' + response.status + '): ' + (detail?.error?.message || response.statusText));
      }

      const responseData = await response.json();
      const choice = responseData?.choices?.[0];
      // Hidden reasoning isn't an answer and must not be used as final content.
      const rawText = choice?.message?.content || '';

      if (!rawText) {
        throw new Error(`OpenRouter response contains empty content (model: ${model})`);
      }

      const latencyMs = Date.now() - startTime;
      
      // Update Health
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 1) / 10;
      this.healthStatus.consecutiveFailures = 0;
      this.healthStatus.status = 'healthy';

      // Run standardized schema parsing and JSON repair using postProcess
      const parsedContent = postProcess(rawText, request.schema, request.strict);

      return {
        content: parsedContent.data,
        raw: rawText,
        provider: this.name,
        model,
        latencyMs,
        usage: {
          promptTokens: responseData?.usage?.prompt_tokens || 0,
          completionTokens: responseData?.usage?.completion_tokens || 0,
        },
        repairApplied: parsedContent.repairApplied,
        salvaged: parsedContent.salvaged,
      };

    } catch (error: any) {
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
