# 🚀 MindScape — Product Improvement Roadmap

A strategic development plan detailing recommended steps for refactoring technical debt, updating dependencies, and expanding the feature set.

---

## 📅 Roadmap Overview

```
  Short-Term (1-3 Months)      Medium-Term (3-6 Months)       Long-Term (6-12 Months)
┌─────────────────────────┐   ┌──────────────────────────┐   ┌───────────────────────────┐
│ • Secure Admin API      │   │ • Upgrade to React 19    │   │ • Real-time Collaboration │
│ • Refactor God Files    │   │ • OpenRouter Fallback    │   │ • Mobile Wrapper (Tauri)  │
│ • Write Server Tests    │   │ • Canvas Render Update   │   │ • Custom Model Tuning     │
│ • Fix Dev Dependencies  │   │ • Action Rate Limiting   │   │ • Offline Mode Support    │
└─────────────────────────┘   └──────────────────────────┘   └───────────────────────────┘
```

---

## 🛠️ Phases & Deliverables

### Phase 1: Security & Stability (1-3 Months)

The focus of this phase is resolving immediate security concerns, structural debt, and developer friction.

- [x] **Secure Admin endpoints**: Server-side validation using `isUserAdminServer()` / `requireAdmin()` inside `/api/admin/*` handlers blocks client-side bypass attempts.
- [x] **Refactor `actions.ts`**: Split the monolithic file into domain-specific modules under `src/app/actions/` (`core.ts`, `core-actions.ts`, `generation.ts`, `nodes.ts`, `chat.ts`, `admin.ts`, `utility.ts`, `index.ts`).
- [ ] **Refactor `chat-panel.tsx`**: Finish decomposing the chatbot interface into smaller sub-components (beyond `ChatComposer`, `ChatHistoryView`, `ChatPinsView`, `PinChatView`).
- [x] **Dependency cleanup**: Pruned unused direct dependencies (`three`, `@types/three`, `pg`, `@types/pg`, unused remark/rehype direct entries) from `package.json`.
- [ ] **Expand server action tests**: Add unit/integration tests for core map-generation server actions in `src/app/actions/generation.ts` (beyond `learning-actions.test.ts` and `community-actions.test.ts`).

---

### Phase 2: Platform Modernization & Scaling (3-6 Months)

This phase aims to upgrade underlying dependencies, optimize rendering performance, and establish redundancy.

- [ ] **Upgrade to React 19**: Clean up the current package version mismatch. Resolve package discrepancies to officially support React 19's rendering enhancements and async transitions.
- [x] **Implement multi-provider fallback**: OpenRouter, NVIDIA, and FreeLLMAPI adapters (`src/ai/providers/`) provide automatic failover when configured alongside Pollinations.ai.
- [ ] **HTML5 Canvas migration**: Upgrade the visual tree renderer in `mind-map-tree-view.tsx` from SVG to HTML5 Canvas to support high-density mind maps (>200 nodes) without frame rate drops.
- [x] **Action Rate-Limiting**: Per-user sliding-window rate limiting (`src/lib/rate-limit.ts`) protects AI server actions and API routes (distributed Redis/KV remains a future scale option).

---

### Phase 3: Collaborative & Mobile Ecosystems (6-12 Months)

This phase expands the product's reach and introduces collaboration tools.

- [ ] **Real-time collaboration**: Introduce operational transformation or CRDTs (using Yjs or Supabase Broadcast channels) to enable multiple users to edit the same mind map concurrently.
- [ ] **Tauri Mobile wrapper**: Package the web application into a desktop and mobile app wrapper using Tauri, enabling offline caching and local database synchronization.
- [ ] **Custom AI Model Tuning**: Add a developer dashboard allowing teams to select custom models or link their own OpenAI/Anthropic keys for generation.

---

## 📚 Reference Handbooks

For detailed implementation and operational information, refer to:
- [System Architecture Diagram](ARCHITECTURE.md) — System layers and provider maps
- [Technical Debt Registry](TECHNICAL_DEBT.md) — Current refactoring logs and priorities
- [Coding Standards & Guidelines](CODING_STANDARDS.md) — Code convention and folder standards
- [Security Audit Register](SECURITY_AUDIT.md) — Hardening goals and RLS policies
