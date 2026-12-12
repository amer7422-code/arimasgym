# UI-001 — Admin Console Reconciliation

**Date:** 2026-12-06  
**Baseline:** `main @ 1e44a71a8d3834a47b0936624598af1516b08289`  
**Original PR:** [#19](https://github.com/amer7422-code/arimasgym/pull/19)  
**Latest follow-ups:** [#37](https://github.com/amer7422-code/arimasgym/pull/37), [#38](https://github.com/amer7422-code/arimasgym/pull/38), [#41](https://github.com/amer7422-code/arimasgym/pull/41), [#42](https://github.com/amer7422-code/arimasgym/pull/42); audit log viewer merged in `2b31395`, trial balance merged in `8aa499b`  
**Merge commit:** `987d0cea474b57dfdeb7d7e650abec1809cd410a`

## Delivered

- Member search now includes selected `branchId` and real server pagination (`page`, `pageSize`, `total`).
- Member detail supports edit through `PATCH /members/:id`.
- Member transfer uses `POST /members/:id/transfer` and an explicit confirmation.
- Added invoice list/detail screen using branch-scoped invoice APIs; displays lines, allocations, credit notes and outstanding totals.
- PR #37 adds payment detail, backend-calculated unallocated credit, manual allocation and allocation reversal, with browser E2E coverage.
- PR #38 adds a print-only invoice document view from the immutable invoice detail API; full CI passed and it was merged to main as `3103fca`.
- Main includes the read-only audit log screen using `GET /audit-logs`, branch filter, entity/entity-ID filters, server pagination and safe JSON detail rendering; main CI run `47643521051` passed.
- PR #41 merged the trial-balance screen using the existing `GET /reports/trial-balance?branchId=` endpoint; it displays account-level debit/credit totals and the backend balance status. PR #41 full CI passed in run `47644564454`; post-merge main CI passed in run `47644789262`.
- Reports pass the selected `branchId` to summary, expiring, debtor and trial-balance APIs. PR #42 merged branch-scoped, paginated cash-session history and displays server-calculated close reconciliation values.
- Plan creation can choose a branch or create a global plan.
- Staff role options are filtered for non-owner users to avoid offering roles the backend will reject.
- Logout always clears the local session when network logout fails.
- CI now checks dashboard JS syntax and runs Playwright Chromium acceptance tests.

## Verification

PR #19 CI run `47511868997` passed; the latest main head including the audit viewer passed full CI in run `47643521051`:
- Prisma validation and empty PostgreSQL 16 migration
- schema/migration diff and single-gym tenant-column guard
- lint, typecheck, build, unit and backend E2E tests
- Playwright browser tests for member edit/transfer, invoice list/detail/print and payment allocation/reversal

## Additional delivery

- PR #30 merged a multi-assignment staff editor supporting multiple role/branch pairs, add/remove rows, duplicate-pair validation, explicit confirmation and server-backed save; full CI and Chromium tests passed in run `47608208626`.
- Staff create/reset flows use temporary passwords that must be changed before operational dashboard access (SEC-004, PR #29).

## Deferred work

See `docs/DASHBOARD-SCREEN-MAP.md` and `docs/ADMIN-ACTION-CATALOG.md` for the current screen/action/API evidence. UI-001 remains **PARTIAL**: React migration is now implemented in `/admin-v2/` across merged UI-04/05 work and stacked Draft PRs #107–#114, but those draft workflows are not yet part of `main` and do not authorize production cutover. Manual invoice/credit-note issue workflows remain unavailable because backend write contracts are absent; server-generated PDF, comprehensive accessibility/responsive acceptance, exhaustive role/state coverage and cutover/rollback rehearsal remain open. The current UI-12 branch passed full CI run 611, including 64 Playwright browser tests, six-role navigation permission coverage, branch-manager administration grant-limit checks and lead conversion gating without `member.write`; this is branch evidence, not a production release.

## Architecture boundary — historical section superseded

The earlier architecture-boundary text and pre-cutover status above describe the system before PR #119. They are retained as historical audit evidence and must not be used as the current runtime description.

**Current state (2026-12-09):** React + TypeScript + Vite + Tailwind is the canonical staff console at /admin/. PR #119 completed the cutover and removed the legacy plain-JavaScript console; /admin-v2/ is a compatibility redirect. Current operational workspaces and their real API/permission limits are documented in docs/UI-00-CURRENT-STATE-AUDIT-2026-12-09.md and docs/DASHBOARD-SCREEN-MAP.md.

Current gaps remain capability-specific: invoice/credit-note issuance without approved write contracts, server-generated PDF, comprehensive accessibility and responsive acceptance, and unimplemented target domains must remain labelled partial or planned. PR #141 is merged; PR #142 and #143 remain open and must not be represented as shipped.
