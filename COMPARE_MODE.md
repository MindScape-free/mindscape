# Compare Mode

On Home, choose **Compare Topics** and add a topic or file to each side. Both sides are required. A title is optional for an attachment. You can compare two topics, two attachments, or a mixture.

## Reading a comparison

- Canvas starts with the bottom line and matched differences. On narrow screens the two sides stack within each criterion.
- **Swap Topics** changes their order without changing which claims belong to each topic.
- Similarities, outlook, and sources follow the differences. Older comparisons can show scores, timelines, and scenarios in a collapsed section.
- Per-topic study and image actions use that side's insight. **Save to history** stores a browser-local snapshot; reopening it does not generate or overwrite a Library map. For a fresh comparison, start from Home.

## Generation and evidence

- PDF and text attachments are labeled by side. Image order matches the side labels, even when there is only one image. If the extracted text exceeds the limit, select smaller sections.
- Compare uses the chosen depth, output language, and persona. For two text topics, **Use web sources** is opt-in and requires evidence for both sides. AI-generated links are kept only if their URLs were supplied in web search results.
- Shared cache entries are scoped to matching text-only settings. Attachments and search-grounded comparisons don't enter that cache.

## Implementation

- [Home composer](src/app/HomeClient.tsx), [Canvas](src/app/canvas/CanvasClient.tsx), and [generation action](src/app/actions/generation.ts).
- [Comparison prompt](src/ai/compare/prompt.ts), [schema](src/ai/compare/schema.ts), and [renderer](src/components/mind-map/compare-view.tsx).
- Regression checks: [attachment mapping](src/__tests__/unit/compare-input.test.ts), [Home composer](src/__tests__/unit/home-client-hero.test.tsx), and [result renderer](src/__tests__/unit/compare-view.test.tsx).
