# ACC-01F — Effective-Dated Operating Calendar Evidence

## Status
Implementation contract, stacked on ACC-01E. This phase preserves effective-dated operating-calendar evidence for operational auditing. Financial daily/monthly periods and month completeness use the independent financial calendar described below.

## Problem being solved
ACC-01F preserves immutable, effective-dated operating-calendar history for operational auditing and schedule reconstruction. Financial calendar creation and monthly completeness are independent: every local calendar date is financially represented regardless of branch hours, closures, or holidays.

## Decisions
1. Preserve the existing `BranchOpeningHours` and `BranchClosure` models as the current operational configuration used by existing features.
2. Add an append-only, branch-scoped calendar revision/snapshot model. Each revision captures:
   - branch timezone used for local-date interpretation;
   - complete weekly opening intervals (including explicit distinction between an intentionally always-open/no-hours schedule and missing configuration);
   - the complete set of branch closure ranges effective in the revision;
   - `effectiveFrom` local date, optional `effectiveTo` local date, recorded timestamp, actor, source, and a reason/reference for changes.
3. Revisions are immutable after creation. A change closes the previous effective range and appends a new revision in one transaction under the same branch advisory lock (71031). No destructive rewrite of history.
4. Effective ranges for a branch must not overlap. Gaps in operating-calendar coverage remain unknown; they must never be inferred as open or closed, but do not block financial period creation or month-end completeness.
5. Capture a revision whenever branch hours, timezone, or closure configuration changes. All write paths (API, admin workflows, imports, future integrations) must use one service; direct writes that bypass history are not acceptable.
6. A revision's closure snapshot is authoritative for the dates in its effective range. A closure added/removed later creates a new revision from its effective date; it must not rewrite the past snapshot.
7. A transition to AUTO_DAILY requires an explicit, non-retroactive effective-from date. Capture the current operating-calendar snapshot for operational history, including an empty-hours snapshot when no hours are configured; this snapshot is not a prerequisite for financial automation and its hours/closures are never used to decide financial dates.
8. No fabricated backfill. Legacy history can be introduced only through a separately authorized, audited reconciliation record with actor, reason, evidence reference, affected date range, and explicit confirmation. It must never infer historical hours/closures from today's configuration.

9. Financial calendar records are independent from the operating calendar:
   - Create one daily financial period at every branch-local midnight, including holidays and fully closed branches; close the prior date at that boundary.
   - Create one separate monthly financial-period record at the first local midnight of each month; close the prior month at the next month's first local midnight.
   - Month-end finalization remains a separate completeness marker and requires the monthly period to be CLOSED.

## Month completeness proof
For each candidate completed branch-local month, derive the expected financial dates from the full Gregorian calendar month in the branch's current local timezone. Operating-calendar revisions are not consulted:
- Every calendar date must have exactly one worker-created automated daily FinancialPeriod (`isAutomated=true`) and it must be CLOSED.
- Weekly schedule gaps, branch closures, public holidays, and branches with no opening-hours rows do not remove financial dates.
- A missing daily period, duplicate/ambiguous evidence, a non-automated substitute, an OPEN/REVIEW period, or a missing/not-closed monthly financial period blocks finalization.
- Dates before the branch's proven AUTO_DAILY effective-from date do not qualify for automatic finalization. Do not finalize a partial month unless an explicit audited reconciliation workflow proves the entire month.
- Continue to block on SUBMITTED/APPROVED manual journal drafts.
- Evaluate all proof and blockers under the shared branch lock, then create the month-end marker and audit event atomically. Re-read settings and branch timezone after acquiring the lock.

## Data integrity and audit
- Use database constraints/indexes to enforce branch/date uniqueness and prevent overlapping effective ranges where practical; use transaction-level validation for any rule not expressible declaratively.
- Store local dates as DATE, instants as TIMESTAMPTZ, timezone as an IANA identifier, and schedule intervals as validated structured data (JSONB or normalized rows). Document the choice and validate at the service boundary.
- Append-only audit events record calendar revision creation, supersession/effective-range changes, and legacy reconciliation. No audit event should contain secrets or unrelated member data.
- Actor must be an authenticated staff member for manual changes; system-originated revisions must explicitly identify the system source. Branch scope and permissions must be enforced on every write.
- Preserve single-organization/multi-branch architecture. Do not add tenant identifiers or a second ledger.

