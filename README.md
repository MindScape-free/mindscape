# MindScape

MindScape turns topics and supported source material into interactive mind maps you can explore, study, save, and share.

- **Create Map** starts with one topic, supported file, or link.
- **Combine Sources** lets signed-in users start with one topic, link, note, or supported file, or bring several sources into one map.
- **Canvas** is the map workspace. It includes Explore and Branch views, explanations, quizzes, node Q&A, nested maps, source views, and a separate AI chat panel. Availability depends on the map and session.
- **Library** holds signed-in users' saved maps. **Share Link** and **Publish to Community** are different ways of making a map visible to others.

See the [page walkthrough](docs/PAGE_WISE_WALKTHROUGH.md) and [saved comparison guide](COMPARE_MODE.md). New comparison maps are no longer created.

## Run locally

Use Node.js 22 locally; the locked Supabase client requires at least Node 22. The current GitHub workflow still selects Node 20, so it does not match that dependency requirement. Use the bundled npm lockfile and an isolated Supabase development project.

```bash
npm ci
npm run dev
```

Create `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the development project. A local `.env.example` may be present, but it is not tracked in this repository. Features that use server privileges or upstream providers need the matching server-side configuration. Do not copy production secrets into a local example or commit them. See [Developer Onboarding](docs/DEVELOPER_ONBOARDING.md) and [Deployment](docs/DEPLOYMENT_HANDBOOK.md) for the setup boundaries.

If Next exits with a native `memory allocation ... failed` error, check Windows Task Manager > Performance > Memory > Committed first. Close unused apps or restart if committed memory is close to its limit. Increasing Node's JavaScript heap limit does not add system memory. For a lower-memory local run, try `npm run dev:low-memory`. It uses one compiler worker and more aggressive Turbopack cache eviction, and can be slower. If you need to compare bundlers, run `npm run dev:low-memory -- --webpack` instead. Production builds are unchanged.

## Locked stack

[`package-lock.json`](package-lock.json) resolves Next.js 16.5.0, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 3.4.19, Jest 30.5.2, and Supabase JS 2.110.0. These are repository dependency versions, not a claim about a running deployment.

For the latest release and its date, see [the changelog source](src/lib/changelog-data.ts).

## Development checks

```bash
npm run typecheck
npm run typecheck:unused
npm run check:docs
npm test -- --runInBand src/__tests__/unit/home-client-hero.test.tsx src/__tests__/unit/site-faq.test.tsx
```

The unrestricted test command can discover integration suites that use Supabase credentials. Use the [offline commands in the testing guide](docs/TESTING_GUIDE.md) if this checkout points to a non-disposable database. Use `npm run build` to check a production build with development or staging configuration.

## Code and documentation

| Area | Start here |
| --- | --- |
| App pages and server routes | [src/app](src/app), [API reference](docs/API_REFERENCE.md) |
| React components, hooks, and state | [architecture](docs/ARCHITECTURE.md), [component inventory](docs/COMPONENT_INVENTORY.md) |
| Providers and structured generation | [src/ai](src/ai), [provider ADR](docs/adr/ADR-001-AI-Provider.md) |
| Schema and repository migrations | [database dictionary](docs/DATABASE_DICTIONARY.md), [supabase/migrations](supabase/migrations) |
| Visual conventions | [design system](docs/DESIGN_SYSTEM.md) |
| Maintainer guides and historical records | [documentation index](docs/DOCUMENTATION_COVERAGE_REPORT.md) |

The current source, configuration, and migrations describe this checkout. They do not establish which revision, database migration, provider model, or scheduled job is active in production.
