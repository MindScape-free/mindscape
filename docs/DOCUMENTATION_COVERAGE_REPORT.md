# Documentation index and coverage

This index separates guides checked against the current local source from historical decision records and unshipped designs. It is not an operational audit of hosted services.

## Product and implementation

| Topic | Guide |
| --- | --- |
| Start locally | [README](../README.md), [developer onboarding](DEVELOPER_ONBOARDING.md) |
| User journeys | [Page walkthrough](PAGE_WISE_WALKTHROUGH.md), [onboarding flow](ONBOARDING_FLOW.md), [Saved comparisons](../COMPARE_MODE.md) |
| Product overview | [Website blueprint](blueprint.md), [product brief](PITCH_DECK.md), [Canvas tour](MINDSCAPE_CANVAS_TOUR.md), [release note audit](CHANGELOG_CONTENT_AUDIT.md) |
| Architecture | [System architecture](ARCHITECTURE.md), [API and actions](API_REFERENCE.md), [component inventory](COMPONENT_INVENTORY.md) |
| Storage and operations | [Database dictionary](DATABASE_DICTIONARY.md), [admin data flow](ADMIN_DATA_FLOW.md), [deployment handbook](DEPLOYMENT_HANDBOOK.md) |
| Contribution and validation | [Coding standards](CODING_STANDARDS.md), [design system](DESIGN_SYSTEM.md), [quality checks](QUALITY_CHECKS.md) |
| Open work | [Master plan](../MASTER_PLAN.md), [improvement roadmap](IMPROVEMENT_ROADMAP.md), [technical debt](TECHNICAL_DEBT.md) |
| Source-level reviews | [Security](SECURITY_AUDIT.md) and [performance](PERFORMANCE_AUDIT.md) |

## Decision records

- [ADR 001: AI providers](adr/ADR-001-AI-Provider.md)
- [ADR 002: State management](adr/ADR-002-State-Management.md)
- [ADR 003: Caching](adr/ADR-003-Caching-Strategy.md)
- [ADR 004: Document structure extraction](adr/ADR-004-SKEE-Engine.md)
- [ADR 005: Supabase authentication](adr/ADR-005-Supabase-Auth.md)

These ADRs open with a current-source status note. Their original rationale and historical claims remain archival. [Phase 20 external verification](PHASE20_EXTERNAL_VERIFICATION_ARCHITECTURE.md) is a design specification; it is not a current feature guide. [Removed and archived artifacts](../REMOVED.md) is a historical ledger.

To recover historical material condensed in the current guides, inspect the local Git history. For example, `git show c52129c:docs/ARCHITECTURE.md` shows the prior architecture document; use it as background, not the current source of truth.

## Verification boundaries

- The working tree, test sources, generated types, and SQL establish what the repository defines. They do not establish which Vercel deployment or Supabase migration set is live.
- There are no current production bundle-size, usage, quota, credit, or uptime figures in these guides. Capture and date actual measurements before publishing them.
- [AGENTS.md](../AGENTS.md) and [CLAUDE.md](../CLAUDE.md) are contributor tooling guidance, not product specifications. Bundled upstream skill Markdown in `.agents/skills` and generated or dependency Markdown are outside the product-doc scope.

When code changes, update the matching guide and run `npm run check:docs`. Review local links separately; the consistency script checks a defined set of stale names, not all factual claims.