## API and UX contract
- Provide branch-scoped read APIs for calendar revision history and coverage gaps, protected by finance/branch schedule read permissions already present in the codebase.
- Route all existing schedule/timezone/closure mutation paths through a single history-aware service; preserve existing API behavior and response compatibility.
- Provide a privileged, reason-required reconciliation workflow for legacy evidence. It must preview exact dates/months affected and require explicit confirmation; no automatic backfill.
- Expose actionable blocked reasons to authorized finance users (missing daily date, missing monthly period, non-closed period, pending journal), without exposing another branch's data.
- Do not add a manual month-finalize/reopen endpoint in this phase.

## Concurrency and operational behavior
- Reuse branch advisory transaction lock key 71031 and consistent lock ordering with period automation, manual journals, and ACC-01E.
- Schedule revisions, branch configuration changes, daily-period creation, and month-end completeness checks must serialize on the branch lock.
- Worker remains opt-in and supervised. ACC-01F does not enable it or change Render.
- Retry and downtime recovery must be idempotent. A failed proof leaves no month-end marker and no close audit event.
- Financial boundaries use the branch's IANA timezone and must handle DST transitions. Operating-calendar snapshots are not used as a prerequisite or source of financial day completeness.
- Cover DST transitions, leap years, overnight intervals, closures crossing month boundaries, schedule edits effective mid-month, gaps, and concurrent schedule changes.

## Acceptance criteria
1. Every date in an eligible month is covered by exactly one automated daily financial period and one monthly financial period record.
2. Operating-calendar revision ranges cannot overlap; gaps are detectable and remain explicitly unknown for operational history.
3. Historical schedule/closure snapshots are not changed by later edits.
4. All current schedule/timezone/closure write paths create revisions atomically.
5. AUTO_DAILY activation requires an explicit effective-from date and no operating-calendar prerequisites.
6. Legacy operating-calendar gaps remain explicitly unknown until audited evidence is reconciled; finance automation does not depend on that reconciliation and no historical operating schedule is guessed.
7. Every calendar date from activation has exactly one daily financial period; elapsed dates are CLOSED and the current date is OPEN unless explicitly reopened.
8. Non-operating dates, holidays, and fully closed branches still receive daily and monthly financial periods.
9. Month-end finalization checks every date in the month, the completed monthly financial period, OPEN/REVIEW daily periods, and SUBMITTED/APPROVED journals.
10. Proof and month-end record/audit are serialized and atomic under the shared branch lock.
11. Branch-local timezone, DST, leap-year, overnight, closure, and mid-month revision behavior is tested.
12. Branch-scoped permissions, API compatibility, migration parity, lint, typecheck, unit, PostgreSQL integration/concurrency, E2E, and browser tests pass.
13. No ledger entries, financial balances, or existing posted journals are modified.
14. No merge, production migration, worker activation, Render change, or deployment.

## Out of scope
- Ledger closing entries, retained earnings, fiscal-year close, and financial statement generation.
- Bank reconciliation and cash-session closure unless their authoritative workflows are separately specified.
- Automatic inference of historical schedules or retroactive silent changes.
- SaaS tenant conversion.


### Effective-date safety rules added during implementation review
- A live schedule, closure, or timezone edit is recorded from the next branch-local calendar date. It must not rewrite the operating-day evidence for the day already in progress.
- Operating-calendar revisions remain append-only for operational history. AUTO_DAILY activation captures a snapshot, but financial automation does not depend on or consult its opening hours or closures.
- An empty weekly-hours snapshot retains its operational meaning. Whether the branch has no hours, is closed, or is operating does not affect daily/monthly financial calendar creation or month-end completeness.
