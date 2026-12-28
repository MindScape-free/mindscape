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

export class NvidiaAdapter implements IAIProvider {
  readonly name = 'nvidia';

  private healthStatus: ProviderHealthStatus = {
    status: 'healthy',
    successRate: 1.0,
    p95LatencyMs: 1500,
    consecutiveFailures: 0,
    totalCalls: 0,
  };

  supports(capability: AIProviderCapability): boolean {
    return ['fast', 'creative', 'reasoning', 'coding'].includes(capability);
  }

  health(): ProviderHealthStatus {
    return this.healthStatus;
  }

  private selectModel(capability: AIProviderCapability = 'creative'): string {
    // Model IDs must exist in NVIDIA's current NIM catalog; the old
    // meta/llama-3.1-* builds were retired and now answer 410 Gone.
    switch (capability) {
      case 'fast':
        return 'nvidia/nemotron-3.5-lightning-30b-a3b';
      case 'reasoning':
        return 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
      case 'coding':
      case 'creative':
      default:
        return 'nvidia/nemotron-3-ultra-550b-a55b';
    }
  }

  /**
   * Resolve the model to use for NVIDIA API calls.
   *
   * The orchestrator now maps Pollinations model names to valid NVIDIA model
   * IDs via the model-mapper before passing them here. If a mapped model is
   * present, trust it. Otherwise fall back to capability-based selection.
   */
  private resolveModel(request: AIRequest): string {
    if (request.model) {
      return request.model;
    }
    return this.selectModel(request.capability);
  }

  private buildFetchOptions(body: any, apiKey: string, signal?: AbortSignal): RequestInit {
    return {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    };
  }

  async generateStream(request: AIRequest, onChunk: AIStreamCallback): Promise<AIResponse> {
    const startTime = Date.now();
    this.healthStatus.totalCalls++;

    const model = this.resolveModel(request);
    const apiKey = request.apiKey || process.env.NVIDIA_API_KEY || '';

    if (!apiKey) {
      const errMsg = 'Authentication failed: NVIDIA API key missing. Please configure NVIDIA_API_KEY in environment variables.';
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

    try {
      const body: any = {
        model,
        messages,
        stream: true,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens || 4096,
      };

      const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        ...this.buildFetchOptions(body, apiKey),
        signal: request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal,
      });

      if (!response.ok) {
        let errDetails = response.statusText;
        try {
          const errBody = await response.json();
          if (errBody?.error?.message) errDetails = errBody.error.message;
        } catch {}
        throw new Error(`NVIDIA stream error (${response.status}): ${errDetails}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No readable stream from NVIDIA');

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
        } catch { /* skip */ }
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
      this.healthStatus.status = this.healthStatus.consecutiveFailures >= 3 ? 'down' : 'degraded';

      if (fetchError.name === 'AbortError' && !request.signal?.aborted) {
        throw new Error(`NVIDIA streaming timed out after ${timeout}ms`);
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
    const apiKey = request.apiKey || process.env.NVIDIA_API_KEY || '';

    if (!apiKey) {
      const errMsg = 'Authentication failed: NVIDIA API key missing. Please configure NVIDIA_API_KEY in environment variables.';
      this.healthStatus.status = 'degraded';
      throw new Error(errMsg);
    }

    const messages = [
      { role: 'system', content: request.systemPrompt },
      { role: 'user', content: request.userPrompt }
    ];

    try {
      const body: any = {
        model,
        messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens || 4096,
      };

      const timeoutSignal = AbortSignal.timeout(
        request.timeout ||
        (await import('@/lib/env')).getEnv().aiProviderTimeout ||
        120000
      );
      const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        ...this.buildFetchOptions(body, apiKey),
        signal: request.signal ? AbortSignal.any([timeoutSignal, request.signal]) : timeoutSignal,
      });

      if (!response.ok) {
        let errDetails = response.statusText;
        try {
          const errBody = await response.json();
          if (errBody?.error?.message) errDetails = errBody.error.message;
        } catch {}
        throw new Error(`NVIDIA Error (${response.status}): ${errDetails}`);
      }

      const responseData = await response.json();
      const choice = responseData?.choices?.[0];
      const rawText = choice?.message?.content || '';

      if (!rawText) {
        throw new Error('NVIDIA response contains empty content');
      }

      const latencyMs = Date.now() - startTime;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 1) / 10;
      this.healthStatus.consecutiveFailures = 0;
      this.healthStatus.status = 'healthy';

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
      getMapGenerationSignal()?.throwIfAborted();
      this.healthStatus.consecutiveFailures++;
      this.healthStatus.successRate = (this.healthStatus.successRate * 9 + 0) / 10;
      this.healthStatus.status = this.healthStatus.consecutiveFailures >= 3 ? 'down' : 'degraded';
      throw error;
    }
  }
}
