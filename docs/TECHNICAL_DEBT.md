# Technical debt register

Use this as a source-reviewed backlog, not evidence of a production incident.

| Priority | Item | Evidence / acceptance |
| --- | --- | --- |
| High | Isolate source-backed map and summary caching | [generation](../src/app/actions/generation.ts), [summary action](../src/app/actions/chat.ts). Distinct sources or owners must not reuse private output. |
| High | Safely render untrusted source and AI text | [formatter](../src/lib/utils.ts), [source modal](../src/components/canvas/SourceFileModal.tsx). Keep safe text, markdown and math behavior without raw untrusted markup. |
| High | Robust framing for streamed chat | [route](../src/app/api/chat/stream/route.ts), [client reader](../src/hooks/use-streaming-chat.ts). Cover split and combined frames, cancellation and errors. |
| Medium | Fallback request accounting | [rate limiter](../src/lib/rate-limit.ts). Count a request once and keep independent buckets separate when the database is unavailable. |
| Medium | Verify the free image renderer with staging credentials | [Image API](../src/app/api/generate-image/route.ts) now uses a provider-specific connection. Confirm visual output and quota behavior on a verified free Cloudflare account. |
| Medium | Live Compare verification | [Compare mode](../COMPARE_MODE.md) has local coverage for two-sided input, source labeling, topic swapping, and save isolation. Verify signed-in comparison with real providers and keyboard navigation on desktop and mobile. |
| Medium | Combine Sources readiness | [multi-source hook](../src/hooks/use-multi-source.ts), [merge](../src/lib/source-merger.ts). Tell users which sources are included; do not present failed extraction as ready. |
| Medium | Library search coverage and error states | [Library](../src/app/library/LibraryClient.tsx). Page results and distinguish no maps, no matches, and fetch failure. |
| Medium | CI and maintenance scripts | [CI](../.github/workflows/ci.yml) does not gate general Jest or ESLint; [maintenance script](../scripts/fix-as-any-canvas.js) needs repair or retirement before use. |

The current checkout includes save acknowledgement and FAQ changes. See [the persistence tests](../src/__tests__/unit/use-mind-map-persistence.test.tsx) and [FAQ tests](../src/__tests__/unit/site-faq.test.tsx). This does not indicate those edits were deployed.
