# Changelog content audit

This compares the existing release archive with the current MindScape checkout. Archive entries describe what the project previously recorded; they are not a list of current features.

## What the older cards covered

| Version | Main topics already recorded |
| --- | --- |
| 1.7.0 | Admin tools, FAQ and Community, leaf-node tools, and Quick Start categories |
| 1.6.7 | Explanation dialog, learning path, typography, and Canvas chat message design |
| 1.6.6 | Feedback, the Profile dashboard, and Pollinations synchronization |
| 1.6.5 | Library and Profile styling, JSON repair, analytics, and suggested-topic generation |
| 1.6.0 | Multi-source input, automatic depth, source management, and image model choices |
| 1.5.5 | Library badge labels and layout, and YouTube depth detection |
| 1.5.0 | PDF extraction, the Image Lab, and contextual Canvas chat |
| 1.4.0 | Model selection, template-output protection, and nested-map thumbnail updates |
| 1.3.0 | Opening Canvas during generation and showing loading skeletons |
| 1.2.5 | Nested-map navigation and nested-map thumbnails |
| 1.2.0 | Canvas toolbar styling and map persistence fixes |

The archive is ordered by version, not by date. The existing 1.6.7 date conflicts with the neighboring version chronology; the UI labels it unconfirmed rather than guessing a replacement. The latest entry is v1.8.0, dated December 10, 2026, in the package manifest and changelog. Returning signed-in users who have seen an older version can receive the release notice; first-time and signed-out visitors can read the changelog without a popup.

## Verified additions in v1.8.0

| What was missing | Checked against |
| --- | --- |
| Sign-in-free Canvas tour about MindScape, using the shared toolbar and safe samples | `src/app/canvas/page.tsx`, `src/components/home/mindscape-canvas-tour.tsx`, and `src/components/mind-map/mind-map-toolbar.tsx` |
| One or several inputs in Combine Sources; comparison creation retired while saved comparison maps stay readable | `src/app/HomeClient.tsx`, `src/hooks/use-multi-source.ts`, `src/app/canvas/CanvasClient.tsx`, and `src/components/mind-map/compare-view.tsx` |
| Nonblocking cover and gallery generation, visible progress and retry, and Cloudflare image routing | `src/app/library/LibraryClient.tsx`, `src/components/image-gallery-dialog.tsx`, `src/lib/image-studio-jobs.ts`, and `src/app/api/generate-image/route.ts` |
| Same-browser import of unexpired guest maps; failed saves retain the draft until expiration | `src/lib/guest-map-import.ts`, `src/lib/ghost-storage.ts`, and `src/lib/auth-context.tsx` |
| Rotating Home prompts, the 1.5-second stats animation cap, updated FAQ and About copy | `src/components/mind-map/animated-composer-input.tsx`, `src/components/home/stats-counter.tsx`, `src/data/faq.ts`; standalone About page later retired |

The sign-in layout update is also recorded in the new note; its UI lives in `src/app/login/page.tsx`.

Do not copy old provider prices or guarantees into new notes. The image flow requires a configured service and keeps jobs in the current tab. A shorter stats animation does not guarantee a faster stats request. Confirm the changelog entry and package version match before publishing future release notes.
