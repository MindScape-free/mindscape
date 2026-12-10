# Compare Topics: research and product decisions

> Historical product research. Creating new comparisons is retired. Saved maps still open from Library, and the former `/demo/compare` URL now redirects to Home. See the [saved comparison guide](../COMPARE_MODE.md).

## What people compare for

1. **Distinguish two ideas that are easy to confuse.** A learner who can define both terms can still miss what separates them in a real example. In a randomized study of 70 seventh graders, comparing alternative algebra methods improved procedural knowledge and flexibility relative to studying the same methods one at a time; conceptual gains were comparable. This is one study in one setting, not evidence that every comparison UI improves learning. [Rittle-Johnson and Star (2007)](https://doi.org/10.1037/0022-0663.99.3.561)
2. **Choose between approaches.** The user needs the same question answered for each option (requirements, effort, or constraints, for example), followed by where the difference affects the decision. For conceptual comparisons there often is no winner.
3. **Reconcile sources.** The user needs to distinguish a real disagreement from different definitions, units, dates, or incomplete evidence. Blank or unreadable data should stay explicitly unknown.

## Benchmark

| Product | What it provides | What MindScape can learn |
| --- | --- | --- |
| [Google NotebookLM / Gemini Notebook](https://workspace.google.com/products/gemini-notebook/) and [Data Tables](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-data-tables/) | Source-grounded chat with citations, mind maps, structured source tables and Sheets export. | Make evidence inspectable. A source link is not proof that every interpretation is correct. |
| [Miro comparison charts](https://miro.com/templates/comparison-chart/) | Side-by-side visual templates for comparisons and decision matrices. | Align criteria and keep both topics visible; avoid a blank-board setup step for learners. |
| [Quizlet Learn](https://help.quizlet.com/hc/en-us/articles/360030986971-Studying-with-Learn) | Flashcard-driven study with multiple question types. | Give learners a quick way to test the distinction they just read. |

None of these referenced product surfaces presents the exact workflow "compare two topics, see the practical implication per row, and hide then reveal that row to check recall." That is a positioning hypothesis, not a claim that competitors cannot reproduce it elsewhere.

## User signals and limits

- A [medical learner describing their Anki approach](https://www.reddit.com/r/medicalschoolanki/comments/drksxs/) singles out differentiating between similar pathologies as an exam task, not just remembering definitions.
- A [NotebookLM learner discussing flashcards](https://www.reddit.com/r/notebooklm/comments/1wgvpmw/flashcards_generated_from_a_whole_course_pack_are/) describes generic decks testing trivia and prefers practice scoped to a topic with corroborating sources.
- A [NotebookLM user discussing citations](https://www.reddit.com/r/notebooklm/comments/1veqt1q/citations_are_not_verification_what_is_your/) highlights the difference between a linked source and a claim that has actually been checked.

These are public, self-selected observations. They are not MindScape usage analytics, interviews, or a representative survey.

## Original version-one proposal

- Keep the same Home composer, Canvas width, buttons, dark surfaces, violet accent and shared Canvas action icons as Create Map. The mode earns its own layout through paired comparisons, not a second visual language.
- Give the takeaway once, then show matched criterion cards with modest topic accents, consequences, and direct access to row evidence where present. Show real similarities in a separate section and put optional tools behind a disclosure.
- Let learners hide and reveal one row without a generation request. Keep the existing Quiz, Explain and sub-map actions for deeper work. Do not show ungrounded model scores or probability percentages as measurements.
- Default to the existing optional web choice. Explain when to use it, keep attachments as inputs, and permit generated links only from supplied search results. This is link provenance, not claim-level verification.
- Preview a curated example at `/demo/compare` without an account. No change to stored comparison shape, provider selection, auth or quota policy.

## Proposed learner study

Run five to eight learner walkthroughs before making claims about demand. Ask them to distinguish a concept pair in their own words, choose an approach for a specified scenario, and identify what cannot be verified in a two-source comparison. Compare time to first correct distinction, successful evidence checks, and mobile task completion against the old UI. Evaluate results separately for beginners and experienced learners. Do not add persistent tracking or collect raw comparison inputs for this study without consent.
