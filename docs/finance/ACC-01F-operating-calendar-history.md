# ACC-01F — Effective-Dated Operating Calendar Evidence

## Status
Implementation contract, stacked on ACC-01E. This phase supplies the missing historical evidence required before ACC-01E can safely finalize any month. It does not merge, deploy, activate the worker, or run production migrations.

## Problem being solved
ACC-01E correctly fails closed because current `BranchOpeningHours` and `BranchClosure` rows are mutable current-state data. They cannot prove which local dates a branch was expected to operate in a past month. ACC-01F must create an immutable, effective-dated operating-calendar history and a controlled way to reconcile legacy periods. Do not weaken ACC-01E's guard.

## Decisions
1. Preserve the existing `BranchOpeningHours` and `BranchClosure` models as the current operational configuration used by existing features.
2. Add an append-only, branch-scoped calendar revision/snapshot model. Each revision captures:
   - branch timezone used for local-date interpretation;
   - complete weekly opening intervals (including explicit distinction between an intentionally always-open/no-hours schedule and missing configuration);
   - the complete set of branch closure ranges effective in the revision;
   - `effectiveFrom` local date, optional `effectiveTo` local date, recorded timestamp, actor, source, and a reason/reference for changes.
3. Revisions are immutable after creation. A change closes the previous effective range and appends a new revision in one transaction under the same branch advisory lock (71031). No destructive rewrite of history.
4. Effective ranges for a branch must not overlap. Gaps in calendar coverage are unknown, not closed days, and must block finalization.
5. Capture a revision whenever branch hours, timezone, or closure configuration changes. All write paths (API, admin workflows, imports, future integrations) must use one service; direct writes that bypass history are not acceptable.
6. A revision's closure snapshot is authoritative for the dates in its effective range. A closure added/removed later creates a new revision from its effective date; it must not rewrite the past snapshot.
7. A transition to AUTO_DAILY must establish an explicit effective-from date and a complete calendar revision before automatic period creation is enabled. Existing branches without trustworthy history remain blocked.
8. No fabricated backfill. Legacy history can be introduced only through a separately authorized, audited reconciliation record with actor, reason, evidence reference, affected date range, and explicit confirmation. It must never infer historical hours/closures from today's configuration.

## Month completeness proof
For each candidate completed branch-local month, derive the expected operating dates from the calendar revisions covering every local date in that month:
- An expected operating date must have exactly one worker-created automated daily FinancialPeriod (`isAutomated=true`) and it must be CLOSED.
- A date proven closed by the weekly schedule or a recorded closure must not require an automated daily period. If one exists, it must be CLOSED and is still subject to overlap checks.
- Missing calendar coverage, a missing expected period, duplicate/ambiguous evidence, a non-automated substitute for an expected automated period, or an OPEN/REVIEW period blocks finalization.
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
- Expose actionable blocked reasons to authorized finance users (unknown calendar coverage, missing expected period, non-closed period, pending journal, or legacy reconciliation required), without exposing another branch's data.
- Do not add a manual month-finalize/reopen endpoint in this phase.

## Concurrency and operational behavior
- Reuse branch advisory transaction lock key 71031 and consistent lock ordering with period automation, manual journals, and ACC-01E.
- Schedule revisions, branch configuration changes, daily-period creation, and month-end completeness checks must serialize on the branch lock.
- Worker remains opt-in and supervised. ACC-01F does not enable it or change Render.
- Retry and downtime recovery must be idempotent. A failed proof leaves no month-end marker and no close audit event.
- Handle timezone changes explicitly: revisions preserve the timezone applicable to each local-date range. Do not reinterpret historical dates using the branch's current timezone.
- Cover DST transitions, leap years, overnight intervals, closures crossing month boundaries, schedule edits effective mid-month, gaps, and concurrent schedule changes.

## Acceptance criteria
1. Every date in an eligible month is covered by exactly one immutable calendar revision.
2. Effective calendar ranges cannot overlap; gaps are detectable and fail closed.
3. Historical schedule/closure snapshots are not changed by later edits.
4. All current schedule/timezone/closure write paths create revisions atomically.
5. AUTO_DAILY activation requires a complete revision and explicit effective-from date.
6. Legacy branches remain blocked until audited evidence is explicitly reconciled; no guessed backfill.
7. Every expected operating date has exactly one CLOSED automated daily period.
8. Proven non-operating dates do not require a daily period.
9. Any missing/ambiguous evidence, missing expected period, OPEN/REVIEW period, or SUBMITTED/APPROVED journal blocks month-end finalization.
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
- If an open-ended future-dated revision already exists (for example, a scheduled AUTO_DAILY activation), configuration edits are recorded as a successor at that same future effective date. Earlier historical coverage is unchanged, and superseded zero-length snapshots remain auditable.
- An empty weekly-hours snapshot means the documented legacy "always open" schedule; a missing revision or malformed snapshot is unknown coverage and blocks month-end proof. AUTO_DAILY activation still rejects an always-open schedule because it has no safe daily closing boundary.
