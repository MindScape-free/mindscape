# API and server action reference

These are application internals. Handlers and their schemas are authoritative; no public SDK compatibility is implied.

## HTTP route inventory

| Route | Methods | Current purpose and access |
| --- | --- | --- |
| [`/api/chat/stream`](../src/app/api/chat/stream/route.ts) | POST | Requires a verified bearer session. Streams newline-delimited JSON. Text and reasoning frames carry a delta. A done frame confirms completion, and an error frame carries a display message. |
| [`/api/generate-image`](../src/app/api/generate-image/route.ts) | GET, POST | Signed-in GET returns the Studio's image options. POST generates with the configured free renderer and never uses the text provider. |
| [`/api/generate-audio`](../src/app/api/generate-audio/route.ts) | POST | Verified session and rate limit; forwards text-to-speech requests using the supported provider flow. |
| [`/api/generate-quiz-direct`](../src/app/api/generate-quiz-direct/route.ts) | POST | Verified session and rate limit; direct quiz generation. Other quiz paths use server actions. |
| [`/api/scrape-url`](../src/app/api/scrape-url/route.ts) | POST | Authenticated extraction from a supported URL, with outbound URL validation. |
| [`/api/extract`](../src/app/api/extract/route.ts) | POST | Authenticated readability extraction from submitted HTML; distinct from fetching a website. |
| [`/api/youtube-transcript`](../src/app/api/youtube-transcript/route.ts) | GET | Authenticated transcript/metadata lookup using `videoId`. An unavailable transcript can be returned as a fallback message. |
| [`/api/models`](../src/app/api/models/route.ts) | GET | Rate-limited model discovery, filtered by provider and request type. |
| [`/api/health/ai`](../src/app/api/health/ai/route.ts) | GET | Rate-limited provider health response. Not a promise of account entitlements or availability. |
| [`/api/analytics/track`](../src/app/api/analytics/track/route.ts) | POST | Rate-limited event batch intake; identity comes from a verified session when present. |
| [`/api/stats/public`](../src/app/api/stats/public/route.ts) | GET | Rate-limited public aggregate statistics. |
| [`/api/og`](../src/app/api/og/route.tsx) | GET | Generates an Open Graph preview, not a map illustration. |
| [`/api/admin-sync`](../src/app/api/admin-sync/route.ts) | GET, POST | Synchronization using authorized cron or admin access. |
| [`/api/admin/dashboard`](../src/app/api/admin/dashboard/route.ts) | GET | Admin dashboard data. |
| [`/api/admin/debug`](../src/app/api/admin/debug/route.ts) | GET | Admin-only diagnostics. |
| [`/api/admin/recompute`](../src/app/api/admin/recompute/route.ts) | POST | Admin recomputation of aggregate statistics based on scope. |
| [`/api/admin/stats`](../src/app/api/admin/stats/route.ts) | GET | Admin statistics or paginated map data, depending on arguments. |
| [`/api/admin/unified`](../src/app/api/admin/unified/route.ts) | GET | Admin queries plus a separately verified self-query path. |
| [unmatched API handlers](../src/app/api) | GET, POST, PUT, DELETE, PATCH | Catch-all response for unsupported API paths; no feature API. |

## Server actions

Actions are imported by the application, not called as stable HTTP routes. The [action index](../src/app/actions/index.ts) is the export surface.

| Group | Sources |
| --- | --- |
| Text, image, PDF, website, YouTube, and multi-source map generation; old comparison creation is rejected | [generation actions](../src/app/actions/generation.ts), [guest generation](../src/app/ghost-actions.ts) |
| Chat, summaries, translation, study FAQs | [chat actions](../src/app/actions/chat.ts) |
| Explanations, questions, quizzes, synthesis, and image prompts | [node actions](../src/app/actions/nodes.ts) |
| Reviews and mastery | [learning actions](../src/app/actions/learning-actions.ts), [knowledge search](../src/app/actions/knowledge-search.ts) |
| Publishing, moderation, feedback | [community](../src/app/actions/community.ts), [admin](../src/app/actions/admin.ts), [feedback](../src/app/actions/feedback.ts) |

See [Architecture](ARCHITECTURE.md) for the request lifecycle and [Deployment](DEPLOYMENT_HANDBOOK.md) for environment verification.

## Image rendering is separate from the text provider

Canvas Image Studio, Library custom thumbnails, and one-click thumbnail regeneration use the same authenticated Image Studio route. The approved Cloudflare Workers Free connection is opt-in. With no configured connection or quota remaining, the application does not call another provider. See [deployment instructions](DEPLOYMENT_HANDBOOK.md#image-studio-optional).

Map creation no longer sends background image or image-prompt requests. Maps without a usable thumbnail use a local cover. New Library thumbnails store validated raster bytes in the existing map thumbnail field rather than saving a provider URL. Legacy Pollinations thumbnail URLs are not loaded by Library and Community. Existing saved image bytes are unchanged.

Visible logos and signatures are excluded in the prompt; the app adds no watermark and does not crop or erase one. Render output and quota still need a live smoke test on the deployment account. Optional prompt enhancement remains a separate text-provider request.
