# UI-DS-01 — ARIMAS semantic design tokens

**Status:** first implementation slice  
**Source:** `frontend/src/shared/ui/design-tokens.css`  
**Loaded by:** `frontend/src/styles.css`  
**Scope:** frontend styling foundation only

## Purpose

Provide one semantic vocabulary for new and incrementally migrated UI components. Feature code should consume semantic tokens instead of introducing new arbitrary colors, radii, shadows, typography values or motion timings.

This slice deliberately does not restyle existing screens. It does not change routes, API contracts, permissions, branch scope, business rules, data, authentication, CSP, or dependencies.

## Token groups

- **Brand:** the existing ARIMAS navy and white pairing.
- **Surfaces and text:** canvas, surface levels and readable text hierarchy.
- **Borders and interaction:** default/strong/subtle borders, focus ring, hover, pressed, disabled and selection.
- **Status:** success, warning, danger and information, each with a subtle surface and foreground pairing.
- **Charts:** six series colors plus grid, axis and tooltip tokens. Color must not be the only way to distinguish series.
- **Elevation and geometry:** card/popover/dialog shadows and control/card/dialog/pill radii.
- **Spacing:** a 4px-based scale from 4px through 48px.
- **Typography:** Arabic and Latin stacks, text sizes and line-height values.
- **Motion:** short, standard and slow durations with one standard easing curve.

## Consumption

CSS can use the source variables directly, for example:

```css
.panel {
  color: var(--ui-text-primary);
  background: var(--ui-surface);
  border: 1px solid var(--ui-border-default);
  border-radius: var(--ui-radius-card);
  box-shadow: var(--ui-shadow-card);
}
```

Tailwind v4 utilities are exposed through `@theme inline`, including:

- `bg-canvas`, `bg-surface`, `text-text-primary`
- `border-border-default`, `text-success`, `bg-danger-subtle`
- `rounded-ui-control`, `rounded-ui-card`, `shadow-ui-card`
- `font-ui-arabic`, `font-ui-latin`, `text-ui-sm`

## Rules

1. Keep Arabic RTL as the default and use logical CSS properties for direction-sensitive layout.
2. Status must remain understandable through visible labels or icons; never communicate status by color alone.
3. Use tabular numerals for money, quantities, counts and identifiers where appropriate.
4. Respect `prefers-reduced-motion`; motion must remain non-essential.
5. Do not add Framer Motion or weaken the existing strict Content Security Policy.
6. Do not introduce a dark theme or alternate brand palette until separately designed and accessibility-tested.
7. Existing feature styles are not bulk-rewritten in this phase. Migrate them only within reviewed, bounded UI work.

## Validation gate

- Frontend production build must compile the imported token stylesheet with Tailwind v4.
- Frontend typecheck and unit tests must remain green.
- Existing admin browser tests must remain green; inspect the exact PR-head CI run before considering the slice complete.
- No local test or browser run is claimed unless its output is recorded.
