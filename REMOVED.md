# Removed & Archived Artifacts

> Historical removal ledger. Paths, dependency state, and local archive availability below describe past cleanup, not a fresh inventory. Use [the current documentation index](docs/DOCUMENTATION_COVERAGE_REPORT.md) and the working tree for present behavior.


All untracked artifacts moved to `.removed/` (preserving relative paths) and confirmed dead code/dependencies removed across the codebase are logged below with path, reason, and verification evidence.

## December 10, 2026: retired creation and review UI

- Removed the unmounted Compare composer and its input, prompt, and generation internals. The legacy viewer, data shape, history, and disabled creation action remain. The retirement test still verifies that old requests do not reach provider resolution or web search.
- Removed the unmounted Canvas review drawer, its client hook, and their private browser event. Map indexing, server-side review scoping, existing schedule data, and Canvas Q&A remain.
- Removed orphaned breadcrumb, minimap, and mode-badge components and an unused review icon. Retired the uninvoked `fix-as-any-canvas.js` maintenance script.
- Checked the resolved import graph from route and config entry points, plus scripts, tests, dynamic imports, and code references. Only tests exclusive to removed code were dropped; retained legacy and server paths still have coverage.

## Earlier cleanup: unreachable and unreferenced code

- **Knowledge Alchemy:** Both Canvas controls had unconditional false guards. Removed the unreachable generation and node-selection flow, and corrected About page copy. Existing saved maps, historical XP events, Compare Mode, and multi-source synthesis are not changed.
- **Unreferenced modules:** Removed the unused provider and mind-map re-export files, the standalone API cache (actions use their own TTL cache), the detached pinned-message dialog and performance monitor, and the unused table and loading components. The renderable pinned-message views stay.
- **Unused variants and helpers:** Removed the unreferenced full model selector (Profile uses the compact selector) and unused helpers for depth, image size, timestamps, achievement progress, and session storage.

Candidates were checked against the active checkout’s imports, module paths, tests, and scripts. Next.js file-based routes, database schemas and migrations, static assets, and archived artifacts were not treated as dead code.

## Untracked Artifacts Moved to `.removed/`

| Original Path | Archived Path | Reason | Evidence |
|---|---|---|---|
| `jest-results.json` | `.removed/jest-results.json` | Stale generated Jest `--json` output artifact (untracked, gitignored via `*.json`) | `git ls-files jest-results.json` empty; 0 references in `src/`, `scripts/`, or `docs/` |
| `jest-results-phase1.json` | `.removed/jest-results-phase1.json` | Stale historical Phase 1 Jest `--json` output artifact (untracked, gitignored via `*.json`) | `git ls-files jest-results-phase1.json` empty; 0 references in `src/`, `scripts/`, or `docs/` |
| `tmp/unused-imports.txt` | `.removed/tmp/unused-imports.txt` | Stale generated `tsc` unused-imports scan artifact (untracked, gitignored via `tmp/`) | `git ls-files tmp/unused-imports.txt` empty; regenerated on demand by `scripts/remove-unused-imports.mjs --scan` |

## Dead Code & Unused Dependencies Removed by Owners

### `@bugs-ai-lib`

| Path / Symbol | Reason | Evidence |
|---|---|---|
| `src/ai/tools.ts` | Unused AI tool stubs (`webSearchTool`, `calculatorTool`, `timeTool`, `defaultTools`) | 0 imports across `src/` & `scripts/` (verified static, dynamic, tests) |
| `src/hooks/learning/useConceptMastery.ts` | Unused hook | 0 imports across `src/` & `scripts/` |
| `src/hooks/learning/useLearningPlan.ts` | Unused hook | 0 imports across `src/` & `scripts/` |
| `src/hooks/learning/useMapMastery.ts` | Unused hook | 0 imports across `src/` & `scripts/` |
| `src/lib/learning/learning-formatters.ts` | Unused learning formatters | 0 external callers |
| `src/lib/learning/learning-ui-types.ts` | Only imported by `learning-formatters.ts` | 0 external callers |
| `src/hooks/use-admin-stats.ts` | Unused admin hook (replaced by `use-admin-dashboard.ts`) | 0 imports across `src/` & `scripts/` |
| `src/hooks/use-map-sharing.ts` | Unused hook | 0 imports across `src/` & `scripts/` |
| `src/hooks/use-session-storage.ts` | Unused hook | 0 imports across `src/` & `scripts/` |
| `src/lib/qr-generator.ts` | Unused QR SVG generator (`generateQrSvg`) | 0 imports across `src/` & `scripts/` |
| `src/lib/tracking/index.ts` | Unused barrel re-export | 0 imports across `src/` & `scripts/` |
| `src/types/phase19.ts` | Unused Phase 19 types | 0 imports across `src/` & `scripts/` |
| `src/ai/flows/summarize-chunk.ts` (`summarizeChunk`, `summarizeChunksParallel`) | Unused exports (kept `extractConceptsParallel`) | 0 callers |
| `src/contexts/ai-config-context.tsx` (`getProviderApiKey`) | Duplicate/unused export (duplicates `resolveActiveProviderApiKey`) | 0 callers |
| `src/hooks/use-admin-dashboard.ts` (`refreshAllStats`) | Unused export | 0 callers |
| `src/hooks/use-toast.ts` (`actionTypes`, `ActionType`) | Unused exports | 0 callers |
| `src/contexts/xp-context.tsx` (`EVENT_LABELS`) | Unused export | 0 callers |
| `src/hooks/use-universe-graph.ts` (`DOMAINS`) | Unused export | 0 callers |
| `src/lib/listener-manager.ts` (`useListenerManager`) | Unused export | 0 callers |
| `src/lib/comparison-history.ts` (`getComparisonById`) | Unused export | 0 callers |
| `src/ai/flows/*` & internal symbols (`MAP_KNOWLEDGE_INDEXED_EVENT`, `waitForSpeechVoices`, `clearOldContext`, `NodeEnrichmentOutputSchema`, `RelatedTopicsSchema`) | Un-exported internal-only symbols; unused `InputSchema` constants replaced with TS interfaces | Verified 0 external callers |
| `src/__tests__/unit/canvas-review-drawer.test.tsx`, `review-queue-map-scope.test.tsx`, `summary-dialog-listen.test.tsx` (`React` default imports) | Unused `React` imports (`TS6133`, automatic JSX runtime) | Flagged by `node scripts/check-unused.mjs`; verified removed (`check-unused.mjs` exit 0) |

