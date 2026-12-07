# 📓 MindScape — Technical Debt Registry

This registry tracks architectural, structural, and implementation debt in the MindScape codebase, listing each item's impact, complexity, and priority.

---

## 📋 Debt Register

### 1. Monolithic Server Actions File (`src/app/actions.ts` — Resolved)
- **Status**: ✅ **Resolved** — `src/app/actions.ts` has been split into domain-focused modules under `src/app/actions/` (`core.ts`, `core-actions.ts`, `generation.ts`, `nodes.ts`, `chat.ts`, `admin.ts`, `utility.ts`, plus `index.ts` for backward-compatible re-exports).

### 2. Giant Component Files
- **Description**: Multiple UI components remain over 40 KB in file size:
  - `chat-panel.tsx` (124.7 KB)
  - `compare-view.tsx` (106.2 KB)
  - `mind-map.tsx` (78.3 KB)
  - `explanation-dialog.tsx` (61.1 KB)
  - `DashboardTab.tsx` (49.3 KB)
  - `mind-map-tree-view.tsx` (41.6 KB)
- **Impact**: Slow component compilation, high cognitive load for maintainers, difficult refactoring.
- **Remediation**: Continue decomposing each component into smaller, single-responsibility files inside subfolders (building on the `user-detail/` and `chat/` extractions).
- **Priority**: 🔴 **CRITICAL** | **Effort**: High (3-4 days)

### 3. End-to-End Browser Test Coverage
- **Description**: While Phases 12–19 introduced comprehensive unit and integration test suites covering concept graphs, mastery calculations, spaced review scheduling, synoptic assessments, Ed25519 cryptography, and RLS policies across 30+ test files, the project lacks end-to-end browser smoke and regression tests for full multi-page flows.
- **Impact**: Multi-step user journeys (e.g. generation → canvas → universe graph → synoptic assessment → credential issuance) rely on manual QA.
- **Remediation**: Add Playwright test specs automating the end-to-end flow from mind map creation to competency badge verification.
- **Priority**: 🟠 **HIGH** | **Effort**: Medium (2-3 days)

### 4. Direct Database Operations in Components
- **Description**: Components occasionally trigger database queries directly via client-side Supabase references instead of relying on custom API routes or server actions.
- **Impact**: Spreads query logic across the UI layer, complicates security policy reviews, couples UI components directly with the database schema.
- **Remediation**: Standardize all database read/write operations through clean database hooks or server actions.
- **Priority**: 🟠 **HIGH** | **Effort**: Medium (2 days)

### 5. Stale / Dead Files (Resolved)
- **Status**: ✅ **Resolved** — Unused root config (`cors.json`), stale artifacts, unused hooks/libs/types (`src/ai/tools.ts`, `src/lib/qr-generator.ts`, `src/lib/rate-limiter.ts`, `src/server/admin/activity.service.ts`, etc.), and unused UI components (`ModerationCards.tsx`, `PinnedMessagesBar.tsx`, `GlobalPinnedMessagesDialog.tsx`, `src/components/compare/`, etc.) were removed and logged in `REMOVED.md`.

### 6. Dependency Configuration Issues (Resolved)
- **Status**: ✅ **Resolved** — `@testing-library/dom` is in `devDependencies`, and unused direct dependencies (`three`, `@types/three`, `pg`, `@types/pg`, `rehype-raw`, `rehype-stringify`, `remark-parse`, `remark-rehype`, `unified`) were removed from `package.json`.

### 7. React Compiler & ESLint Hook Failures
- **Description**: Earlier linter audits flagged React Compiler ref-during-render and hook warnings; route and component passes have resolved ESLint errors across `src/app/**` and `src/components/**`. Keep `npm run lint` passing cleanly in CI.
- **Priority**: 🟢 **LOW** | **Effort**: Ongoing maintenance
