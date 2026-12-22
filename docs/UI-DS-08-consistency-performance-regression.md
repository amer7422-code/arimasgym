# UI-DS-08 — Design-system consistency, performance and regression

## Status
Implementation slice: browser-level responsive and accessibility smoke coverage plus a repeatable performance baseline. This phase is intentionally test-only; it does not change application behavior, API contracts, permissions, database schema, finance rules, or runtime dependencies.

## Scope
- Exercise the unauthenticated application entry point at representative phone, tablet and desktop widths.
- Detect document-level horizontal overflow (while allowing intentionally scrollable inner tables/regions).
- Verify the document exposes a valid language and direction, and that keyboard focus can reach an interactive control.
- Capture navigation timing, transferred resource bytes, script count and DOM node count as CI diagnostics. These are observations, not pass/fail budgets; numeric budgets will be proposed only after collecting stable CI baselines.
- Respect reduced-motion emulation as a browser environment preference; this test does not assert animation internals owned by the separate UI-MOTION workstream.

## Explicit exclusions
- No screenshot snapshot dependency or brittle pixel comparisons in this first slice.
- No changes to existing Playwright config or shared admin-v2 tests while PRs #245 and #254 are open.
- No new packages, API/Prisma/RBAC changes, production data, secrets, or deployment changes.
- Notification UI is covered by the existing notification browser tests; it is not reimplemented here.

## Acceptance criteria
1. The same smoke test passes at 360×740, 768×900 and 1440×900.
2. The root document has no horizontal overflow beyond the viewport.
3. The document language is non-empty and direction is either `ltr` or `rtl`.
4. At least one visible, enabled interactive control can receive keyboard focus.
5. The test emits reproducible navigation/resource/DOM measurements for CI review without imposing unvalidated thresholds.
6. The test remains isolated in a new spec file and uses the existing Playwright installation and server configuration.

## Baseline interpretation
Record CI measurements across repeated runs before setting performance budgets. Compare like-for-like production builds and the same browser/runtime. Treat noisy network timing separately from deterministic transfer-size, script-count and DOM-size measures. Any proposed threshold change should include the observed sample range and be reviewed before enforcement.


## Regression coverage inventory

Existing browser suites already cover member and subscription workflows, attendance history and scanning, cash sessions, invoices, audit and reports, store catalog and stock visibility, POS sales/cancellation/held carts, staff navigation, branch-scoped administration, and the notification centre. UI-DS-08 extends those suites rather than duplicating their fixtures or rebuilding feature-specific mocks.

### Responsive POS extension

- Reuses the existing POS browser-test setup and mocked branch/product/sale data.
- Exercises the POS workspace at 360×740, 390×844, 768×900, 1024×900 and 1440×900.
- Checks page-level horizontal overflow in both Arabic RTL and English LTR.
- Confirms the workspace heading and product content remain visible at each viewport; verifies the cart in the Arabic baseline before switching language.
- Does not alter POS behavior, payment semantics, inventory deduction, or any API contract.

### Remaining review items

- Staff and role-management screens should receive focused interaction coverage only where the current suite does not already exercise the behavior.
- Keep each added test in a dedicated spec or the closest existing feature spec; avoid shared admin navigation tests while the motion and icon workstreams have open changes.
- Continue treating performance timings as diagnostics until repeated CI runs establish a stable baseline.
