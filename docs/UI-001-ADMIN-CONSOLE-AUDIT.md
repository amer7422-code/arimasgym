# UI-001 — Admin Console Reconciliation

**Date:** 2026-12-05  
**Baseline:** `main @ c911c62eaaed1078fa3519bd761592cf68cc7130`  
**Original PR:** [#19](https://github.com/amer7422-code/arimasgym/pull/19)  \n**Latest follow-up:** [#37](https://github.com/amer7422-code/arimasgym/pull/37); invoice print candidate [#38](https://github.com/amer7422-code/arimasgym/pull/38)  
**Merge commit:** `987d0cea474b57dfdeb7d7e650abec1809cd410a`

## Delivered

- Member search now includes selected `branchId` and real server pagination (`page`, `pageSize`, `total`).
- Member detail supports edit through `PATCH /members/:id`.
- Member transfer uses `POST /members/:id/transfer` and an explicit confirmation.
- Added invoice list/detail screen using branch-scoped invoice APIs; displays lines, allocations, credit notes and outstanding totals.
- PR #37 adds payment detail, backend-calculated unallocated credit, manual allocation and allocation reversal, with browser E2E coverage.
- PR #38 adds a print-only invoice document view from the immutable invoice detail API; it is awaiting full CI.
- Reports now pass selected `branchId` to summary, expiring and debtor APIs.
- Plan creation can choose a branch or create a global plan.
- Staff role options are filtered for non-owner users to avoid offering roles the backend will reject.
- Logout always clears the local session when network logout fails.
- CI now checks dashboard JS syntax and runs Playwright Chromium acceptance tests.

## Verification

PR #19 CI run `47511868997` passed:
- Prisma validation and empty PostgreSQL 16 migration
- schema/migration diff and single-gym tenant-column guard
- lint, typecheck, build, unit and backend E2E tests
- Playwright browser tests for member edit/transfer, invoice list/detail/print and payment allocation/reversal

## Additional delivery

- PR #30 merged a multi-assignment staff editor supporting multiple role/branch pairs, add/remove rows, duplicate-pair validation, explicit confirmation and server-backed save; full CI and Chromium tests passed in run `47608208626`.
- Staff create/reset flows use temporary passwords that must be changed before operational dashboard access (SEC-004, PR #29).

## Deferred work

See `docs/DASHBOARD-SCREEN-MAP.md` for the current screen inventory and `docs/ADMIN-ACTION-CATALOG.md` for action-to-permission-to-API mapping and missing workflows. UI-001 is **PARTIAL**, not complete: React migration, manual invoice/credit-note issue workflows (backend contracts absent), server-generated PDF, trial balance/audit screens, comprehensive state handling and broader browser coverage remain.

## Architecture boundary

The current `/admin/` console remains operational. The approved React/Vite/Tailwind direction is a target architecture only; do not describe React as implemented until a separate React foundation and migration PR is merged. Do not remove the existing console before feature parity and route cutover acceptance.
