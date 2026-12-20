# ACC-01E — Monthly Financial Close

## Status
Implementation contract for ACC-01E. This phase adds a branch-scoped monthly close control and does not replace daily financial periods, LedgerService, or the immutable journal.

## Goals
- Give each branch an explicit month-end close workflow independent from daily period open/close.
- Support MANUAL close and configurable AUTO_MONTH_END execution, with a safe disabled mode.
- Preserve the single organization / multi-branch model; no tenant model or second ledger writer.
- Make close requests idempotent and safe across concurrent users and worker instances.
- Record a reproducible close snapshot and full audit trail.

## Scope and terminology
- A monthly close is a control record for one branch and one calendar month, not a journal entry.
- Month identity is the first day of the month in the branch timezone, stored as a date.
- Daily FinancialPeriod records remain governed by ACC-01D. Monthly close never silently rewrites or closes daily/manual periods.
- This phase does not create income-statement closing entries, transfer profit to retained earnings, calculate tax, or alter posted journal lines.
- No backdated posting is introduced.

## Settings
One setting per branch:
- mode: MANUAL | AUTO_MONTH_END | DISABLED.
- Existing branches default to MANUAL.
- AUTO_MONTH_END uses Branch.timezone and BranchOpeningHours/BranchClosure. It runs only after the final scheduled close on the final calendar day of the month; if that day is a closure/no-hours day, it uses the last preceding date in that month with a valid opening schedule and executes after that date's final close.
- AUTO_MONTH_END must be rejected if no explicit opening-hours schedule exists; do not guess an end-of-day time.
- DISABLED prevents automatic close creation and blocks manual close actions; historical records remain readable.
- Settings changes require dedicated branch-scoped permission and audit.

## Monthly close lifecycle
- States: OPEN, REVIEW, CLOSED, REOPENED.
- One record per (branchId, monthStart); database uniqueness is mandatory.
- Creation may be manual or worker-generated; retries must return/retain the same record.
- OPEN -> REVIEW requires finance.month_close.review.
- REVIEW -> CLOSED requires finance.month_close.close and a reason.
- CLOSED -> REOPENED requires finance.month_close.reopen, a reason, and an explicit audit event. Reopening does not delete the original snapshot; it marks it superseded and requires a new close run after corrections.
- A CLOSED month cannot be closed again as a new record. A reopened month is re-closed by updating the same record with a new version/snapshot.
- Automatic mode may create and submit the month for review, but must not auto-approve or auto-close unless a separate explicit policy setting is approved. Default automation stops at REVIEW.

## Close validation and snapshot
Before a month can move to CLOSED:
- All FinancialPeriod records that overlap the month and have ended by month-end must be CLOSED. Do not modify them as a side effect.
- No ManualJournalDraft for that branch may remain SUBMITTED or APPROVED-but-unposted. DRAFT and REJECTED records are reported but do not block close.
- Journal entries are immutable and database-balanced by existing invariants; snapshot captures journal entry count, debit total, credit total, and totals grouped by currency.
- Capture counts of posted and outstanding manual journal drafts, the exact month bounds, branch timezone, close actor/source, and snapshot timestamp.
- Snapshot is immutable per close version. Reopening preserves prior snapshot and close metadata in an audit/history record.
- Totals must use exact PostgreSQL numeric/Prisma Decimal arithmetic; never JavaScript floating point.
- The snapshot is informational and must not post or mutate accounting data.

## Concurrency and transaction policy
- Reuse the ACC-01D branch advisory transaction lock key (71031) for settings, month-close lifecycle, and LedgerService posting.
- Lock order: branch advisory lock first, then month-close row.
- Unique branch/month key prevents duplicate worker creation.
- All validation, snapshot aggregation, and transition to CLOSED happen in one database transaction after acquiring the branch lock.
- Re-read settings, branch status, and month-close state under lock.
- Worker execution is dedicated and supervised; never add timers to API instances.
- Bounded retries only for idempotent worker operations.

## Permissions and audit
Add BRANCH-level codes, OWNER-only by default:
- finance.month_close.read
- finance.month_close.settings.manage
- finance.month_close.create
- finance.month_close.review
- finance.month_close.close
- finance.month_close.reopen
Register every code in the permission catalog, permission levels, role mappings, permission info, migrations, and authorization/OpenAPI tests.
Audit settings changes, record creation, review submission, close, reopen, and automated worker decisions. Include branch, month, actor/source, reason, snapshot version, and outcome.

## API contract
- GET /finance/month-closes?branchId=&fromMonth=&toMonth=
- GET /finance/month-closes/settings/{branchId}
- PUT /finance/month-closes/settings/{branchId}
- POST /finance/month-closes (branchId, monthStart)
- POST /finance/month-closes/{id}/review (reason)
- POST /finance/month-closes/{id}/close (reason)
- POST /finance/month-closes/{id}/reopen (reason)
All endpoints require staff authentication, dedicated permissions, branch scope, typed response schemas, and documented 400/403/404/409 outcomes.

## Acceptance criteria
1. Monthly close is separate from daily FinancialPeriod state.
2. Branch-local month boundaries are correct across timezones and DST.
3. Exactly one month-close record exists per branch/month.
4. AUTO_MONTH_END waits until the final valid business closing boundary in that month.
5. Worker retries and multiple workers cannot create duplicate records or snapshots.
6. MANUAL, AUTO_MONTH_END, and DISABLED are branch-isolated and permission-scoped.
7. REVIEW/CLOSED transitions enforce the validation rules above.
8. Reopening preserves prior snapshots and audit history.
9. Snapshot totals use exact decimal arithmetic and reconcile debit/credit totals.
10. No closing journal entries, retained-earnings transfers, or posted-ledger mutation are performed.
11. Concurrent month close and ledger posting serialize under the branch lock.
12. CI covers Prisma migrations, OpenAPI drift, permissions, API lifecycle, worker idempotency, concurrency, month-end boundaries, and existing regression suites.
13. No PR merge, production migration, Render change, or deployment occurs in this phase.

## Out of scope
- Profit/loss closing journals and retained earnings.
- Tax calculations and statutory filing.
- Backdated/effective-date postings.
- Consolidation across branches.
- SaaS tenant isolation.
- Production activation or deployment.
