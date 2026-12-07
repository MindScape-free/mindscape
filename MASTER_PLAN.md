# 🧠 MindScape — Master Execution Plan

**Created**: 2026-12-06  
**Status**: Phase 1 — In Progress  
**Approach**: Progressive, test-driven, one phase at a time

---

## 📋 Phase Overview

| Phase | Focus | Duration | Status |
|-------|-------|----------|--------|
| **1** | Foundation & Hygiene | Weeks 1-4 | 🟡 **ACTIVE** |
| **2** | Core UX Polish | Weeks 5-8 | ⏳ Pending |
| **3** | Intelligence & Synthesis | Weeks 9-14 | ⏳ Pending |
| **4** | Collaboration & Reach | Weeks 15-24 | ⏳ Pending |

---

## ✅ Phase 1: Foundation & Hygiene (Weeks 1-4)

**Goal**: Clean architecture, test safety, smaller bundles — no user-facing changes

### Week 1: Split Monolithic `actions.ts`

- [ ] **1.1** Analyze `actions.ts` — catalog all 30+ server actions by domain
- [ ] **1.2** Create domain action files:
  - `src/app/actions/generation.ts` — map generation actions
  - `src/app/actions/nodes.ts` — node operations (explain, quiz, expand)
  - `src/app/actions/chat.ts` — chat streaming, sessions
  - `src/app/actions/admin.ts` — admin operations
  - `src/app/actions/utility.ts` — translate, export, share, award-points
- [ ] **1.3** Update all imports across codebase (grep for `from '@/app/actions'`)
- [ ] **1.4** Verify build passes, typecheck passes
- [ ] **1.5** Run existing tests — ensure no regressions

### Week 2: Decompose `chat-panel.tsx` (150KB → modular)

- [ ] **2.1** Create `src/components/chat/` subfolder structure
- [ ] **2.2** Extract sub-components:
  - `ChatInput.tsx` — message input, file upload, voice
  - `ChatHistorySidebar.tsx` — session list, search
  - `QuizEngine.tsx` — quiz generation, answering, results
  - `PinnedMessagesPanel.tsx` — CRUD for pinned messages
  - `ChatMessageList.tsx` — message rendering, streaming
  - `ChatHeader.tsx` — model selector, persona, actions
- [ ] **2.3** Refactor `chat-panel.tsx` to compose extracted components
- [ ] **2.4** Add dynamic imports for heavy deps (react-markdown, katex, prismjs)
- [ ] **2.5** Verify lazy loading works — chunk analysis

### Week 3: Test Infrastructure & E2E

- [ ] **3.1** Move `@testing-library/dom` to `devDependencies` in `package.json`
- [ ] **3.2** Set up Playwright config (`playwright.config.ts`)
- [ ] **3.3** Write smoke test: `generation → canvas → chat → save`
- [ ] **3.4** Write smoke test: `multi-source → compare → export`
- [ ] **3.5** Add CI step for Playwright (GitHub Actions / Vercel)

### Week 4: React Compiler Fixes & Performance

- [ ] **4.1** Fix ref mutations in `chat-panel.tsx` (wrap in `useEffect`)
- [ ] **4.2** Fix synchronous `setState` in `useEffect` loops
- [ ] **4.3** Fix `use-mind-map-persistence.ts` memoization
- [ ] **4.4** Run `npm run lint` — target 0 errors
- [ ] **4.5** Bundle analysis — verify chunk size reductions

---

## ⏳ Phase 2: Core UX Polish (Weeks 5-8)

*To be planned in detail after Phase 1 completion*

### High-Level Items:
- Keyboard-first canvas navigation (arrow keys, shortcuts)
- Command palette (⌘K) — global actions
- Smart session restore (scroll, open panels, last map)
- Node-level copy/share as mini-map
- Dark/light/system theme toggle
- SVG → Canvas migration for >100 nodes (progressive)
- Toast/XP animation performance pass

---

## ⏳ Phase 3: Intelligence & Synthesis (Weeks 9-14)

*To be planned after Phase 2*

### High-Level Items:
- AI Gap Analysis button
- Multi-source Contradiction Detector
- Knowledge Alchemy v2 (structured fusion)
- Bidirectional Chat ↔ Mind Map pipeline
- Custom persona presets
- Auto-tagging & semantic search in Library

---

## ⏳ Phase 4: Collaboration & Reach (Weeks 15-24)

*To be planned after Phase 3*

### High-Level Items:
- Real-time co-editing (Yjs + Supabase Broadcast)
- Shared workspaces / teams
- Public map embeds (iframe)
- Mobile PWA (Tauri later)
- Export: Notion, Obsidian, Anki, Markdown, PDF
- AI Model Marketplace (OpenRouter, custom keys)

---

## 📝 Execution Rules

1. **One task at a time** — complete, verify, commit, then next
2. **Test after each task** — `npm run typecheck`, `npm run lint`, `npm run test`
3. **Git commit per logical unit** — clear messages
4. **Update this plan** — check off items, add notes
5. **No scope creep** — Phase 1 only until done

---

## 📦 Current Sprint: Phase 1, Week 1 — Split `actions.ts`

### Task 1.1: Catalog Actions
**File**: `src/app/actions.ts` (1,681 lines)
**Output**: Markdown inventory of all actions by domain

### Task 1.2: Create Domain Files
**Target structure**:
```
src/app/actions/
├── generation.ts   # generateMindMapAction, generateComparisonMapAction, etc.
├── nodes.ts        # explainNodeAction, generateQuizAction, expandSubMapAction, etc.
├── chat.ts         # chatAction, streamChatAction, chat persistence
├── admin.ts        # admin-only actions
├── utility.ts      # translateMindMapAction, awardPointsAction, share/export
└── index.ts        # re-export all for backward compatibility
```

### Task 1.3: Update Imports
**Scope**: All files importing from `@/app/actions` or `../actions`

### Task 1.4: Verify
**Commands**: `npm run build`, `npm run typecheck`, `npm run test`

### Task 1.5: Regression Check
**Run**: Existing test suite + manual smoke test

---

## 🚀 Next Action

**Start Task 1.1**: Read and catalog `src/app/actions.ts`