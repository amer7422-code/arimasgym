# ACC-01D — Financial Period Settings & Automation

## Status
Implementation contract for the ACC-01D phase. This phase extends ACC-01A/B/C and does not replace the existing ledger or financial-period lifecycle.

## Goals
- Make financial-period handling configurable independently for each branch.
- Support AUTO_DAILY, MANUAL, and DISABLED modes.
- In AUTO_DAILY, maintain exactly one daily financial period for every branch-local calendar date from the verified activation date. Open the current date at local midnight and close each elapsed date at the next local midnight, independent of opening hours, weekly rest days, holidays, and branch closures.
- In MANUAL, allow authorized users to create periods with arbitrary inclusive date ranges (including weekly, monthly, and custom ranges).
- In DISABLED, do not require an open financial period for posting; retain the period records and audit history.
- Safely support concurrent users, multiple API instances, retries, and duplicate scheduler executions.

## Branch-local time policy
- Use Branch.timezone as the single source of truth; do not introduce a second timezone setting in period preferences.
- Use Branch.timezone as the financial calendar boundary source. BranchOpeningHours and BranchClosure are operational configuration and must never suppress, defer, or alter creation or midnight closure of a financial daily period.
- AUTO_DAILY activation and daily-period automation do not require opening-hours rows or a fallback operating time. Ledger posting eligibility remains a separate policy enforced by LedgerService; this phase does not change that policy.
- Every date receives its financial period even when the branch has no opening intervals or is closed for a holiday, maintenance, or another reason.
- Overnight intervals must be evaluated using the existing split-interval convention and branch-local date semantics.

## Period settings
One settings record per branch:
- mode: AUTO_DAILY | MANUAL | DISABLED
- enabled state is represented by mode, not a separate boolean.
- createdAt/updatedAt and updatedById for auditability.
- AUTO_DAILY derives financial date boundaries from Branch.timezone. Operating hours and closures remain separate operational inputs and do not define financial dates.
- Default for existing branches is MANUAL to preserve current behavior; changing to AUTO_DAILY is an explicit owner/authorized action.
- DISABLED bypasses the period gate but does not delete or rewrite historic periods.
- Manual period creation is available only in MANUAL mode. AUTO_DAILY is reserved for worker-managed daily periods; DISABLED does not create new periods.
- Enabling AUTO_DAILY requires all current and future manual periods to be resolved first, so a closed future range cannot silently suppress daily automation.

## Posting date and immutable ledger
- JournalEntry.postedAt remains the immutable actual posting timestamp.
- Financial-period membership is determined using the branch-local calendar date of postedAt. The posting timestamp is captured with PostgreSQL `clock_timestamp()` after acquiring the branch lock and is persisted explicitly on `JournalEntry`.
- In AUTO_DAILY, LedgerService continues to enforce the existing operational posting window (scheduled opening/closing intervals and branch-closure dates) as a separate posting-eligibility rule. The financial period itself opens at local midnight and closes at the next local midnight; operating-calendar changes must not move those financial boundaries.
- Do not add a user-editable backdated posting date in this phase. Backdated journal support requires a separate reviewed contract and explicit effective-date field.
- In MANUAL and AUTO_DAILY modes, posting must be accepted only when exactly one matching period is OPEN.
- REVIEW and CLOSED periods reject new postings.
- DISABLED mode bypasses period membership checks in both `LedgerService` and the database journal trigger.
- Reversals are new entries with the current posting timestamp and must pass the same current-period gate; the original entry remains immutable.
- All ledger writers continue to call LedgerService; no alternate journal writer is introduced.

## Concurrency and transaction policy
- Establish one advisory transaction lock key per branch for every ledger post/reversal and every period state transition.
- Lock order is always branch lock first, then draft/period row lock. Branch opening-hours and closure mutations use the same lock so posting decisions cannot race schedule edits. This prevents close-vs-post races and avoids inconsistent lock ordering.
- The period check and JournalEntry insert occur in the same database transaction.
- Period creation must be serialized per branch and database constraints must continue to prevent overlapping date ranges.
- Scheduler operations must be idempotent: use the database uniqueness boundary and check any covering period under the branch lock. A custom/manual range that already covers the date is preserved and is never silently closed as a daily period.
- Serialization failures/deadlocks may be retried only with bounded retries and only for idempotent scheduler operations.

## Automation execution
- Do not run a timer independently inside each web/API process.
- Run automation through a dedicated, supervised worker process with database-backed advisory locking. It must be safe to run more than one worker instance.
- Polling frequency and operational deployment are configurable; do not activate production automation or change Render production services in ACC-01D.
- Scheduler audit records must identify automated actor/source and branch-local scheduled boundary.
- Missed scheduler windows must be reconciled chronologically on the next successful run, creating every missing calendar date and closing elapsed dates at their branch-local midnight boundary without generating duplicate periods.

## Permissions and audit
- Add dedicated RBAC codes: finance.period.read, finance.period.settings.manage, finance.period.create, finance.period.review, finance.period.close, and finance.period.reopen. All are BRANCH-level permissions; OWNER retains the existing owner override.
- Period settings read: finance.period.read, branch-scoped.
- Settings update: finance.period.settings.manage, branch-scoped.
- Manual create/review/close/reopen: their corresponding dedicated permissions, branch-scoped.
- Add every code to PERMISSIONS, PERMISSION_LEVELS, ROLE_PERMISSIONS, PERMISSION_INFO, permission_catalog migration, and authorization/OpenAPI tests. Defaults are OWNER-only until explicitly delegated.
- Never rely on branch.manage for accounting period operations.
- Audit every settings change, manual lifecycle transition, automatic open, and automatic close.

## Acceptance criteria
1. Settings are isolated by branch; a user cannot read or modify a branch outside their scope.
2. Existing branches default to MANUAL and preserve current behavior.
3. AUTO_DAILY activation and financial daily-period creation do not depend on configured opening hours or closure records.
4. Daily periods use the branch-local date and branch timezone, including daylight-saving transitions.
5. One period per branch/date; overlapping manual periods are rejected at the database boundary.
6. DISABLED allows LedgerService postings without an open period and does not delete historical periods.
7. MANUAL and AUTO_DAILY require one OPEN period matching the posting timestamp's branch-local date.
8. REVIEW/CLOSED periods reject posting.
9. Reversal posts in the currently open period and does not modify the original entry.
10. A close-vs-post race cannot result in a JournalEntry being posted into a closed period.
11. Multiple simultaneous workers/users cannot create duplicate periods or duplicate close events.
12. Retry of scheduler actions is idempotent.
13. Tests cover multiple branches, timezone boundaries, overnight schedules, fully closed branches, dates without opening hours, closure ranges spanning multiple dates, concurrent close/post, downtime recovery, and disabled mode.
14. CI must pass Prisma validation/migrations, typecheck, lint, unit tests, PostgreSQL integration/concurrency tests, and existing E2E/browser tests.
15. No production migration, deployment, or PR merge is performed by this phase.

## Out of scope
- Backdated/effective-date journal entries.
- Fiscal-year closing, retained earnings roll-forward, and year-end close.
- Production activation or changes to Render/Neon.
- SaaS tenant model or tenant_id columns.
