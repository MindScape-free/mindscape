# Admin dashboard data flow

1. Product activity reaches [tracking helpers](../src/lib/tracker.ts), the [analytics route](../src/app/api/analytics/track/route.ts), or database triggers, depending on the event. AI telemetry is recorded separately by [provider orchestration](../src/ai/providers/orchestrator.ts).
2. Repository SQL defines raw activity and aggregation. [Database dictionary](DATABASE_DICTIONARY.md) distinguishes event tables, aggregates, and migration-only objects.
3. [Admin dashboard](../src/app/admin/page.tsx) and [admin hook](../src/hooks/use-admin-dashboard.ts) consume the handler results. Requests for admin data require administrative authorization; a self query is separately verified in [the unified route](../src/app/api/admin/unified/route.ts).
4. [Stats](../src/app/api/admin/stats/route.ts) uses [the admin service](../src/server/admin/admin.service.ts) and [process-local cache](../src/server/cache/admin.cache.ts). [Dashboard](../src/app/api/admin/dashboard/route.ts) assembles a separate bundle.
5. [Recompute](../src/app/api/admin/recompute/route.ts) triggers aggregate RPCs for authorized admins. [Admin sync](../src/app/api/admin-sync/route.ts) accepts authorized cron or admin requests. [Vercel configuration](../vercel.json) and [SQL cron history](../supabase/migrations/20260621000002_recompute_cron.sql) are separate scheduling sources.

The SQL migration declares active-profile and platform-stat jobs every five minutes and an all-profile recomputation every six hours at minute 15. The Vercel configuration declares a separate daily synchronization at 00:00 UTC. These are repository definitions, not proof that scheduled jobs exist or ran in the target project.

Historical documents may refer to older aggregate schemas. Use migrations and the active handlers when reconciling a metric. Distinguish active map/node totals from historical event totals; they are not interchangeable. Check actual row coverage and downstream pagination before treating an aggregate as complete. No production chart, cron result, or row count was verified here.
