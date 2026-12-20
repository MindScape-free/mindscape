# Design system

## Tokens and primitives

[Global CSS](../src/app/globals.css) defines the dark surface palette, semantic foreground/background, border, ring, status and chart tokens, base focus styling, and custom clay/glass classes. [Tailwind configuration](../tailwind.config.ts) maps utilities to the app theme. Typography is configured in [the app layout](../src/app/layout.tsx) and applied through global CSS.

Use [shared UI primitives](../src/components/ui), including the [button](../src/components/ui/button.tsx), [dialog](../src/components/ui/dialog.tsx), [dropdown menu](../src/components/ui/dropdown-menu.tsx), and [tabs](../src/components/ui/tabs.tsx). [Composer style constants](../src/components/mind-map/composer-styles.ts) keep Home creation controls visually related.

## One palette for the whole app

Edit literal color values in `src/app/globals.css` once. Use role-based Tailwind classes in components rather than local hex values. In Figma, mirror the same role names and use variable aliases for shared values.

| Role | Shared classes | Rule |
| --- | --- | --- |
| Page | `bg-background` | App canvas, recessed areas, and sticky headers |
| Raised | `bg-card`, `bg-popover` | Same fill; menus and dialogs use shadow and layering to feel raised |
| Subtle control | `bg-secondary`, `bg-muted` | Same fill for controls and chips; selected state must remain distinct |
| Text | `text-foreground`, `text-card-foreground`, `text-muted-foreground` | One primary text color, plus muted supporting text; retain dedicated on-brand text |
| Edges | `border-border`, `border-input`, `ring-ring` | Quiet dividers, stronger input edges, and a separate focus role |
| Brand | `bg-primary`, `text-accent`, `text-primary-foreground` | Violet for primary actions; lighter accent for emphasis on dark surfaces |

Keep distinct colors for status, charts, and map content where they carry meaning. Library and Community share the same card and picker; both offer Gallery and Compact.

## Interaction guidelines

- Lead with the task: choose a mode, add sources, generate, then explore or save.
- Use accessible names for icon-only controls. Design pressed, pending, disabled, failed, and retry states explicitly. Do not rely on color alone.
- Check navigation and dialogs with keyboard and on a narrow touch layout. Use visible focus and keep critical actions reachable without hover.
- Honor reduced-motion preferences. The global CSS has base support; inspect component animation separately.
- Keep generated content visually distinct from application guidance. Canvas FAQ separates study questions from Canvas help.

Run the [contrast script](../scripts/contrast-check.mjs) for sampled token pairs, and separately verify text, controls, states, and focus in rendered screens. This document does not claim app-wide accessibility conformance.
