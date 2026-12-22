# UI-DS-04 — Loading, empty and asynchronous states

**Status:** implementation slice  
**Dependencies:** UI-DS-01 semantic tokens, UI-DS-02 shared primitives, UI-DS-03 form feedback  
**Scope:** frontend shared loading and empty-state presentation

## Purpose

Give loading placeholders and empty results one predictable, accessible visual contract while preserving the existing live-sync/offline experience.

## Existing components — extend, do not duplicate

- `SkeletonRows` remains the shared row-shaped placeholder and continues to read the live-sync offline snapshot.
- `PageSkeleton` remains the lazy-screen Suspense fallback and composes `SkeletonRows`.
- `LoadingState` remains the compatibility wrapper used by feature screens.
- `EmptyState` remains the single empty-result primitive. Existing `children` callers remain valid; new callers may provide a title, description, decorative icon and screen-owned action.
- `InlineAlert` remains the explicit error presentation. Empty, loading, offline and error states are not interchangeable.

## Contract

1. Loading uses semantic surface, border and status tokens; skeleton content is decorative and hidden from assistive technology.
2. The loading container exposes `role="status"`, `aria-live="polite"` and `aria-busy="true"`; the caller supplies the localized label.
3. Offline loading retains the existing Arabic/English wait message and does not imply an error or start a second retry loop.
4. Empty states support optional title, description, decorative icon and action. The action is supplied by the owning screen; the primitive does not navigate or perform data operations.
5. Existing `EmptyState` children usage and `LoadingState` props remain backward compatible.
6. Layout uses logical alignment and remains readable in RTL and LTR.
7. Skeleton shimmer/cascade respects the existing `prefers-reduced-motion` rules in live-sync CSS.
8. Errors remain the responsibility of `InlineAlert` or the feature's existing error component; never render an empty state as a substitute for a failed request.

## Non-goals

- No API, database, permission, branch-scope, authentication or business-rule changes.
- No offline persistence of member, payment or other personal data.
- No global retry mechanism, toast host, new dependency or broad migration of feature screens.
- No global CSS rewrite or replacement of the live-sync store.

## Acceptance checks

- Preserve the current offline message and automatic reconnect behaviour.
- Keep existing `EmptyState` and `LoadingState` consumers compiling unchanged.
- Test legacy children rendering, enhanced empty-state slots, status semantics and busy state.
- Run frontend typecheck, focused UI tests, full unit tests, production build and existing browser regression suite through CI.
