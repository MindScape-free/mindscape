# MindScape

MindScape turns topics and supported source material into interactive mind maps you can explore, study, save, and share.

- **Create Map** starts with one topic, supported file, or link.
- **Compare Topics** compares two inputs side by side.
- **Combine Sources** builds one map from ready files, links, and notes.
- **Canvas** is the map workspace. It includes exploration, explanations, practice, nested maps, source views, and a separate AI chat panel. Availability depends on the map and session.
- **Library** holds signed-in users' saved maps. **Share Link** and **Publish to Community** are different ways of making a map visible to others.

See the [page walkthrough](docs/PAGE_WISE_WALKTHROUGH.md) and [Compare guide](COMPARE_MODE.md).

## Run locally

Use a Node version supported by the locked Next.js package; the repository's CI selects Node 20. Use the bundled npm lockfile and an isolated Supabase development project.

```bash
npm ci
npm run dev
```

Create `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the development project. A local `.env.example` may be present, but it is not tracked in this repository. Features that use server privileges or upstream providers need the matching server-side configuration. Do not copy production secrets into a local example or commit them. See [Developer Onboarding](docs/DEVELOPER_ONBOARDING.md) and [Deployment](docs/DEPLOYMENT_HANDBOOK.md) for the setup boundaries.

## Locked stack

[`package-lock.json`](package-lock.json) resolves Next.js 16.5.0, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 3.4.19, Jest 30.5.2, and Supabase JS 2.110.0. These are repository dependency versions, not a claim about a running deployment.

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
