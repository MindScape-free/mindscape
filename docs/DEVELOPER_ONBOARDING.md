# Developer onboarding

1. Install Node.js 22 and npm locally. Node 22 meets the requirements of both locked Next.js and Supabase client packages. [CI](../.github/workflows/ci.yml) currently still selects Node 20; do not use that workflow setting as the local setup requirement.
2. Run `npm ci` in the repository. The `prepare` script configures the local Git hook path.
3. Create `.env.local` with the two variables shown below. Use a development Supabase project or a local Supabase instance. Set the public URL and publishable key to that same project. Add only the server settings needed for the features you intend to test.
4. Run `npm run dev`. Open the URL printed by Next.js. Try Home and Canvas with a disposable account and nonsensitive source text.
5. Run `npm run typecheck` and `npm run check:docs`, then use the [offline test entry points](TESTING_GUIDE.md) before broader checks.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=your-development-project-url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-development-project-publishable-key
```

These are placeholders, not usable credentials. Inspect [the environment reader](../src/lib/env.ts) for optional settings, and keep server credentials out of `NEXT_PUBLIC_*` variables.

## Where to work

| Task | Entry point |
| --- | --- |
| Change first-run map creation | [HomeClient.tsx](../src/app/HomeClient.tsx) |
| Change Canvas navigation or saves | [CanvasClient.tsx](../src/app/canvas/CanvasClient.tsx), [router](../src/hooks/use-mind-map-router.ts), [persistence](../src/hooks/use-mind-map-persistence.ts) |
| Change a provider integration | [provider adapters](../src/ai/providers), [AI settings](../src/contexts/ai-config-context.tsx) |
| Change an HTTP route or action | [API reference](API_REFERENCE.md) |
| Change shared site FAQ copy | [faq.ts](../src/data/faq.ts); the Help Center and structured data reuse this source |
| Change schema or policies | [migrations](../supabase/migrations) and [database dictionary](DATABASE_DICTIONARY.md) |

## Avoid accidental remote changes

`db:migrate` pushes SQL to its configured target, `db:reset` resets database state, `db:types` overwrites the checked-in types from the linked project, and `db:backfill` can mutate data. Identify and confirm a disposable or approved target first. Type checks and source review do not require these commands. For app framework changes, see [AGENTS.md](../AGENTS.md) and the Next.js documentation included in the installed package.
