# Free model routing

## What the reported failure meant

- The orchestrator printed the incoming `openai` alias before translating it to FreeLLMAPI's `auto` request. The actual upstream name in the gateway error was a different model.
- The connected FreeLLMAPI gateway reported a non-JSON OpenRouter response. MindScape now classifies this as a provider protocol failure and tries another eligible connection once rather than repeatedly waiting on the same route.
- A response missing categories could previously be saved and reused as a successful map. New structured generation rejects that shape and the old text-map cache key is no longer used. Already saved maps are not rewritten.

## Setup and limits

One compatible connection is enough. In **Profile → AI Lab**, connect an OpenRouter API key for the zero-cost router, or configure a suitable FreeLLMAPI connection. A deployment can supply a compatible shared server key, so users don't have to enter their own. If a provider's key is missing it is skipped; if it fails another configured, compatible provider can take over. Free quotas and provider uptime are not guaranteed.

- **OpenRouter**: uses the [Free Models Router](https://openrouter.ai/docs/guides/routing/routers/free-router), which filters for supported inputs and structured output. Never translates an alias into a paid model.
- **FreeLLMAPI**: uses the connected gateway's [automatic routing](https://github.com/Pendia/FreeLLMAPI/blob/main/docs/en/api/01-rest-api.md#routing-strategies-auto), or an explicit `auto:profile`. Keep only upstreams appropriate for your task and use case in the connection. If the gateway reports non-JSON, check its upstream configuration and OpenAI-compatible API base, not the model label in Canvas. Check the gateway's license and upstream terms before using it as shared public infrastructure.
- **NVIDIA**: selects by text task capability on the fixed [NIM developer endpoint](https://developer.nvidia.com/nim/). Developer access is for prototyping; it isn't a promise of unlimited public-production access. This integration does not use NVIDIA for image inputs.
- **Pollinations**: generic text generation requires a currently published official model with explicit zero cost and matching capabilities. The public [catalog](https://gen.pollinations.ai/v1/models) distinguishes `paid_only` from per-token pricing. Optional web search is a separate integration and may require a Pollen-enabled key.
- **Image generation**: unchanged; it uses the separate Cloudflare image renderer, not one of the text providers.

Failures from other services can't be prevented entirely. A failed map remains an error if no provider produces a complete result. The routing deadline covers provider attempts, not the rest of the Canvas request.
