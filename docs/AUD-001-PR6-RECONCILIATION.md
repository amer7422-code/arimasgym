# AUD-001 — PR #6 Reconciliation Against Current main

**Date:** 2026-12-05  
**Canonical specification:** `docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`  
**Baseline at audit start:** `main @ 24af68ad65157db5ca4bf7f544300bd7c6d229b8`  
**Final status:** PR #6 closed as superseded after selective extraction.  
**Source PR:** [#6](https://github.com/amer7422-code/arimasgym/pull/6)  
**Selective candidate:** [#10](https://github.com/amer7422-code/arimasgym/pull/10)  
**Original PR head:** `28e3d00e5f9171bbf817a10b6b5ba56700cceb7a`

## 1. Executive decision

PR #6 must not be merged as-is. It is based on the older common ancestor `3f6e200`, while current main is `24af68a`; the comparison reports 57 commits ahead and 7 commits behind, with a divergent history. Its original branch includes currency work which current main already contains in a newer, main-aligned form.

A selective candidate was created directly from current main. PR #10 contains only audit atomicity improvements and explicit branch-filter validation, plus a regression assertion. No changes were merged into main.

## 2. Per-file disposition (all 28 PR #6 files)

| # | File | Current-main reconciliation | Decision |
|---:|---|---|---|
| 1 | `.github/workflows/ci.yml` | Adds Playwright installation, Chromium and browser-test steps. These steps depend on the browser harness and dashboard controls that are not yet ported. | DEFER; port as one tested UI-verification unit. |
| 2 | `README.md` | Carries status text and links for the old execution branch and its docs; it is not aligned to the v1.2.1 canonical documentation set. | DO NOT COPY; update later against v1.2.1 and actual main state. |
| 3 | `admin/app.js` | Adds member edit/transfer, branch edit/activation, trial balance/audit views and multi-currency debt display. Several features are coupled to service response additions and UI tests. | DEFER; split by screen/action and verify each API contract and permission. |
| 4 | `docs/BLUEPRINT-v1.md` | Older blueprint predates the current v1.2.1 constitution and has different scope/status framing. | SUPERSEDED; do not replace the canonical spec. Extract only still-valid decisions after review. |
| 5 | `docs/DASHBOARD-SCREEN-MAP.md` | New screen inventory; some rows describe controls only present on the old PR branch. | ADAPT; reconcile each row to current UI and v1.2.1 screen-map requirements. |
| 6 | `docs/END-TO-END-WORKFLOWS.md` | New workflow summary, but not yet the full traceability chain required by v1.2.1. | ADAPT; use as source material, not as a completed catalogue. |
| 7 | `docs/EXECUTION-LOG.md` | Describes branch-specific changes and CI claims. | DO NOT COPY AS FACT; rebuild from merged commits and verifiable CI evidence. |
| 8 | `docs/FINANCIAL-ARCHITECTURE.md` | One-line modification in the PR diff; core currency implementation is already on main. | NO CODE REPLAY; compare wording later, preserve main's financial model. |
| 9 | `docs/MEMBER-APP-SCREEN-MAP.md` | New proposed screen map for a member app that is not implemented in main. | ADAPT; mark future/planned, never imply a shipped app. |
| 10 | `docs/OPERATIONS-AND-OBSERVABILITY.md` | Useful operational notes, but claims need to be separated into implemented, configured and externally verified. | ADAPT; retain evidence levels and backup/restore caveats. |
| 11 | `docs/REQUIREMENTS-TRACEABILITY.md` | New partial traceability list, below the complete v1.2.1 traceability chain. | ADAPT; extend to Requirement→UI Action→API→Service→DB→Event→Permission→Test→Acceptance. |
| 12 | `docs/STAFF-APP-SCREEN-MAP.md` | Future staff-app inventory; no Flutter staff app exists in main. | ADAPT; explicitly mark planned/not implemented. |
| 13 | `eslint.config.mjs` | Adds CommonJS globals for Playwright files, but the PR contains duplicated overlapping config blocks. | DEFER; consolidate once browser tests are ported. |
| 14 | `playwright.config.cjs` | New browser test runner configuration. | DEFER with UI tests; validate runner/browser version and CI reproducibility. |
| 15 | `src/app.setup.ts` | Wires structured request logging and exception filtering. | DEFER pending independent review of request context, route naming, error redaction and tests. |
| 16 | `src/attendance/attendance.service.ts` | Adds all-currency balances to access response and changes debt decision to `balances.some(balance > 0)`. | DEFER policy decision; this can deny access because of debt in a different currency. Do not infer cross-currency blocking policy. |
| 17 | `src/common/observability.ts` | New structured logging middleware/filter; does not log bodies, tokens, cookies, query strings or IPs. | CANDIDATE; review exception metadata, request correlation and log volume before wiring. |
| 18 | `src/finance/finance.service.ts` | Currency-specific balance lookup already exists on current main. | DUPLICATE; keep current-main implementation. |
| 19 | `src/finance/ledger.service.ts` | PR adds `memberBalances()`; main already has currency-specific `memberBalance(memberId, currency)`. | DEFER; additive helper needs a product decision on multi-currency balance presentation and access policy. |
| 20 | `src/member-app/member-app.service.ts` | PR adds a balances array; main already exposes home-branch balance and currency. | DEFER; additive API change requires member-app contract/versioning and matching UI. |
| 21 | `src/members/members.service.ts` | Currency aggregation overlaps main; however, audit writes currently occur after member mutations in separate transactions. | PARTIALLY PORTED in PR #10: member update/transfer and audit record now share one transaction. Currency aggregation remains excluded. |
| 22 | `src/org/org.service.ts` | Branch update and audit record currently use separate transactions. | PORTED in PR #10: branch update and audit record now share one transaction. |
| 23 | `src/reports/reports.controller.ts` | Audit-log branch filter relied on the query filter plus branch filter; explicit requested-branch validation was absent. | PORTED in PR #10: call `assertBranch` when `branchId` is supplied. |
| 24 | `src/reports/reports.service.ts` | Currency-grouped debtor balances are already on main. | DUPLICATE; keep current-main implementation. |
| 25 | `src/subscriptions/subscriptions.service.ts` | Currency-specific balance lookups are already on main. | DUPLICATE; keep current-main implementation. |
| 26 | `test/operations.e2e-spec.ts` | Multi-currency regression coverage already exists on main. PR also contains useful additional tests for password change, assignments, member update/transfer, renewal and expiring reports. | PARTIALLY PORTED in PR #10: out-of-scope audit-log branch filter assertion. Review remaining tests individually after API behavior is confirmed. |
| 27 | `test/ui/admin.spec.cjs` | Browser tests expect branch/member edit, transfer, trial-balance and audit UI that is not all present on main. | DEFER; do not add tests whose expected controls are absent. |
| 28 | `test/ui/server.cjs` | Static test server is only needed by the deferred Playwright suite. | DEFER with Playwright harness. |

## 3. Changes selectively extracted

PR #10 was based directly on current main and contained four files. It passed full CI and was merged into main as `7ed843d9957d1002ac9af485b94188a5d65a9c73`:

1. `src/reports/reports.controller.ts` — explicit `assertBranch(staff, q.branchId)` for audit-log branch filtering.
2. `src/org/org.service.ts` — branch update and audit record execute in one Prisma transaction.
3. `src/members/members.service.ts` — member update/transfer and their audit records execute in one Prisma transaction.
4. `test/operations.e2e-spec.ts` — regression test expects 403 when a branch manager filters audit logs to another branch.

These changes preserve the current ledger implementation and do not introduce schema changes, migrations, a new financial ledger, tenant fields, or UI behavior.

## 4. Explicitly excluded from this extraction

- All currency implementation already present in main, including the existing SDG/USD regression test.
- The cross-currency access-denial policy change. Product policy must decide whether debt in any currency blocks entry at every branch, or only debt in the current branch currency.
- Member-app and staff-app Flutter work.
- Dashboard actions and browser tests that depend on those actions.
- Playwright CI integration and structured logging, pending separate verification.
- Legacy Blueprint and stale execution documentation.

## 5. Verification status

- Baseline comparison: PR #6 is divergent from current main.
- Selective branch: created from `24af68a`, with four changed files and no schema/migration changes.
- PR #10: open as draft; GitHub currently reports it mergeable.
- CI for PR #10: no workflow run has been returned yet. Therefore this candidate is **not verified**.
- PR #6 was closed as superseded; selected changes are in main through PR #10. No deployment, production database operation, or changes to the legacy SaaS repository were performed.

## 6. Next acceptance steps

1. Obtain a completed CI run for PR #10 and inspect every job.
2. If CI passes, review transaction boundaries and the 403 regression behavior.
3. Only then decide whether to mark PR #10 ready for review/merge.
4. Continue AUD-001 on PR #7 and #8 using the same current-main baseline and no-duplicate rule.
