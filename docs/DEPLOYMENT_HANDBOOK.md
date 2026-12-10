# Deployment handbook

This is a checklist for deploying the current code, not evidence that any step has been run on a hosted project.

## Configuration

| Setting | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server session configuration for the same Supabase target. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side operations that require elevated database access. Keep it off the browser and out of Git. |
| `ADMIN_USER_IDS` | Server-side admin configuration where applicable; review [admin verification](../src/lib/supabase-server.ts) and project roles. |
| `NEXT_PUBLIC_APP_URL` | Public app URL used by metadata or flows that need the app origin. |
| `CRON_SECRET` | Credential checked by [the admin synchronization handler](../src/app/api/admin-sync/route.ts) when cron calls it. |
| Provider settings | Configure the needed providers only. See [the environment reader](../src/lib/env.ts) and [adapters](../src/ai/providers) for the supported variable names. |

Do not infer that a setting is configured in Vercel because it appears in this table. Configure OAuth callbacks for the actual environment, using the code in [the auth callback](../src/app/auth/callback/page.tsx) and the provider's dashboard.

## Image Studio (optional)

To enable unbranded AI images, use a dedicated **Cloudflare Workers Free** account with Workers AI enabled. On the server, set `CLOUDFLARE_ACCOUNT_ID` and a scoped `CLOUDFLARE_API_TOKEN` with Workers AI access. Set `CLOUDFLARE_WORKERS_FREE_ONLY=true` only after verifying that account is on the Free plan and is not using paid inference or prepaid gateway credits. This switch is an operator acknowledgement, not a provider plan lookup. Never prefix the token with `NEXT_PUBLIC_`.

Without configuration, AI generation is disabled and maps still have a local cover. When quota runs out, Studio reports the limit rather than falling back to a paid or legacy image endpoint. Verify with a nonsensitive prompt on staging before enabling it for users.

## Release workflow

1. Build and run the [checks](TESTING_GUIDE.md) against an isolated environment.
2. Compare the target database's applied migrations with [the repository history](../supabase/migrations). Test migrations and recovery in staging. Apply them to the intended project only after reviewing the target and backup plan.
3. Deploy the reviewed revision. [vercel.json](../vercel.json) declares `/api/admin-sync` at `0 0 * * *`. Verify its actual presence, authorization, and run results in deployment logs. Database-side cron definitions are separate; check the target before relying on their schedules.
4. Smoke-test guest creation, signed-in create/save/reopen, a provider-backed request, share vs publish visibility, and owner-only access using test data.
5. Confirm the deployed SHA and record the migration status. A code rollback does not undo a database migration; use the approved database recovery plan.

No live Vercel settings, deployed revision, Supabase schema, or cron run was checked for this document.