### `@security-backend`

| Path / Symbol | Reason | Evidence |
|---|---|---|
| `cors.json` | Unused Firebase/GCS CORS config | 0 references across repo (noted in `docs/TECHNICAL_DEBT.md`) |
| `src/lib/rate-limiter.ts` | Unused rate-limit wrapper | 0 imports across `src/` & `scripts/` |
| `src/server/admin/activity.service.ts` | Unused activity service duplicate | 0 imports across `src/` & `scripts/` |
| `src/app/actions/community.ts` (`checkIsAdminAction`) | Unused server action export | 0 callers across `src/` & `scripts/` |
| `src/app/ghost-actions.ts` (`checkGhostRateLimitStatus`, unused `extractWebsiteContent` import) | Unused export & import | 0 callers across `src/` & `scripts/` |
| `src/server/admin/admin.service.ts` (`getMindmapsByUser`) | Unused export | 0 callers across `src/` & `scripts/` |
| `src/server/cache/admin.cache.ts` (`getCached`, `getCacheAge`, `isCacheValid`) | Unused cache helpers (kept `getOrSetCache`, `invalidateCache`) | 0 callers across `src/` & `scripts/` |
| `src/lib/rate-limit.ts` (`getRateLimitHeaders`, `RATE_LIMITS`) | Unused exports | 0 external callers across `src/` & `scripts/` |
| `src/lib/supabase-db.ts` (`incrementAdminStat`, `upsertUserProfile`, `logActivity`, `getSupabaseClientWithOptions`) | Unused/deprecated exports (`increment_stat` RPC / `admin_stats` dropped) | 0 callers across `src/` & `scripts/` |
| `package.json` (`three`, `@types/three`, `pg`, `@types/pg`, `rehype-raw`, `rehype-stringify`, `remark-parse`, `remark-rehype`, `unified`) | Unused direct dependencies | 0 direct imports across `src/` & `scripts/` |

### `@ui-components`

| Path / Symbol | Reason | Evidence |
|---|---|---|
| `src/components/admin/ModerationCards.tsx` | Unused moderation card component | 0 imports across `src/` & `scripts/` |
| `src/components/chat/PinnedMessagesBar.tsx` | Unused pinned messages bar component | 0 imports across `src/` & `scripts/` |
| `src/components/chat/PinnedMessagesDialog.tsx` | Only imported by removed `GlobalPinnedMessagesDialog.tsx` | 0 active callers in `src/` |
| `src/components/home/community-showcase.tsx` | Unused home showcase component | 0 imports across `src/` & `scripts/` |
| `src/components/home/feature-block.tsx` | Unused home feature block component | 0 imports across `src/` & `scripts/` |
| `src/components/mind-map/GlobalPinnedMessagesDialog.tsx` | Unused global pinned messages dialog | 0 imports across `src/` & `scripts/` |
| `src/components/ui/switch.tsx` | Unused Radix switch UI primitive | 0 imports across `src/` |
| `src/components/compare/` | Empty directory | 0 files |
| `src/components/admin/AdminCommon.tsx` (`ChangeCard`) | Unused exported component | 0 callers across `src/` |
| `src/components/admin/AdminSkeletons.tsx` (`UserDetailSkeleton`, `AdminPageSkeleton`) | Unused exported skeletons | 0 callers across `src/` |
| `src/components/error-boundary.tsx` (`AsyncErrorBoundary`) | Unused exported boundary | 0 callers across `src/` |
| `src/components/admin/lib/admin-color-themes.ts` (`fullThemes`, `statCardThemes`) | Un-exported internal maps (used only by `getFullTheme`/`getStatCardTheme`) | 0 external callers across `src/` |
| `src/components/chat/ChatPinsView.tsx`, `src/components/home/process-step.tsx` (`React` default imports) | Unused `React` imports (`TS6133`) | Flagged by `node scripts/check-unused.mjs`; verified removed (`check-unused.mjs` exit 0) |
| `src/components/mind-map/compare-view.tsx` (`loadedData` -> `_loadedData`) | Unused parameter in `handleLoadComparison` (`TS6133`) | Flagged by `node scripts/check-unused.mjs`; renamed so strict unused gate passes |

### `@ui-routes`

- Removed `PerformanceMonitor` usage from `src/app/layout.tsx` (replaced `katex`/`prismjs` global CSS with route/component imports; removed duplicate `<OnboardingWizard />` from `src/app/HomeClient.tsx` and missing `/grid.svg` & external `grainy-gradients.vercel.app` references).
- Removed unused `React` default import (`TS6133`) from `src/app/feedback/FeedbackClient.tsx` (flagged by `node scripts/check-unused.mjs`; verified `check-unused.mjs` exit 0).
