# ACC-01E — Automatic Month-End Finalization

## Status
Implementation contract. This phase is stacked on ACC-01D and does not merge, deploy, or run production migrations.

## Decision
Keep AUTO_DAILY as the operational posting-period model. Do not create a second overlapping monthly FinancialPeriod: daily periods remain the only posting gate in AUTO_DAILY, and the existing database overlap protection remains authoritative.

Add a separate, branch-scoped month-end finalization record for each calendar month. It represents completion of the month-end control process, not a second ledger period and not a fiscal-year close.

## Monthly finalization behavior
- Use the branch timezone as the source of truth for month boundaries.
- A month becomes eligible only after its final local calendar day has ended.
- The supervised financial-period worker reconciles month-end finalization idempotently; no timer is added to API processes.
- Each branch/year/month has at most one finalization record, protected by a database unique constraint and the same branch advisory transaction lock used by ledger posting and period lifecycle operations.
- Successful automatic finalization is final status CLOSED, with an explicit SYSTEM audit actor and source, actual execution timestamp, intended local month boundary, and audit event.
- Candidate months are reconciled chronologically from the verified `autoDailyEffectiveFrom` date through the last completed branch-local month. The activation month is partial and is not finalized. For every later full month, the worker requires exactly one automated, exact-day, CLOSED `FinancialPeriod` for every Gregorian calendar date, plus one CLOSED `FinancialMonthPeriod`. Operating-calendar revisions, weekly hours, closures, and holidays are not consulted as financial completeness evidence. Missing, duplicate, manual, multi-day, OPEN, or REVIEW daily periods block finalization.
- Repeated worker execution and recovery after downtime must not create duplicate records or duplicate audit events.
- A branch in MANUAL or DISABLED mode is not automatically finalized by this worker unless a later approved contract explicitly defines that behavior. ACC-01E targets AUTO_DAILY only.
- Do not create overlapping monthly FinancialPeriod rows and do not change the daily period posting guard.

## Preconditions and safety
- Every existing FinancialPeriod intersecting the month must already be CLOSED. Any OPEN or REVIEW period blocks finalization.
- Any manual journal draft for the branch in SUBMITTED or APPROVED state blocks finalization; DRAFT and REJECTED drafts do not.
- Do not invent bank-reconciliation or cash-session blockers unless the relevant workflow and authoritative state exist in the repository. Document any unavailable prerequisite rather than silently treating it as complete.
- The worker must leave the month unfinalized when a precondition fails, emit an actionable structured log, and retry on a later cycle.
- Finalization does not create, modify, or post journal entries, does not perform revenue/expense closing entries, and does not transfer balances to retained earnings. Fiscal-year close and accounting close entries remain separate future scope.
- A finalized month cannot be silently undone. Any future reversal/reopen capability must be a separately permissioned, reasoned, audited workflow; do not add it in this phase.
- Daily periods intersecting a finalized month cannot be reopened through the ordinary period-reopen endpoint; this preserves the month-end marker. Any month-end reversal must be a separately permissioned, reasoned, audited workflow.
- The finalization record is an additional month-end control marker. Ledger posting remains governed by the daily FinancialPeriod records and existing LedgerService/database protections.

## Data and API
- Add a branch/year/month unique month-end finalization model with status, month start/end dates, closedAt, source/actor metadata, and created/updated timestamps.
- Expose read-only branch-scoped month-end status through the finance API using existing finance.period.read permission. No manual create/close/reopen endpoint in this phase.
- Add a dedicated audit action for automatic month-end finalization. Ensure audit and state write are in the same transaction.
- Preserve single-organization/multi-branch architecture; no tenant identifiers.

## Concurrency and time
- Acquire the existing branch advisory transaction lock before checking prerequisites or inserting the month-end record.
- Re-read branch state/settings and prerequisite rows after acquiring the lock.
- Use branch-local calendar boundaries and DST-safe timezone conversion; do not use server-local timezone.
- Process completed months in chronological order so downtime recovery is deterministic.
- Do not finalize the current, still-open local month.
- Multiple workers and retries must be safe.

## Acceptance criteria
1. No monthly FinancialPeriod overlaps daily periods.
2. One finalization record per branch and calendar month.
3. Only completed local months in AUTO_DAILY branches are considered.
4. Any OPEN/REVIEW intersecting financial period blocks finalization.
5. Any SUBMITTED/APPROVED manual journal draft blocks finalization.
6. Worker retries and multiple instances are idempotent under the branch advisory lock.
7. Audit record and finalization state commit atomically.
8. Branch timezone and DST boundaries are covered by tests.
9. Downtime recovery finalizes eligible past months in chronological order.
10. MANUAL and DISABLED branches are not changed by this phase.
11. No ledger entries are created or altered by month-end finalization.
12. CI passes Prisma migration/schema checks, lint, typecheck, unit, PostgreSQL concurrency, E2E, and browser tests.
13. Finalization is independent of operating-calendar history and is blocked unless every date in the full Gregorian month has exactly one automated exact-day CLOSED daily period and the separate monthly financial period is CLOSED.
14. No PR merge, production migration, Render change, or deployment.

## Out of scope
- Revenue/expense closing journal entries or retained-earnings roll-forward.
- Fiscal-year closing.
- Bank reconciliation, unless and until that domain exists and its authoritative completion state is defined.
- Cash-session forced closure.
- Manual finalization/reopen endpoints.
- Production activation or deployment.
