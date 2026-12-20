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

1. Run `npm run build` with TypeScript checks enabled, plus the [quality checks](QUALITY_CHECKS.md) against an isolated environment. Use Node.js 22 locally to match the locked dependency requirements.
2. Compare the target database's applied migrations with [the repository history](../supabase/migrations). Test migrations and recovery in staging. Apply them to the intended project only after reviewing the target and backup plan.
3. Deploy the reviewed revision. [vercel.json](../vercel.json) declares `/api/admin-sync` at `0 0 * * *`. Verify its actual presence, authorization, and run results in deployment logs. Database-side cron definitions are separate; check the target before relying on their schedules.
4. Smoke-test guest creation, signed-in create/save/reopen, a provider-backed request, share vs publish visibility, and owner-only access using test data.
5. Confirm the deployed SHA and open the live changelog to verify its version, date, and detail URL. Record the migration status. A code rollback does not undo a database migration; use the approved database recovery plan.

For password reset, verify that Supabase Auth allows the intended origin plus `/auth/reset-password`. Run one recovery email round trip with a disposable staging account, opening the link in the browser that requested it.

No live Vercel settings, deployed revision, Supabase schema, or cron run was checked for this document.

### Database baseline and upgrade checks

The initial remote schema version, `20260614150629`, now defines the application tables needed by later migrations. It was reconstructed from the two original schema files in Git history and checked against the generated database types and migration chain. The version is unchanged so a linked database that already recorded it proceeds with pending migrations. Review the migration history before upgrading a database provisioned outside that history.

The **Database migrations** CI job uses a disposable local Supabase stack. It resets to the complete migration history for a fresh install, then separately resets to version `20261002000007`, inserts fixtures, and applies pending migrations. In both cases it checks profile creation, preserved map and chat data, publication access, account deletion, and cron registration. Verify a hosted upgrade on a separate staging copy with the target's actual migration history and data shape before release.

### Self-service account deletion

Apply the migration 20261210000001_self_service_account_deletion.sql in staging before exposing the new Profile → Security flow. The server action must run with the server-only service role. The function commits owned account data cleanup, Auth deletion, and the aggregate survey count together. User-owned Storage objects block deletion instead of allowing a partial success; MindScape currently does not write account-owned objects through Supabase Storage.

Use a disposable account in staging. Sign in, save a map, create a chat and publish or share a sample map. In Profile → Security, choose one reason (or **Prefer not to say**) and confirm deletion. Verify that the account can no longer sign in with its old password, originals and share links are gone, and the reason total advances exactly once. Repeat using Google sign-in and verify that a stale session is asked to sign in again. Do not test with a real user's data.

The feedback model follows short categories used in [Stripe's cancellation survey](https://docs.stripe.com/api/customer_portal/configurations/create), tailored to MindScape. Only aggregate reason counts are retained.
