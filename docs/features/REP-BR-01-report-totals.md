# REP-BR-01: one revenue figure, and totals of every branch

Second review of how sections link (Dec 25), batch 3 of the readiness map.

**Before:** `GET /reports/summary` counted subscription revenue only (account 4000), while the monthly statistics and the
dashboard's revenue card counted every revenue account. The same day showed two different revenues on one page. The page
also always asked for the selected branch, though the server adds up every branch a staff member may see.

**After:**

- The summary counts every ledger account of type `REVENUE`: subscriptions, shop and services. Collections, entries and
  counts are unchanged, and no stored figure changes.
- The reports page has a choice «هذا الفرع» / «كل فروعي» for staff who have more than one branch. The second leaves out
  `branchId`, so the server returns every branch where the staff member holds the report's own permission, plus the
  totals. Each currency stays separate; there is no conversion.
- The reasons and fees block follows the same choice, under its own permission.

No new permission, no database change. The page still opens on the selected branch.

Tests: `test/report-totals.e2e-spec.ts`. Verification pending: no checks have been run yet.
