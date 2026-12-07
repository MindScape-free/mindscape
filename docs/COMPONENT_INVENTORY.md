# 🧩 MindScape — Component Inventory

A comprehensive catalog of all components in the MindScape codebase, detailing their size, role, dependencies, and code hygiene status.

> **Note**: Sizes are actual byte counts measured from disk (`fs.statSync`).

---

## 🛠️ UI Primitives (`src/components/ui/`)
*Foundational, design-system-aligned wrappers (built on Radix UI and Tailwind CSS).*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `accordion.tsx` | 2,227 | 2.2 KB | Expandable content panels | `@radix-ui/react-accordion` | Clean |
| `alert-dialog.tsx` | 4,562 | 4.5 KB | Modal confirmation dialogs | `@radix-ui/react-alert-dialog` | Clean |
| `avatar.tsx` | 1,469 | 1.4 KB | Circular user profiles / images | `@radix-ui/react-avatar` | Clean |
| `badge.tsx` | 1,045 | 1.0 KB | Small contextual labeling | `class-variance-authority` | Clean |
| `button.tsx` | 2,116 | 2.1 KB | Interactive button triggers | `@radix-ui/react-slot` | Clean |
| `card.tsx` | 1,933 | 1.9 KB | Framed layout boxes | CSS design tokens | Clean |
| `checkbox.tsx` | 1,175 | 1.1 KB | Accessible form checkboxes (`>=24px` target) | `@radix-ui/react-checkbox` | Clean |
| `dialog.tsx` | 4,113 | 4.0 KB | Standard modal interfaces | `@radix-ui/react-dialog` | Clean |
| `dropdown-menu.tsx` | 7,549 | 7.4 KB | Context menu popovers | `@radix-ui/react-dropdown-menu` | Clean |
| `input.tsx` | 653 | 0.6 KB | Single-line form entry | Standard inputs | Clean |
| `label.tsx` | 750 | 0.7 KB | Typography labels for inputs | `@radix-ui/react-label` | Clean |
| `loading.tsx` | 4,182 | 4.1 KB | Fallback skeleton & loading primitives | Lucide icons | Clean |
| `scroll-area.tsx` | 1,719 | 1.7 KB | Scrollable area with custom scrollbars | `@radix-ui/react-scroll-area` | Clean |
| `select.tsx` | 6,282 | 6.1 KB | Form select fields | `@radix-ui/react-select` | Clean |
| `separator.tsx` | 803 | 0.8 KB | Divider lines | `@radix-ui/react-separator` | Clean |
| `sheet.tsx` | 4,447 | 4.3 KB | Slide-out side drawer panels | `@radix-ui/react-dialog` | Clean |
| `skeleton.tsx` | 400 | 0.4 KB | Async visual loading state | Tailwind animations | Clean |
| `table.tsx` | 2,880 | 2.8 KB | Data grids | Standard table wrappers | Clean |
| `tabs.tsx` | 2,124 | 2.1 KB | Tabbed interface switcher | `@radix-ui/react-tabs` | Clean |
| `text-overflow-tooltip.tsx` | 1,635 | 1.6 KB | Auto-tooltip on text truncation | `tooltip.tsx` | Clean |
| `textarea.tsx` | 580 | 0.6 KB | Multi-line form entry | Standard inputs | Clean |
| `toast.tsx` | 4,931 | 4.8 KB | Ephemeral popups | `@radix-ui/react-toast` | Clean |
| `toaster.tsx` | 821 | 0.8 KB | Application toast provider | `use-toast` | Clean |
| `tooltip.tsx` | 1,264 | 1.2 KB | Hover labels | `@radix-ui/react-tooltip` | Clean |
| `use-reduced-motion.ts` | 936 | 0.9 KB | `prefers-reduced-motion` subscription hook | `useSyncExternalStore` | Clean |

---

