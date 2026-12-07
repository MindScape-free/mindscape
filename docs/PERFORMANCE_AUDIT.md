# ⚡ MindScape — Performance Audit Report

This report evaluates the runtime and bundle performance of the MindScape platform, identifies primary bottleneck elements, reviews server-side caching strategies, and suggests optimization paths.

---

## 📦 Bundle Size & Code Splitting

### Current Status
The production build produces several oversized chunks that delay Time to Interactive (TTI), particularly on the core workspace page (`/canvas`).

```
Route (app)                               Size             First Load JS
┌ src/app/canvas/page.tsx                 182 kB           310 kB
└ src/app/admin/page.tsx                  94 kB            212 kB
```

### Critical Bottleneck Components
1. **`chat-panel.tsx` (124.7 KB)**
   - **Issue**: Bundles markdown parsing, math rendering (`katex`), and code highlighting (`react-syntax-highlighter`).
   - **Mitigation**: Dynamically imported with `ssr: false` in `CanvasClient.tsx` and `HomeClient.tsx`; `markdown-renderer.tsx` also dynamically loads `mermaid` and `react-syntax-highlighter` on demand, and `QuickExplainDrawer` + `CreateMindmapDialog` are dynamically imported inside `chat-panel.tsx`.
2. **`compare-view.tsx` (106.2 KB) & `mind-map.tsx` (78.3 KB)**
   - **Issue**: Large client orchestrators with Framer Motion and comparison/tree sub-panels.
   - **Mitigation**: 8 modal dialogs inside `mind-map.tsx` are dynamically imported (`ssr: false`); further splitting of `compare-view.tsx` and `mind-map.tsx` rendering logic is advised.

---

## 💾 Caching Strategy & Memory Management

MindScape implements a three-tier server caching structure to minimize database reads and external network requests:

```
                  ┌──────────────────────────────┐
                  │          AI Request          │
                  └──────────────┬───────────────┘
                                 │
                   Check server-side memory caches
                                 │
         ┌───────────────────────┼────────────────────────┐
         ▼                       ▼                        ▼
    [apiCache]             [apiKeyCache]           [balanceCache]
 Explanations/Examples    User Keys (5m TTL)     Pollen Balances (15s)
```

- **Sweeper Daemon**: A background timer runs a sweep operation periodically to delete expired cache records, ensuring memory doesn't grow unbounded.
- **Session Storage**: The client caches large input payloads (OCR text, scraped sites) in `sessionStorage` (with a 5MB limit). This enables smooth navigation back and forth between `/` and `/canvas` without repeating scrapers/actions.

---

## 🔄 Rendering Bottlenecks

### 1. Canvas SVG Rendering vs Accordion
- The **Accordion View** (`mind-map-accordion.tsx`) uses native DOM elements and transitions, which renders instantly for hundreds of nodes.
- The **Radial Map View** (`mind-map-tree-view.tsx`) uses a custom SVG graph with pan-and-zoom controls. Re-rendering the SVG on every state update (e.g., node expansion) causes CPU spikes when the node count is high (>100).
- **Optimization**: Debounce layout recalculations on pan/zoom events, or utilize CSS transforms instead of SVG coordinate recomputations.

---

## 🛠️ Optimization Checklist

- [x] **Dependency Splitting**: Moved `katex` and `prismjs` CSS out of root `src/app/layout.tsx` into canvas/chat usage (`CanvasClient.tsx` and `markdown-renderer.tsx`), and dynamically imported `mermaid`, `react-syntax-highlighter`, `LoginDialog`, and mind-map modal dialogs.
- [x] **React Server Components**: Converted static/content pages (`/faq`, `/changelog`, `/changelog/[slug]`) to Server Components with `next/image`.
- [x] **Image Optimization**: Adopted `next/image` across `LibraryClient`, `ChangelogClient`, `markdown-renderer`, `chat-panel`, `ChatComposer`, `SearchReferencesPanel`, `SourceFileModal`, `community-card`, and `FeedbackCards`.
- [ ] **Canvas Rendering**: Migrate from pure SVG rendering to HTML5 Canvas in `mind-map-tree-view.tsx` if node capacity exceeds 200 items.
