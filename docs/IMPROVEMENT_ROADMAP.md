# Improvement roadmap

Status is based on the current working tree. Items below are proposals, not delivery commitments.

| Horizon | Proposed work | Check for completion |
| --- | --- | --- |
| Protect core work | Scope private cache use; make source rendering safer; add stream framing checks and rate-limit fallback tests. | Regression tests cover mismatched input, failed states, and cancellation. |
| Improve creation and recovery | Test single and multiple Combine Sources inputs and recovery from failed sources. Improve Library search coverage and error states. | A keyboard/touch user can recover from missing input, failed sources, and unavailable data. |
| Make releases more predictable | Gate a focused offline suite in CI; run separate disposable database integration and production-build checks. | An intentional regression blocks the associated gate. |

**Present in this checkout:** Two creation modes, legacy comparison viewing, Canvas as the map workspace, separate chat, Library and Community flows, save confirmation guards, and updated FAQ copy.

See the [debt register](TECHNICAL_DEBT.md), [page walkthrough](PAGE_WISE_WALKTHROUGH.md), and [deployment requirements](DEPLOYMENT_HANDBOOK.md).