## 🎨 Canvas & Mind Map Components (`src/components/mind-map/`)
*Visual representations of hierarchical and comparative knowledge graphs.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `compare-view.tsx` | 108,763 | 106.2 KB | Dimensional Architect comparison view | Canvas layouts, radar/arguments | ⚠️ **God Component** |
| `comparison-history-dialog.tsx` | 8,396 | 8.2 KB | Save/load past comparisons | `comparison-history.ts`, Dialog | Clean |
| `depth-badge.tsx` | 1,395 | 1.4 KB | Color-coded depth badges | `badge.tsx` | Clean |
| `explanation-dialog.tsx` | 62,593 | 61.1 KB | 3-level explanation, micro-quiz, Visual Insight Lab | XP context, Lucide, Audio | ⚠️ **God Component** |
| `image-generation-dialog.tsx` | 21,992 | 21.5 KB | Visual Insight Lab image generation UI | `/api/generate-image` | Moderate |
| `index.ts` | 1,039 | 1.0 KB | Mind map barrel exports | — | Clean |
| `insight-card.tsx` | 3,004 | 2.9 KB | Contextual insight details card | `badge.tsx` | Clean |
| `leaf-node-card.tsx` | 20,044 | 19.6 KB | Interactive leaf node card with mastery overlay | Tooltip, Lucide | Clean |
| `mindflow-minimap.tsx` | 4,025 | 3.9 KB | Canvas navigation helper minimap | Canvas context | Clean |
| `mind-map-accordion.tsx` | 36,711 | 35.9 KB | Collapsible tree renderer for hierarchical nodes | Lucide, Framer Motion | ⚠️ **High Complexity** |
| `mind-map-toolbar.tsx` | 34,578 | 33.8 KB | Actions toolbar (Save, Translate, Export, etc.) | Lucide, persistence hooks | ⚠️ **High Complexity** |
| `mind-map-tree-view.tsx` | 42,582 | 41.6 KB | Radial/interactive network graph renderer | SVG, Pan/Zoom, Keyboard | ⚠️ **High Complexity** |
| `mode-badge.tsx` | 1,902 | 1.9 KB | Color-coded mode badges | `badge.tsx` | Clean |
| `MultiSourceInput.tsx` | 6,875 | 6.7 KB | Input collector for merging multiple sources | Forms, Lucide | Clean |
| `source-badge.tsx` | 5,050 | 4.9 KB | Badges for source formats | `badge.tsx` | Clean |
| `SourcePillList.tsx` | 5,481 | 5.4 KB | List of uploaded sources | `badge.tsx` | Clean |
| `topic-header.tsx` | 12,424 | 12.1 KB | Title bar showing stats, modes, and metadata | `badge.tsx` | Clean |

Note: The `mind-map.tsx` orchestrator is listed separately in the standalone section below.

---

## 💬 Chat & Conversational Assistant (`src/components/chat/` & `src/components/chat-panel.tsx`)
*Real-time Q&A, streaming explanations, quizzes, and pinned messages.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `ChatComposer.tsx` | 12,497 | 12.2 KB | Message composer, attachments, voice input | `next/image`, Lucide | Clean |
| `ChatHistoryView.tsx` | 2,442 | 2.4 KB | Past chat session list | ScrollArea, Lucide | Clean |
| `ChatPinsView.tsx` | 2,842 | 2.8 KB | Pinned messages tab view | `pin-card.tsx` | Clean |
| `CreateMindmapDialog.tsx` | 16,392 | 16.0 KB | Create a mind map from chat content | Dialog, Button | Clean |
| `entity-action-menu.tsx` | 5,879 | 5.7 KB | Context menu for chat entity actions | Framer Motion, Lucide | Clean |
| `markdown-renderer.tsx` | 34,131 | 33.3 KB | Markdown + dynamic Mermaid, KaTeX & SyntaxHighlighter | `react-markdown`, `katex`, `mermaid`, `react-syntax-highlighter` | Moderate |
| `pin-card.tsx` | 6,252 | 6.1 KB | Individual pinned insight card | Card, Lucide | Clean |
| `PinChatView.tsx` | 6,817 | 6.7 KB | Focused chat view for a pinned insight | ScrollArea, Lucide | Clean |
| `PinnedMessageChatDialog.tsx` | 12,609 | 12.3 KB | Per-message pinned chat dialog | Dialog, Button | Clean |
| `quick-explain-dialog.tsx` | 19,040 | 18.6 KB | Quick AI explanation drawer for selected text | Framer Motion, Sheet/Dialog | Clean |
| `quiz-card.tsx` | 8,326 | 8.1 KB | Quiz question card with options | Framer Motion, Check icon | Clean |
| `quiz-result.tsx` | 13,727 | 13.4 KB | Quiz score breakdown and per-tag performance | Framer Motion, Trophy icon | Clean |
| `recall-challenge.tsx` | 2,420 | 2.4 KB | Recall/spaced repetition challenge widget | Framer Motion, Brain icon | Clean |
| `remark-entity-link.ts` | 1,307 | 1.3 KB | Custom remark plugin for entity link mapping | `unist-util-visit` | Clean |
| `text-selection-menu.tsx` | 2,981 | 2.9 KB | Select-to-explain popover overlay | Browser selection APIs | Clean |
| `thought-trace.tsx` | 4,052 | 4.0 KB | Expandable trace showing LLM reasoning steps | Framer Motion | Clean |

