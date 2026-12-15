# Production preflight — 2026-12-15
Read-only inspection of the connected MIND MAP project in ap-south-1. Project is ACTIVE_HEALTHY; public schema has 33 tables, RLS enabled on each listed table. Existing chat_sessions, users, user_profiles, user_settings and map_sources column types are consistent with the inspected adapters. This does not prove all existing RLS policies or RPCs are correct.

## Migration reconciliation
Nine repository migration versions were not listed in the live migration ledger at review time:
- 20261210000001 self-service account deletion
- 20261210000002 first-map feedback
- 20261210000003 daily Canvas feedback
- 20261210153428 atomic guest map import
- 20261210170000 admin user login dates
- 20261215000001 agent backend
- 20261215000002 agent billing
- 20261215000003 agent files
- 20261215000004 agent compatibility

Before applying anything, compare actual objects/functions and migration history (including any remote-only versions); back up the live database, run the fresh/upgrade CI jobs and native ADK integration, then reconcile in a test environment. Do not reset the live database. Do not assume every ledger difference represents an absent object.

## Database advisors
Existing warnings include function privilege/search-path review, duplicate indexes, overlapping RLS policies and RLS query efficiency. Treat these as review findings, not proof of an exploit. Address in narrowly scoped migrations with tests for affected callers. The compatibility migration additionally restricts server-managed administrator-role writes and tests the column permissions while retaining existing client profile fields. See https://supabase.com/docs/guides/database/database-linter for guidance.

## Deployment gate
Do not enable routing or quota flags until CI and real staging smoke tests pass, a default plan and approved model mapping are configured, and a live provider has been verified. Stripe remains disabled unless configured and tested. Historic attachment migration is separate and must preserve existing content. Existing users, chats, maps and credentials remain untouched by this review.
