# MindScape execution plan

This plan distinguishes current code from proposed changes. Use [the roadmap](docs/IMPROVEMENT_ROADMAP.md) and [technical debt register](docs/TECHNICAL_DEBT.md) for the active backlog rather than inferring status from legacy phase dates.

## Current working tree

- Home exposes Create Map and Combine Sources. Combine Sources handles one input or several; Compare creation is retired and saved comparisons remain readable. Chat is a separate Canvas tool.
- Canvas is the map workspace, with save confirmation, study controls, and help. Signed-in maps can be reopened in Library or shared using separate link and Community flows.
- Actions are split across [src/app/actions](src/app/actions); there is no pending task to split a single actions file just because an older plan mentioned it.
- FAQ copy is centralized in [src/data/faq.ts](src/data/faq.ts).

## Sequence for new work

1. Verify the current behavior and agree on a narrow change.
2. Protect user work and data first; follow with UX and accessibility improvements.
3. Add the smallest regression checks that demonstrate the outcome.
4. Confirm the local revision, then separately verify any approved deployment or migration.

No backlog timing, deployment, or live service status is implied by this plan.
