# UI-DS-06 — RTL/LTR and accessibility baseline

**Status:** implementation in progress  
**Branch:** `feat/ui-ds-06-rtl-accessibility`  
**Dependency:** UI-DS-05 mobile containment and touch-target baseline  
**Scope:** React frontend accessibility and directionality only.

## Audit findings

- The application shell already sets the document `lang` and `dir` from the selected locale; preserve that single source of truth.
- Navigation already exposes keyboard-operable group controls, `aria-expanded`, `aria-controls` and `aria-current`; preserve its permission filtering and route behavior.
- The shared `Modal` already moves focus into the dialog, closes on Escape and restores prior focus, but did not contain Tab navigation and labelled the dialog with `aria-label` instead of its visible heading.
- Global focus styling omitted textareas, and forced-colors behavior was not explicitly covered by the shared stylesheet.
- UI-DS-01 through UI-DS-05 remain the visual and responsive foundation; this phase must not introduce a new theme or restyle screens wholesale.

## Implementation slice

1. Complete the shared modal keyboard contract: visible-heading labelling, Tab/Shift+Tab focus containment, Escape close and focus restoration.
2. Extend the global focus-visible baseline to textareas and preserve system focus indicators in forced-colors mode.
3. Add focused regression tests for modal semantics and keyboard focus behavior.
4. Preserve the existing locale-driven root direction, navigation, permissions, API contracts, data, and business workflows.

## Acceptance

- [ ] Arabic remains the default RTL locale; English remains LTR through the existing locale selector.
- [ ] No directionality or navigation regressions at mobile, tablet or desktop sizes.
- [ ] Shared modal exposes a visible accessible name, contains Tab and Shift+Tab, closes on Escape and restores focus.
- [ ] Keyboard focus remains clearly visible, including textareas and Windows forced-colors mode.
- [ ] Reduced-motion preferences remain respected.
- [ ] Frontend typecheck, focused and full unit tests, production build, Playwright browser regressions and full CI pass.
- [ ] No API, RBAC, branch-scope, database, financial, authentication or dependency changes.
- [ ] No production deployment as part of this PR.
