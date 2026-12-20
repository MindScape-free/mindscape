# Quality checks

Run these before publishing:

- Type checking: `npm run typecheck`.
- Unused-code checking: `npm run typecheck:unused`.
- Lint and documentation consistency: `npm run lint`.
- Production compilation: `npm run build` with local or staging configuration.

The automated application and database suites are no longer part of this checkout.
For behavior changes, verify the affected flow with disposable data before deployment.
