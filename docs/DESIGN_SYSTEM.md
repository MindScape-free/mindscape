# Design system

## Tokens and primitives

[Global CSS](../src/app/globals.css) defines the dark surface palette, semantic foreground/background, border, ring, status and chart tokens, base focus styling, and custom clay/glass classes. [Tailwind configuration](../tailwind.config.ts) maps utilities to the app theme. Typography is configured in [the app layout](../src/app/layout.tsx) and applied through global CSS.

Use [shared UI primitives](../src/components/ui), including the [button](../src/components/ui/button.tsx), [dialog](../src/components/ui/dialog.tsx), [dropdown menu](../src/components/ui/dropdown-menu.tsx), and [tabs](../src/components/ui/tabs.tsx). [Composer style constants](../src/components/mind-map/composer-styles.ts) keep Home creation controls visually related.

## Interaction guidelines

- Lead with the task: choose a mode, add sources, generate, then explore or save.
- Use accessible names for icon-only controls. Design pressed, pending, disabled, failed, and retry states explicitly. Do not rely on color alone.
- Check navigation and dialogs with keyboard and on a narrow touch layout. Use visible focus and keep critical actions reachable without hover.
- Honor reduced-motion preferences. The global CSS has base support; inspect component animation separately.
- Keep generated content visually distinct from application guidance. Canvas FAQ separates study questions from Canvas help.

Run the [contrast script](../scripts/contrast-check.mjs) for sampled token pairs, and separately verify text, controls, states, and focus in rendered screens. This document does not claim app-wide accessibility conformance.
