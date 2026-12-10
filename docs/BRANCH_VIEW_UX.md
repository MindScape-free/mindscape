# Branch View: first-use review

## What a visitor needs to do

| Step | Issue found in the previous implementation | Branch View decision |
| --- | --- | --- |
| Choose a view | The live toolbar hid the map switch on phones, and the Canvas forced those screens back to Explore. On desktop the switch was icon-only. | Label Explore View and Branch View and make both available on phone widths. |
| Orient on entry | The initial fit reserved space for levels that weren't visible. A duplicate TREE VIEW badge explained nothing. | Open on the main topic and first-level branches. Use the real visible bounds, and bring the workspace into view from the tour toggle. |
| Follow a branch | Expand All and individual expansion could refit the whole graph, moving the reader away from their selection. | Preserve zoom; after individual expansion reveal a child only as needed. Keep Fit map available at any time; opening card details also triggers it once. |
| Read a card | Notes opened in a modal, hiding the map; actions required a second tab. | Open notes and supported actions in a dismissible right-side panel, with an active colored path, clickable ancestors, and an icon-only action strip with tooltips and accessible names. Opening it fits the visible branches into the remaining viewport. On narrow screens, notes share the same workspace below the fitted map rather than covering it. |
| Recover on a big map | The unlabeled reset icon and mini navigator were hard to interpret without knowing the view. | Offer labeled Fit map and Jump to a branch. Provide zoom buttons, drag or pinch, and keyboard controls. |

## Boundaries and verification

Explore View remains the reading outline; Branch View is the spatial view of the same content. Both use neutral cards, primary-violet topic icons and subdued child icons. The colored branch accents, inherited by descendants, trace each family without changing the card surfaces. Previously saved comparison maps retain their own layout; new comparison maps are no longer generated. The redesign does not change map data, permissions, or AI providers. Live Branch View locks page scrolling while the fixed workspace is open; the notes panel can still scroll independently. The signed-out Canvas tour uses the same Branch View component inline, so its page continues to scroll.

Check the tour, a guest or owned map, and a Community map where available. Try entering Branch View, selecting and expanding a branch, opening a concept, jumping to a different branch, fitting the map, returning to Explore, and repeating at a narrow viewport. Confirm the view remains readable with zero branches, long names, and many expanded branches. Confirm concept actions use the selected concept's data and never run merely from selecting a card.

## Branch downloads

The Branch View toolbar exports the visible tree (including currently expanded descendants), not the on-screen crop. Card descriptions, notes, details, toolbars, and hidden descendants are excluded. PNG and PDF fit the map bounds; PowerPoint uses editable cards, smooth Bézier connectors matching the branch view, and labels on a fitted slide. Large raster exports use a bounded image size; for a very large map, PowerPoint preserves editable labels.

## Local browser checks

- Signed-out Canvas tour at 1440 x 900 and 390 x 844: opening details fit the full expanded diagram exactly like clicking Fit map, beside the desktop panel and above the phone panel.

- Signed-out Canvas tour at 1440 × 880 and 390 × 844: card notes stayed beside the graph, jumping selected the expected branch, and Explore reopened without horizontal page overflow.
- The Figma Community map at 390 × 844 exposed a second mobile restriction that forced the old view back to Explore. After removing the restriction, Branch View opened below the toolbar, showed the main topic, and switched back to Explore cleanly.
- Signed-in personal maps were not exercised against a live account. The main-topic and concept image actions are tested with callbacks, not with live image generation.
