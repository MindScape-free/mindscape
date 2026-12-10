# Saved comparison maps

New comparison maps are no longer available. Existing comparison maps still open from Library. Previously saved comparison-history entries can be reopened within the saved comparison viewer in the browser that stored them. The old `/demo/compare` link returns to Home.

- Read the bottom line and matched differences first. On narrower screens, the two sides stack within each criterion.
- Use **Swap Topics** to reorder the display without changing which details belong to each topic.
- Similarities, outlook, and sources follow the differences when present. Older maps can show scores, timelines, or scenarios in a collapsed section; those items are not independently verified measurements.
- **Save comparison to history** makes a browser-local snapshot. Reopening a snapshot does not generate a new map or replace the Library original.

To generate a new map with several materials, use **Combine Sources** from Home while signed in. It creates a single map rather than a comparison.

See the [saved comparison renderer](src/components/mind-map/compare-view.tsx), [Canvas route](src/app/canvas/CanvasClient.tsx), and [renderer tests](src/__tests__/unit/compare-view.test.tsx) and [retired-creation regression](src/__tests__/unit/compare-web-search.test.ts). The [original research](docs/COMPARE_TOPICS_RESEARCH.md) explains the old feature, not a current creation flow.
