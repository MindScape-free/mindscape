'use server';

/**
 * AI Client Dispatcher — Backward-Compatible Facade
 *
 * MIGRATION NOTE: This file now delegates to the multi-provider orchestrator.
 * The `generateContent()` signature is preserved exactly as before so that
 * all 18+ flow files continue to work without any changes.
 *
 * All JSON repair, schema validation, and mind map normalization logic has
 * been extracted to `@/ai/providers/post-processor.ts`.
 */

import { ModelCapability } from './pollinations-client';
import { orchestrate } from './providers/orchestrator';
import { StructuredOutputError } from './providers/post-processor';

export { StructuredOutputError };
export type AIProvider = 'pollinations' | 'openrouter' | 'nvidia' | 'freellmapi';

export interface GenerateContentOptions {
  provider?: AIProvider;
  apiKey?: string;
  apiKeys?: Record<string, string>;
  baseUrl?: string;
  baseUrls?: Record<string, string>;
  systemPrompt: string;
  userPrompt: string;
  images?: { inlineData: { mimeType: string; data: string } }[];
  schema?: any;
  model?: string;
  capability?: ModelCapability;
  strict?: boolean;
  freeOnly?: boolean;
  maxTokens?: number;
  options?: {
    model?: string;
    capability?: ModelCapability;
    taskType?: string;
  };
  taskType?: string;
}

/**
 * Unified AI generation — backward-compatible entry point.
 *
 * Routes through the multi-provider orchestrator which handles:
 * - Provider selection (health, cost, capability)
 * - Per-provider retry with backoff
 * - Automatic failover to secondary providers (when ENABLE_MULTI_PROVIDER=true)
 * - JSON repair + Zod validation (via shared post-processor)
 * - Telemetry recording
 */
export async function generateContent(options: GenerateContentOptions): Promise<any> {
  const {
    apiKey,
    systemPrompt,
    userPrompt,
    images,
    schema,
    model,
    capability,
    strict,
  } = options;

  // Merge model/capability from nested options (backward compat)
  const effectiveModel = model || options.options?.model;
  const effectiveCapability = capability || options.options?.capability;

  // Inject JSON-only instruction into system prompt if schema is provided (preserving existing behavior)
  const effectiveSystemPrompt = schema
    ? `${systemPrompt}\n\nPlease respond with a valid JSON object matching the requested schema.`
    : systemPrompt;

  if (schema && !images?.length && !options.freeOnly && process.env.AGENT_FEATURES_ENABLED === "true") {
    const { mappedFeature } = await import("@/lib/agent-features-server");
    const mapped = await mappedFeature(options.taskType || options.options?.taskType || "", effectiveSystemPrompt, userPrompt, schema);
    if (mapped) return mapped.data;
  }

  // Do not trust any caller-provided user ID. Quotas are checked per provider attempt.
  const verifiedUserId = process.env.AGENT_LEGACY_QUOTA_ENABLED === 'true'
    ? await (await import('@/lib/require-auth')).requireAuth() : undefined;
  console.log(`🔌 AI Dispatcher → Orchestrator (provider=${options.provider || 'auto'})`);

  const result = await orchestrate(
    {
      systemPrompt: effectiveSystemPrompt,
      userPrompt,
      images,
      schema,
      model: effectiveModel,
      capability: effectiveCapability as any,
      strict: strict ?? false,
      maxTokens: options.maxTokens,
      apiKey,
      baseUrl: options.baseUrl,
    },
    {
      verifiedUserId,
      providerOverride: options.provider || undefined,
      freeOnly: options.freeOnly,
      taskType: options.taskType || options.options?.taskType || undefined,
      apiKeys: options.apiKeys,
      baseUrls: options.baseUrls,
    }
  );

  // Return just the content (preserving existing return type)
  return result.content;
}
