# CORE-003 — Member Management and Branch-Scoped Profile Decision

**Date:** 2026-12-06  
**Status:** Implemented in candidate branch; CI pending  
**Domain:** Member profile, branch transfer, receivable statement and admin member search.

## 1. Member profile balance scope

- The member profile's home-currency balance is calculated from the member statement rows visible to the current staff user; it must not aggregate journal entries from branches outside the caller's branch scope.
- The profile exposes balancesByCurrency, one row per currency visible to the caller, with running balances kept independent per currency.
- OWNER sees consolidated balances across all branches. A branch-scoped employee sees only journal rows posted in branches assigned to them.
- The statement includes branchId, branchCode and currency on every row. Running balances are maintained per currency and rows have deterministic ordering by posting timestamp, journal entry ID and journal line ID.
- Profile balance and statement share the same branch-scoped data source; no separate balance calculation may bypass statement scope.

## 2. Member home-branch transfer

- Transfer remains POST /members/:id/transfer; no duplicate member-transfer endpoint is added.
- The operation locks the member row, checks the caller can access both source and target branches, verifies the target branch is active, and rejects a no-op transfer to the current branch.
- The member's identity, member number, financial history, invoices, payments and audit history remain unchanged.
- Every non-cancelled HOME_BRANCH subscription that is current, upcoming or frozen has allowedBranchIds updated to the new home branch in the same transaction as the member transfer.
- SELECTED_BRANCHES and ALL_BRANCHES subscriptions are unchanged; cancelled and expired non-frozen subscriptions are not rewritten.
- The transfer audit event records source branch, target branch and the number of updated HOME_BRANCH subscriptions.
- The member-row lock serializes transfer with subscription sale/freeze/unfreeze/cancel so a concurrent sale cannot capture a stale home branch.

## 3. Member search

- Existing GET /members remains the only search endpoint.
- Add an optional status query parameter with the exact values ACTIVE, INACTIVE and BLOCKED.
- The status predicate is combined with existing search text and home-branch scope; it cannot widen branch visibility.
- Server pagination remains authoritative; the admin UI retains status filter when moving between pages.

## 4. UI behavior

- Member profile shows the home-branch currency balance and all caller-visible currency balances.
- Statement rows show posting date, branch code, currency, memo, charge, credit and per-currency running balance.
- Member search includes a status filter and preserves it during pagination.
- Existing create/edit/transfer/statement actions remain server-backed; transfer retains explicit confirmation.

## 5. Verification

E2E tests verify:
- Status filters ACTIVE/INACTIVE and rejects unknown values without widening branch scope.
- Owner sees SDG and USD profile balances while a branch manager sees only entries from their assigned branch.
- Statement rows expose branch code and currency.
- Transfer moves a HOME_BRANCH subscription's entitlement from the old home branch to the new one; the old branch is denied and the new home branch is allowed.
- Existing duplicate phone, member edit, transfer authorization, pagination, statement and audit tests remain.

Playwright tests verify the status filter, visible multi-currency balances, branch/currency statement columns, and existing member edit/transfer UI.

No schema migration is required.