---

## 🏆 Gamification & XP Ledger (`src/components/points/`)
*Achievements, level bars, and custom XP animations.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `points-drawer.tsx` | 22,198 | 21.7 KB | Ranks, streak calendars, and points history | `XPContext`, canvas stats | Moderate |
| `LevelUpOverlay.tsx` | 5,117 | 5.0 KB | Particle animation overlay on rank up | Framer Motion | Clean |
| `xp-toast.tsx` | 3,593 | 3.5 KB | Animated floating toast for XP awards | Framer Motion | Clean |
| `rank-badge.tsx` | 1,377 | 1.3 KB | Contextual rank icon with color coding | Points Engine | Clean |

---

## 🔬 Admin & Dashboard Components (`src/components/admin/`)
*Server-moderated analytics dashboards and user drill-downs.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `DashboardTab.tsx` | 50,500 | 49.3 KB | Global stats graphs and visual activity heatmaps | SWR, charts | ⚠️ **High Complexity** |
| `UsersTab.tsx` | 16,458 | 16.1 KB | User ledger with search and export | SWR | Clean |
| `UserDetailDialog.tsx` | 22,036 | 21.5 KB | User drill-down orchestrator (decomposed into `user-detail/`) | `user-detail/*` | Clean |
| `LogsTab.tsx` | 6,787 | 6.6 KB | Real-time audit logs feed | Supabase Realtime | Clean |
| `ActivityLogCard.tsx` | 10,976 | 10.7 KB | Individual activity log entry display | Copy, Check icons | Clean |
| `AdminCommon.tsx` | 2,049 | 2.0 KB | Shared admin UI utilities (`StatCard`, loading) | Lucide | Clean |
| `AdminSkeletons.tsx` | 6,881 | 6.7 KB | Loading skeleton placeholders for admin panels | Skeleton | Clean |
| `lib/admin-color-themes.ts` | 7,971 | 7.8 KB | Theme helpers (`getFullTheme`, `getStatCardTheme`) | — | Clean |
| `user-detail/AllTimeAnalytics.tsx` | 16,002 | 15.6 KB | User all-time breakdown metrics | Admin types | Clean |
| `user-detail/UserActivityHeatmap.tsx` | 3,120 | 3.0 KB | Per-user daily activity heatmap | — | Clean |
| `user-detail/UserDetailDialogShell.tsx` | 1,276 | 1.2 KB | Dialog shell wrapper | Dialog | Clean |
| `user-detail/UserDetailHeader.tsx` | 6,652 | 6.5 KB | User header & profile summary | Avatar, Badge | Clean |
| `user-detail/UserMapAnalytics.tsx` | 20,224 | 19.8 KB | Per-user map breakdown charts | Admin types | Clean |
| `user-detail/UserMapsTable.tsx` | 10,967 | 10.7 KB | User saved maps table | Table | Clean |
| `user-detail/index.ts` | 406 | 0.4 KB | User detail barrel exports | — | Clean |

---

## 🏠 Homepage & Layout Components (`src/components/home/`)
*Hero sections, feature grids, stats counters, and input configurations.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `faq-section.tsx` | 331 | 0.3 KB | FAQ section on home page (wraps global `FAQSection`) | `faq-section.tsx` | Clean |
| `process-step.tsx` | 4,727 | 4.6 KB | Step-by-step pipeline display | LucideIcon | Clean |
| `quick-start-grid.tsx` | 24,967 | 24.4 KB | Hero input & quick-start category browser | Forms, motion | Moderate |
| `recent-maps.tsx` | 5,943 | 5.8 KB | User's recent mind maps as shortcuts | Persistence Hook | Clean |
| `section-container.tsx` | 1,575 | 1.5 KB | Section wrapper with title and subtitle | `cn` utility | Clean |
| `source-type-cards.tsx` | 12,019 | 11.7 KB | Home page grid cards describing input options | Lucide, motion | Clean |
| `stats-counter.tsx` | 6,185 | 6.0 KB | Dynamic counter animations showing platform totals | Framer Motion | Clean |

