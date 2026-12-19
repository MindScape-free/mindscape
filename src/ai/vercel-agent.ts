import 'server-only';
import { generateText, streamText } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

export interface VercelAgentOptions {
  systemPrompt: string;
  userPrompt: string;
  providerName: 'pollinations' | 'openrouter' | 'nvidia' | 'freellmapi';
  baseURL: string;
  apiKey: string;
  model: string;
  maxOutputTokens?: number;
  temperature?: number;
  abortSignal?: AbortSignal;
}

function createModel(options: VercelAgentOptions) {
  const provider = createOpenAICompatible({
    name: options.providerName,
    baseURL: options.baseURL.replace(/\/+$/, ''),
    apiKey: options.apiKey,
  });
  return provider(options.model);
}

/**
 * Next.js-native agent runner powered by Vercel AI SDK (`ai`).
 * Keeps system prompts server-side so callers only pass user input and options.
 */
export async function runVercelAgent(options: VercelAgentOptions): Promise<{
  text: string;
  usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}> {
  const result = await generateText({
    model: createModel(options),
    system: options.systemPrompt,
    prompt: options.userPrompt,
    maxOutputTokens: options.maxOutputTokens,
    temperature: options.temperature,
    abortSignal: options.abortSignal,
  });

  return {
    text: result.text,
    usage: {
      inputTokens: result.usage?.inputTokens,
      outputTokens: result.usage?.outputTokens,
      totalTokens: result.usage?.totalTokens,
    },
  };
}

/**
 * Streaming counterpart for chat and progressive UI flows.
 */
export function streamVercelAgent(options: VercelAgentOptions) {
  return streamText({
    model: createModel(options),
    system: options.systemPrompt,
    prompt: options.userPrompt,
    maxOutputTokens: options.maxOutputTokens,
    temperature: options.temperature,
    abortSignal: options.abortSignal,
  });
}
