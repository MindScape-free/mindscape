import 'server-only';
import { generateText, stepCountIs, streamText, type ToolSet } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

import type { VercelAIProviderName } from './vercel-agent-config';

export interface VercelAgentUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface VercelAgentOptions {
  systemPrompt: string;
  userPrompt: string;
  providerName: VercelAIProviderName;
  baseURL: string;
  apiKey: string;
  model: string;
  maxOutputTokens?: number;
  temperature?: number;
  abortSignal?: AbortSignal;
  tools?: ToolSet;
  maxSteps?: number;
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
  usage: VercelAgentUsage;
}> {
  const result = await generateText({
    model: createModel(options),
    system: options.systemPrompt,
    prompt: options.userPrompt,
    maxOutputTokens: options.maxOutputTokens,
    temperature: options.temperature,
    abortSignal: options.abortSignal,
    ...(options.tools ? { tools: options.tools, stopWhen: stepCountIs(options.maxSteps ?? 3) } : {}),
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
export function streamVercelAgent(
  options: VercelAgentOptions & {
    onFinish?: (usage: VercelAgentUsage) => void | Promise<void>;
  }
) {
  return streamText({
    model: createModel(options),
    system: options.systemPrompt,
    prompt: options.userPrompt,
    maxOutputTokens: options.maxOutputTokens,
    temperature: options.temperature,
    abortSignal: options.abortSignal,
    ...(options.tools ? { tools: options.tools, stopWhen: stepCountIs(options.maxSteps ?? 3) } : {}),
    onFinish: options.onFinish
      ? async (event) => {
          await options.onFinish?.({
            inputTokens: event.totalUsage?.inputTokens ?? event.usage?.inputTokens,
            outputTokens: event.totalUsage?.outputTokens ?? event.usage?.outputTokens,
            totalTokens: event.totalUsage?.totalTokens ?? event.usage?.totalTokens,
          });
        }
      : undefined,
  });
}
