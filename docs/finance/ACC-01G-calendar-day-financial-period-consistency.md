# ACC-01G — Calendar-Day Financial Period Consistency

## Status
Implementation and regression-test phase, stacked on the ACC-01D branch after PR #292. This phase does not merge, deploy, activate the production worker, or run production migrations.

## Decision
The financial calendar is a branch-local Gregorian calendar and is independent of the branch operating calendar.

For an active branch in AUTO_DAILY mode with a verified activation date:
- Every local calendar date from activation receives exactly one automated daily FinancialPeriod.
- The current local date remains OPEN.
- Every elapsed local date is CLOSED at the next local midnight.
- Recovery after worker downtime creates missing dates chronologically.
- Weekly rest days, public holidays, closure ranges, and missing opening-hours rows do not suppress or shift financial-period creation or closure.
- A separate branch/year/month FinancialMonthPeriod opens at the first local midnight of the month and closes at the next month's first local midnight.
- Month-end finalization remains a separate marker and requires complete daily coverage and a CLOSED monthly FinancialMonthPeriod.

## Separation of concerns
- FinancialPeriodAutomationService owns financial date reconciliation and does not read BranchOpeningHours, BranchClosure, or OperatingCalendarRevision.
- OperatingCalendarRevisionService preserves effective-dated operational evidence only; it is not a financial completeness input.
- LedgerService remains the only ledger writer and retains its existing branch-local posting eligibility and financial-period checks. ACC-01G does not change posting policy, ledger entries, or balances.
- Existing manual periods are never silently rewritten. A covering manual or multi-day period blocks automated reconciliation for that date and month-end proof remains fail-closed.

## Data, API, and permissions
- No Prisma schema or migration changes.
- No API/OpenAPI or RBAC/permission changes.
- No new financial data model; existing FinancialPeriod, FinancialMonthPeriod, and FinancialMonthEndFinalization remain authoritative.
- No change to audit action semantics, LedgerService, posted journals, or balances.

## Reliability and time
- Reuse branch advisory transaction lock key 71031.
- Re-read branch and AUTO_DAILY settings under the lock.
- Use Branch.timezone and DST-safe local-midnight conversion for daily and monthly boundaries.
- Keep retries idempotent; preserve unique branch/date and branch/year/month constraints.
- Recover missed dates in chronological order, without using operating-calendar history to infer financial dates.
- Inactive branches remain skipped by the existing worker contract; this phase does not change branch lifecycle semantics.

## Tests and acceptance criteria
1. A fully closed branch with no opening-hours rows still receives one daily financial period for each date from activation through the current local date.
2. During downtime recovery, elapsed dates are created CLOSED and the current local date is created OPEN.
3. Closure ranges and weekly schedule gaps do not suppress financial daily or monthly records.
4. Daily boundaries remain branch-local and DST-safe; monthly boundaries remain branch-local and DST-safe.
5. Concurrent worker executions do not create duplicate daily/monthly periods or duplicate audit events.
6. Missing, manual, multi-day, duplicate, or non-CLOSED daily coverage blocks month-end finalization.
7. Month-end finalization requires every Gregorian date in a complete month to have exactly one automated exact-day CLOSED daily period and a separate CLOSED FinancialMonthPeriod.
8. Operating-calendar revisions remain operational evidence and are never used to calculate financial completeness.
9. Existing LedgerService posting checks, posted journals, balances, and audit invariants are unchanged.
10. CI passes schema/migration parity, lint, typecheck, unit, PostgreSQL integration/concurrency, E2E, and browser tests.
11. No merge, production migration, worker activation, Render change, or deployment.

## Out of scope
- Changing LedgerService posting eligibility or branch operating-hours policy.
- Reopening or rewriting historical periods.
- Ledger closing entries, retained earnings, or fiscal-year close.
- Production activation or deployment.
- SaaS tenant conversion.
