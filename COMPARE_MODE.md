# Compare Mode

Compare Mode is MindScape's structured comparative analysis feature. It generates a rich, multi-dimensional comparison between two or more topics, producing a "Dimensional Architect" dashboard with shared principles, contrasting dimensions, radar scores, argument maps, timelines, and more.

---

## Features Overview

| Feature | Description |
|---|---|
| Two-Topic Comparison | Classic head-to-head analysis of any two topics |
| Multi-Party Comparison | Compare 3+ topics simultaneously |
| Dimension Scoring | AI-generated ratings (1-10) across comparison axes |
| Radar Scores Table | Tabular head-to-head scoring with color-coded badges |
| Audience-Aware Reformatting | Tone adjustment for general, executive, or technical audiences |
| Argument Map | Pro/con/counter-argument cards with strength ratings |
| Custom Dimensions | User-defined comparison axes with edit/delete support |
| Confidence Badges | Source-backed confidence indicators (high/medium/low) |
| Swap Topics | Flip the left/right display of topics |
| Fusion Forecast | Near-term, mid-term, and long-term outlooks with convergence probability |
| Historical Timeline | Side-by-side milestones for both topics |
| What-If Scenarios | Alternative futures with probability and impact |
| Comparison History | Save, load, and delete past comparisons |
| Export/Share | PDF export, shareable links, copy summary |

---

## How to Use

### Basic Two-Topic Comparison

1. Open MindScape and select "Compare" mode.
2. Enter two topics (e.g., "React" vs "Vue").
3. Optionally set depth: `low`, `medium`, or `deep`.
4. Optionally select an audience: `general`, `executive`, or `technical`.
5. Generate. The dashboard will display all dimensions, scores, and analyses.

### Multi-Party Comparison (3+ Topics)

- Provide 3 or more topics. The system automatically switches to multi-party mode.
- Each dimension includes a separate `topicInsights` array with an entry per topic.
- Radar scores include a `topicScores` array rating every topic on each dimension.

### Audience Toggle

The command deck includes an audience toggle with three modes:

- **General** — Accessible language, real-world analogies, balanced tone.
- **Executive** — Strategic focus, ROI emphasis, concise bullet points.
- **Technical** — Deep implementation details, benchmarks, precise terminology.

Toggle the audience after generation to re-render insights in the selected tone.

### Swap Topics

Click "Swap Topics" in the command deck to flip which topic appears on the left vs right. This is a display-only toggle — it does not regenerate data.

### Custom Dimensions

Click "Add Dimension" to define your own comparison axes:
- Enter a dimension name (e.g., "Cost Efficiency").
- Optionally add a description.
- Custom dimensions appear alongside AI-generated ones and can be edited or deleted.

---

## Architecture Overview

### Key Files

| File | Purpose |
|---|---|
| `src/types/mind-map.ts` | TypeScript types for `CompareData`, `ComparisonDimension`, `RadarScore`, `ArgumentCard`, `CompareAudience`, `SavedComparison`, etc. |
| `src/ai/compare/schema.ts` | Zod schemas for AI output validation (`CompareMindMapSchema`, `ComparisonDimensionSchema`, `DimensionArgumentsSchema`, `ArgumentCardSchema`) and input schema (`GenerateComparisonMapInputSchema`). |
| `src/ai/compare/prompt.ts` | System and user prompt templates. Contains `AUDIENCE_DIRECTIVES` for tone control and `userPromptTemplate()` which builds the full prompt including multi-party, search context, and depth instructions. |
| `src/ai/compare/flow.ts` | Server action `generateComparisonMapV2()` — orchestrates AI generation with retry logic (3 attempts, exponential backoff). Accepts topics, depth, audience, search contexts, images, and provider config. |
| `src/components/mind-map/compare-view.tsx` | Main React component rendering the full compare dashboard: topic header, command deck, similarities, radar scores, dimension cards, synthesis horizon, fusion forecast, timeline, what-if scenarios, and relevant links. |
| `src/components/mind-map/compare-calculator.tsx` | Calculator sub-component for weighted dimension scoring. |
| `src/lib/comparison-history.ts` | Persistence layer for save/load/delete of past comparisons. |

### Data Flow

```
User Input (topics, depth, audience)
    ↓
generateComparisonMapV2() [flow.ts]
    ↓
userPromptTemplate() builds prompt [prompt.ts]
    ↓
AI generates JSON → validated against CompareMindMapSchema [schema.ts]
    ↓
CompareMindMapData returned to CompareView [compare-view.tsx]
    ↓
Rendered as dashboard with all sections
```

### Key Types

- `CompareData` — Root object containing all comparison data: `unityNexus`, `dimensions`, `radarScores`, `synthesisHorizon`, `timeline`, `whatIfScenarios`, `relevantLinks`.
- `ComparisonDimension` — Single comparison axis with `topicAInsight`, `topicBInsight`, `topicInsights[]` (multi-party), `neutralSynthesis`, `sources[]`, `arguments`.
- `RadarScore` — Dimension rating with `topicAScore`/`topicBScore` (1-10) or `topicScores[]` (multi-party) plus rationale.
- `DimensionArguments` — Pro/con/counter argument cards for debate-style analysis.
- `ArgumentCard` — Individual argument with `side`, `claim`, optional `rebuttal`, and `strength` rating.
- `CompareAudience` — Union type: `'general' | 'executive' | 'technical'`.
- `SavedComparison` — History entry with `id`, `topicA`, `topicB`, `depth`, `audience`, `savedAt`, and full `data`.

---

## AI Schema (Zod)

The AI output is validated against `CompareMindMapSchema` which enforces:

- `mode: "compare"` (literal)
- `compareData.root` — title, description, topicA/B, topics[], audience
- `unityNexus[]` — min 4 shared principle nodes
- `dimensions[]` — min 5 comparison dimensions (each with insights, sources, arguments)
- `synthesisHorizon` — expert verdict, future evolution, convergence probability, trigger event
- `relevantLinks[]` — min 3 authoritative resources
- `radarScores[]` — optional, one per dimension
- `timeline[]` — optional, historical milestones
- `whatIfScenarios[]` — optional, alternative futures

All optional fields (radarScores, timeline, whatIfScenarios, sources, arguments, topicInsights, topicScores) are included only when they add value.

---

## Error Handling

- `generateComparisonMapV2()` retries up to 3 times on failure with exponential backoff (1s, 2s, 4s).
- If all 3 attempts fail, the error propagates to the UI.
- The `CompareView` component includes a fallback state for legacy/incomplete data — it prompts the user to regenerate.
- Source-backed claims display confidence badges: `high` (emerald), `medium` (amber), `low` (red).

---

## Persistence

Comparisons are saved via `src/lib/comparison-history.ts`:
- `saveComparison()` — stores to localStorage
- `loadComparisonHistory()` — retrieves saved entries
- `deleteComparison(id)` — removes by ID

Saved entries include topic names, depth, audience, timestamp, and full `CompareMindMapData`.