---

## 🧩 Standalone Components (`src/components/`)
*Application-level components outside feature subfolders.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `mind-map.tsx` | 80,146 | 78.3 KB | Core orchestrator for mind map views & dynamic dialogs | Framer Motion, Hooks | ⚠️ **God Component** |
| `chat-panel.tsx` | 127,730 | 124.7 KB | Sliding sheet for chat, quizzes, and history | `useStreamingChat`, `markdown-renderer` | 🚨 **Severe** |
| `navbar.tsx` | 13,097 | 12.8 KB | Global navigation bar + dynamic `LoginDialog` | Auth Context | Clean |
| `auth-form.tsx` | 17,369 | 17.0 KB | Sign in / Sign up form with email + Google OAuth | Framer Motion | Clean |
| `model-selector.tsx` | 12,654 | 12.4 KB | AI model & provider selection dropdown | Select, Badge | Clean |
| `onboarding-wizard.tsx` | 27,602 | 27.0 KB | Guided walkthrough for first-time visitors | Framer Motion | Moderate |
| `notification-center.tsx` | 15,675 | 15.3 KB | Notification bell + dropdown panel | Sheet, ScrollArea | Clean |
| `pollinations-auth-handler.tsx` | 3,003 | 2.9 KB | Handles Pollinations API key auth flow | `AIConfigContext` | Clean |
| `breadcrumb-navigation.tsx` | 4,396 | 4.3 KB | Breadcrumb trail for nested map navigation | Button, Lucide | Clean |
| `error-boundary.tsx` | 2,192 | 2.1 KB | React error boundary with friendly retry/home UI | Class component | Clean |
| `changelog-dialog.tsx` | 5,924 | 5.8 KB | Version history changelog viewer | Dialog, ScrollArea | Clean |
| `ghost-signup-banner.tsx` | 4,881 | 4.8 KB | Banner prompting anonymous Ghost users to save maps | `ghost-storage.ts` | Clean |
| `login-dialog.tsx` | 931 | 0.9 KB | Login modal container (Radix Dialog) | `AuthForm` | Clean |
| `example-dialog.tsx` | 5,293 | 5.2 KB | Real-world example display for concepts | Dialog, Copy | Clean |
| `ai-content-dialog.tsx` | 16,250 | 15.9 KB | All AI-generated content in one dialog | Dialog, ScrollArea | Clean |
| `summary-dialog.tsx` | 25,116 | 24.5 KB | AI-generated text summary + audio TTS | Dialog, TTS hook | Moderate |
| `practice-questions-dialog.tsx` | 10,009 | 9.8 KB | Related practice questions dialog | Framer Motion, Dialog | Clean |
| `nested-maps-dialog.tsx` | 36,759 | 35.9 KB | Sub-map tree browser with hierarchy | Dialog, Lucide | Moderate |
| `image-gallery-dialog.tsx` | 16,157 | 15.8 KB | Generated image gallery view | Dialog, Image | Clean |
| `icons.tsx` | 1,767 | 1.7 KB | Custom icon components (logo, shields) | LucideProps, Image | Clean |
| `faq-section.tsx` | 6,017 | 5.9 KB | Reusable FAQ accordion component | Accordion, Search | Clean |

---

## 🖼️ Canvas-Specific Components (`src/components/canvas/`)
*Components used within the canvas/workspace page.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `BlobPdfViewer.tsx` | 2,336 | 2.3 KB | Inline PDF viewer for uploaded documents | `<object>` tag | Clean |
| `CanvasReviewDrawer.tsx` | 25,700 | 25.1 KB | Spaced-retrieval review queue drawer | `useReviewQueue`, Dialog | Moderate |
| `SearchReferencesPanel.tsx` | 9,235 | 9.0 KB | Search source references panel display | `next/image`, Lucide | Clean |
| `SourceFileModal.tsx` | 9,402 | 9.2 KB | Source file preview/upload modal | Dialog, `next/image` | Clean |
| `SourceParser.ts` | 908 | 0.9 KB | Source content parsing helper | — | Clean |
| `index.ts` | 224 | 0.2 KB | Canvas barrel exports | — | Clean |

