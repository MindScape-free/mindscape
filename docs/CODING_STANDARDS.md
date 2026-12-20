# Coding standards

- Keep route composition in [src/app](../src/app), shared UI in [src/components](../src/components), client workflow in [src/hooks](../src/hooks), and business or database helpers in [src/lib](../src/lib).
- Keep provider-specific logic in [adapters](../src/ai/providers). Validate external input and structured AI output at their respective boundaries. Preserve intentional error shapes.
- Treat browser claims of identity or ownership as input, not authorization. Verify the session, enforce ownership and RLS, and keep elevated credentials on the server.
- Prefer the existing typed interfaces and reusable UI primitives. Keep keyboard operation, accessible names, loading and retry behavior, and reduced motion in view.
- Keep new edits focused. Test the user-visible entry point and regressions involving asynchronous ordering, not just the happy path.

Run the [quality guide](QUALITY_CHECKS.md) checks. Consult the repository's [Next.js guidance](../AGENTS.md) before changing the app framework. Documentation should distinguish running code from schema types, proposed designs, and deployment settings.
