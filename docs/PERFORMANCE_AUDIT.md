# Performance review

This document records source-level observations, not measured production timings or a bundle-size report.

| Area | Present implementation | What to measure next |
| --- | --- | --- |
| Home | [HomeClient](../src/app/HomeClient.tsx) uses dynamic imports for selected expensive UI and separates input modes. | Time to interactive and first-input responsiveness with a cold cache and narrow viewport. |
| Canvas | [CanvasClient](../src/app/canvas/CanvasClient.tsx), [tree view](../src/components/mind-map/mind-map-tree-view.tsx), and [render timing hook](../src/hooks/use-render-timing.ts). | Large-map pan/zoom, expand latency, long tasks, and time to first usable node. |
| Library and Community | Both query limited initial batches; then presentation-side filtering changes what the user can discover. | Query payload size, response time, stale responses, and search coverage when paginated. |
| AI requests | [Orchestrator](../src/ai/providers/orchestrator.ts) supports fallback and retry; [generation actions](../src/app/actions/generation.ts) use caches. | Separate first-token, full response, cache hit, and provider retry/failover timings. |
| Persistence | [Save hook](../src/hooks/use-mind-map-persistence.ts) writes core data and performs related work. | Time to confirmed write versus optional indexing, imagery, or analytics. |

Benchmark a known commit with repeatable datasets and provider conditions. Record device, browser, network, build mode, and cold/warm status. Do not infer numbers from source or ignore cache correctness to improve hit rate. See the [architecture](ARCHITECTURE.md) and [technical debt](TECHNICAL_DEBT.md).
