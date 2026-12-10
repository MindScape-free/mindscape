# Testing guide

The repository uses [Jest with Next integration](../jest.config.ts) and [Testing Library setup](../jest.setup.ts). Unit tests are under [src/__tests__/unit](../src/__tests__/unit); integration tests under [src/__tests__/integration](../src/__tests__/integration) include both mocked and database-backed suites.

## Local, offline-first checks

```bash
npm run typecheck
npm run typecheck:unused
npm run check:docs
npm test -- --runInBand src/__tests__/unit/home-client-hero.test.tsx src/__tests__/unit/site-faq.test.tsx
npm test -- --runInBand src/__tests__/unit/unified-sources.test.tsx src/__tests__/unit/mindscape-tour.test.tsx src/__tests__/unit/changelog-data.test.ts src/__tests__/unit/changelog-preview.test.ts
npm test -- --runInBand src/__tests__/unit/canvas-save-guard.test.ts src/__tests__/unit/use-mind-map-persistence.test.tsx src/__tests__/integration/mind-map-crud.test.ts
```

Use focused file paths if connected to any non-disposable Supabase project. Several integration suites are environment-gated and exercise real writes or auth flows when Supabase credentials are present. The unrestricted test command is for an environment where any such credentials point to a disposable test database. Never add production service keys to test fixtures. Some filesystem tests create temporary files.

## CI and accessibility

[CI](../.github/workflows/ci.yml) gates the type check, unused-code check, docs check, and Home hero smoke test. The production build step runs when its required environment variables are available. The general Jest and ESLint steps currently do not fail the job. A passing focused Jest run does not replace the full TypeScript and production build checks. Do not infer the whole suite passed from a green CI job.

Use `node scripts/contrast-check.mjs` to check the repository's selected color-token pairs. It is not a substitute for checking rendered screens, keyboard focus, and touch targets.

When testing changes, include failure paths: missing sources, auth transitions, a failed or queued write, an out-of-date save acknowledgement, and unavailable upstream providers where relevant.
