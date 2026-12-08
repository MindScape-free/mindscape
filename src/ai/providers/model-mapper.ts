/**
 * Model Mapper — translates user-selected Pollinations model names
 * into provider-specific model IDs for NVIDIA and OpenRouter.
 *
 * Why this exists:
 * Users select models from Pollinations' model list (e.g. "openai", "llama"),
 * but those names are meaningless on NVIDIA or OpenRouter. This mapper
 * translates them so the user's model preference works regardless of provider.
 *
 * If no mapping exists for a given model, the adapter falls back to its
 * capability-based default (e.g. "nvidia/nemotron-3-ultra-550b-a55b" for NVIDIA,
 * "openrouter/free" for OpenRouter).
 */

type ModelMapping = Record<string, string | undefined>;

/**
 * Mapping table: Pollinations model name → per-provider model ID.
 *
 * Only models that have an entry here will be translated when the provider
 * is not Pollinations. Unknown models are passed through as-is for
 * Pollinations, or stripped (→ adapter default) for other providers.
 */
const MODEL_MAP: Record<string, ModelMapping> = {
  // ── OpenAI ────────────────────────────────────────────────────────
  'openai': {
    openrouter: 'openai/gpt-4o-mini',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'openai-large': {
    openrouter: 'openai/gpt-4o',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gpt-4o-mini': {
    openrouter: 'openai/gpt-4o-mini',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gpt-4o': {
    openrouter: 'openai/gpt-4o',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },

  // ── Google Gemini ─────────────────────────────────────────────────
  'gemini-2.0-flash': {
    openrouter: 'google/gemini-2.0-flash-001',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gemini-1.5-pro': {
    openrouter: 'google/gemini-1.5-pro-001',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gemini-1.5-flash': {
    openrouter: 'google/gemini-1.5-flash-001',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gemma-2-27b-it': {
    openrouter: 'google/gemma-2-27b-it',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'gemma-2-9b-it': {
    openrouter: 'google/gemma-2-9b-it',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },

  // ── Anthropic ─────────────────────────────────────────────────────
  'claude-3.5-sonnet': {
    openrouter: 'anthropic/claude-3.5-sonnet',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'claude-3-haiku': {
    openrouter: 'anthropic/claude-3-haiku',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },

  // ── Meta Llama ────────────────────────────────────────────────────
  'llama': {
    openrouter: 'meta-llama/llama-3.1-8b-instruct',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  'llama-3.1-8b': {
    openrouter: 'meta-llama/llama-3.1-8b-instruct',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  'llama-3.1-70b': {
    openrouter: 'meta-llama/llama-3.1-70b-instruct',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'llama-3.1-405b': {
    openrouter: 'meta-llama/llama-3.1-405b-instruct',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },

  // ── Mistral ───────────────────────────────────────────────────────
  'mistral': {
    openrouter: 'mistralai/mistral-7b-instruct',
    nvidia: 'mistralai/mistral-7b-instruct',
  },
  'mistral-large': {
    openrouter: 'mistralai/mistral-large',
    nvidia: 'mistralai/mistral-large',
  },
  'mixtral': {
    openrouter: 'mistralai/mixtral-8x7b-instruct',
    nvidia: 'mistralai/mixtral-8x7b-instruct',
  },

  // ── DeepSeek ──────────────────────────────────────────────────────
  'deepseek-chat': {
    openrouter: 'deepseek/deepseek-chat',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  },
  'deepseek-reasoner': {
    openrouter: 'deepseek/deepseek-r1',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },

  // ── Qwen ──────────────────────────────────────────────────────────
  'qwen': {
    openrouter: 'qwen/qwen-2.5-72b-instruct',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },
  'qwen-2.5-coder': {
    openrouter: 'qwen/qwen-2.5-coder-32b-instruct',
    nvidia: 'nvidia/nemotron-3-ultra-550b-a55b',
  },

  // ── Other ─────────────────────────────────────────────────────────
  'phi-3-medium': {
    openrouter: 'microsoft/phi-3-medium-4k-instruct',
    nvidia: 'microsoft/phi-3-medium-4k-instruct',
  },
  'nvidia-nemotron': {
    openrouter: 'nvidia/nemotron-4-340b-instruct',
    nvidia: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  },
};

/**
 * Map a Pollinations model name to the equivalent model ID for the given provider.
 *
 * @param provider - The target provider ('pollinations', 'openrouter', 'nvidia')
 * @param model - The model name selected by the user (from Pollinations list)
 * @returns The mapped model ID for the target provider, or undefined if no mapping exists
 */
export function mapModel(provider: string, model: string | undefined): string | undefined {
  if (!model) return undefined;

  // Pollinations uses the model name as-is
  if (provider === 'pollinations') return model;

  // FreeLLMAPI passes through native FreeLLMAPI model IDs (e.g. 'auto', 'fusion',
  // 'gemini-3.8-flash'), while translating legacy Pollinations model names to 'auto'.
  if (provider === 'freellmapi') {
    if (model.startsWith('pollinations/') || MODEL_MAP[model]) {
      return 'auto';
    }
    return model;
  }

  // Look up the model in the mapping table
  const mapping = MODEL_MAP[model];
  if (mapping) {
    const mapped = mapping[provider];
    if (mapped) return mapped;
  }

  // No mapping exists — return undefined so the adapter falls back to its default
  return undefined;
}


