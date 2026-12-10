# Security review: current checkout

This is a defensive source review, not a penetration test, certification, or assessment of live production. Controls described below are present in the checkout; deployment and policy effects need staging verification.

| Area | Source controls and limits |
| --- | --- |
| Authentication | [Proxy](../src/proxy.ts), [request/session verification](../src/lib/supabase-server.ts), and [server action auth](../src/lib/require-auth.ts). Check both the route and the underlying database policy. |
| Data access | [RLS scoping migration](../supabase/migrations/20260801000004_scope_all_rls_policies.sql), ownership predicates in [data helpers](../src/lib/supabase-db.ts), and different public/share-link paths. Privileged clients must remain server-side. |
| Untrusted URLs and files | [Outbound URL guard](../src/lib/ssrf-guard.ts), request schemas, size checks, and parsing limits. Keep these controls on network boundaries; a UI check alone is not sufficient. |
| Browser protection | [Next config](../next.config.ts) defines response headers; rendering code still needs to treat AI output and user/source material as untrusted. |
| Provider and server credentials | [Environment reader](../src/lib/env.ts) and [provider orchestration](../src/ai/providers/orchestrator.ts). Do not copy private keys or assume all upstream retention policies are the same. |
| Resource controls | [Rate limiter](../src/lib/rate-limit.ts), [SQL rate limit migration](../supabase/migrations/20261002000003_stateless_rate_limiter.sql), and per-handler validation. |

## Open verification and remediation

- Separate private-source generation and map summaries from shared cache reuse. Scope request identity to the inputs, verified user, and appropriate provider settings.
- Replace raw rendered HTML with a safe renderer for untrusted text. Preserve code/math functionality while eliminating unneeded raw insertion.
- Review fallback rate accounting and distinguish denied, unavailable, and process-local fallback behavior in tests.
- Verify applied migrations and access boundaries with disposable staging accounts. Avoid asserting policy enforcement, provider retention, or credential hygiene from a source review alone.

See [technical debt](TECHNICAL_DEBT.md), [database dictionary](DATABASE_DICTIONARY.md), and [deployment checks](DEPLOYMENT_HANDBOOK.md).
