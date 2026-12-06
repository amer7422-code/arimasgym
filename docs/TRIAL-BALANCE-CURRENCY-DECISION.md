# FIN-INV-004 — Trial Balance Currency Separation

**Date:** 2026-12-06  
**Baseline:** `main @ 2b31395ee432102c6f808184befb38a3d9893802`  
**Scope:** Existing `GET /reports/trial-balance` endpoint; no schema or migration change.

## Finding

The prior report grouped journal lines only by `account_code` within a branch. Journal-entry currency is stored on `journal_entries.currency`, not on the branch or journal line. A branch may therefore contain both SDG and USD journal entries, and grouping without currency could add unlike amounts into one debit/credit total.

## Decision

- Trial balance aggregation groups by both `journal_lines.account_code` and `journal_entries.currency`.
- The API returns one row per branch and currency: `branch`, `currency`, `lines`, `totalDebit`, `totalCredit`, `balanced`.
- A branch's configured currency is returned as a zero-balance row when it has no journal entries in that currency, so an empty branch remains visible.
- Every balance and `balanced` flag is computed independently for one branch/currency pair.
- No foreign-exchange conversion or cross-currency grand total is implied.
- Existing authorization and branch filtering remain unchanged.

## Verification

The E2E regression creates a balanced USD journal entry in a branch whose configured currency is SDG, then verifies:
- the USD trial-balance row contains exactly the USD debit/credit values;
- the SDG row remains a separate result;
- every returned branch/currency row balances;
- a role without `report.view` remains forbidden.

Full CI is required before this change is considered verified or merged.
