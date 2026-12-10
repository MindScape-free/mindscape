# MindScape architecture

This describes the current checkout, not the deployed topology.

## Application layers

| Layer | Implementation |
| --- | --- |
| Routes and shell | [Next.js App Router](../src/app), [layout](../src/app/layout.tsx), [request proxy](../src/proxy.ts) |
| Interactive pages | [Home](../src/app/HomeClient.tsx), [Canvas](../src/app/canvas/CanvasClient.tsx), [Library](../src/app/library/LibraryClient.tsx), [Community](../src/app/community/CommunityClient.tsx) |
| Actions and HTTP | [server actions](../src/app/actions), [guest actions](../src/app/ghost-actions.ts), [route handlers](../src/app/api) |
| AI | [capability dispatch](../src/ai/client-dispatcher.ts), [provider orchestration](../src/ai/providers/orchestrator.ts), [flow modules](../src/ai/flows), [structured-output processor](../src/ai/providers/post-processor.ts) |
| Data | [Supabase client helpers](../src/lib/supabase-db.ts), [server auth/admin helpers](../src/lib/supabase-server.ts), [migrations](../supabase/migrations) |
| Learning | [map indexing](../src/lib/concept-engine.ts), [learning actions](../src/app/actions/learning-actions.ts), [Canvas review drawer](../src/components/canvas/CanvasReviewDrawer.tsx) |

## Main paths

**Create a map.** Home classifies the input and hands it to Canvas through route parameters and browser session state where applicable. Canvas selects a signed-in or guest flow. Generation assembles source context, chooses a provider, parses structured output, and maps it to Canvas data. Compare has its own schema and renderer.

**Save.** Signed-in Canvas saves use the [persistence hook](../src/hooks/use-mind-map-persistence.ts). The current save path distinguishes a pending revision from a confirmed write; an older write cannot acknowledge a newer local revision. Source material can be stored separately from map content. Guest maps use [browser-local storage](../src/lib/ghost-storage.ts), not the signed-in Library.

**Study.** Explanation, quiz, and chat flows use the active map as context where applicable. [The chat route](../src/app/api/chat/stream/route.ts) and [reader](../src/hooks/use-streaming-chat.ts) implement a separate streaming path. Map indexing feeds concepts and review tools; it is distinct from document structure extraction in [the knowledge engine](../src/knowledge-engine).

**Share.** Ownership, unlisted link access, and Community publishing are separate paths. See the [database dictionary](DATABASE_DICTIONARY.md) and [security notes](SECURITY_AUDIT.md) for the boundaries.

## Operation

Supabase Auth and repository SQL describe the intended data policies. [Vercel configuration](../vercel.json) declares an application cron route. [CI](../.github/workflows/ci.yml) defines checks and gates. Neither the code nor these files prove live project state; see [Deployment](DEPLOYMENT_HANDBOOK.md) and the [ADR index](DOCUMENTATION_COVERAGE_REPORT.md#decision-records).