---

## 🔬 Debug & Monitoring (`src/components/debug/`)
*Development tools for performance profiling (removed from production `RootLayout`).*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `performance-monitor.tsx` | 1,273 | 1.2 KB | Dev-only render timing keyboard shortcut listener | `use-render-timing` | Clean |
| `profiler.tsx` | 4,047 | 4.0 KB | React Profiler wrapper for measuring renders | React Profiler | Clean |

---

## 💬 Feedback (`src/components/feedback/`)
*User feedback form and display components.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `FeedbackBadge.tsx` | 2,955 | 2.9 KB | Feedback status & type badge | Badge | Clean |
| `FeedbackForm.tsx` | 36,682 | 35.8 KB | Feedback submission form with type/category selection | Dialog, Form | Clean |
| `FeedbackCards.tsx` | 32,698 | 31.9 KB | Public feedback display with status tracking | Card, `next/image` | Moderate |

---

## 🌐 Community (`src/components/community/`)
*Community dashboard card components.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `community-card.tsx` | 18,097 | 17.7 KB | Public mind map card with author, views, actions | `next/image`, Auth | Clean |

---

## 🧠 Loading & AI (`src/components/loading/`)
*Animated loading states and neural network visuals.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `neural-loader.tsx` | 9,805 | 9.6 KB | Animated neural network pulse loader | Framer Motion | Clean |

---

## 🔎 SEO (`src/components/seo/`)
*Structured data and meta components for search engines.*

| Component | Size (bytes) | Size (KB) | Purpose | Key Dependencies | Status |
|---|---|---|---|---|---|
| `structured-data.tsx` | 1,835 | 1.8 KB | JSON-LD structured data injection for SEO | Script tag | Clean |

---

## 🚨 Critical Hygiene Summary

### God Components (≥30 KB, ranked by size)
Priority refactoring targets due to size and coupling:

| Rank | Component | Size (KB) | Issues |
|---|---|---|---|
| 🥇 | `chat-panel.tsx` | **124.7 KB** | Bundles chat, quiz, PDF viewer, speech input, history, and export (composer/views partially extracted) |
| 🥈 | `compare-view.tsx` | **106.2 KB** | Layout calculations + event handlers + multi-party/timeline/what-if sections |
| 🥉 | `mind-map.tsx` | **78.3 KB** | Canvas orchestration, sub-map handlers, export, sharing, context wiring |
| 4 | `explanation-dialog.tsx` | **61.1 KB** | Three sub-panels: explanations, micro-quizzes, Visual Insight Lab |
| 5 | `DashboardTab.tsx` | **49.3 KB** | Global stats, heatmaps, breakdowns |
| 6 | `mind-map-tree-view.tsx` | **41.6 KB** | Custom pan/zoom + manual SVG rendering |
| 7 | `mind-map-accordion.tsx` | **35.9 KB** | Collapsible hierarchy tree renderer |
| 8 | `nested-maps-dialog.tsx` | **35.9 KB** | Sub-map tree browser |

### Removed Components (Dead-Code Pass)

| Component | Status | Reason |
|---|---|---|
| `chat-message.tsx` | ❌ Removed | Decomposed into `markdown-renderer.tsx`, `entity-action-menu.tsx`, and other chat sub-components |
| `AITelemetryTab.tsx` | ❌ Removed | Removed during admin refactor |
| `ModerationCards.tsx` | ❌ Removed | Unused moderation cards (`0` imports) |
| `PinnedMessagesBar.tsx` | ❌ Removed | Unused pinned bar (`0` imports) |
| `PinnedMessagesDialog.tsx` | ❌ Removed | Only referenced by removed `GlobalPinnedMessagesDialog.tsx` |
| `GlobalPinnedMessagesDialog.tsx` | ❌ Removed | Unused global pinned dialog (`0` imports) |
| `community-showcase.tsx` | ❌ Removed | Unused home showcase (`0` imports) |
| `feature-block.tsx` | ❌ Removed | Unused home feature block (`0` imports) |
| `ui/switch.tsx` | ❌ Removed | Unused Radix switch primitive (`0` imports) |
