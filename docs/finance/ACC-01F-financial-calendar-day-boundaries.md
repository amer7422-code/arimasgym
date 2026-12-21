# ACC-01F follow-up — financial calendar day boundaries

## Superseding financial-period rule

This follow-up supersedes the operating-hours dependency described in the original ACC-01F month-completeness criteria. Operating-calendar history remains immutable evidence for branch operations, but it is not an input to financial period creation, daily closure, or month completeness.

## Daily periods

- In `AUTO_DAILY`, every active branch receives exactly one financial daily period for every local calendar date from `autoDailyEffectiveFrom`, including weekends, public holidays, branch closures, and dates with no configured opening hours.
- A daily period is open for its branch-local calendar day and closes at the next local midnight. Branch opening and closing times have no financial effect.
- The period's `startsOn` and `endsOn` are the same local calendar date stored as PostgreSQL DATE.
- `closedAt` records the actual instant of the next local midnight, including timezone and daylight-saving transitions.
- Worker recovery reconciles all dates from activation through the current local date. Past missing dates are created already closed with their local-midnight boundary and corresponding audit events.
- Branch advisory lock 71031, unique branch/date constraints, and idempotent reads protect concurrent workers. Manual periods and manually reopened periods are not automatically changed.
- `DISABLED` stops automatic period creation and closure. Inactive branches remain excluded.

## Monthly completeness

- A completed month requires exactly one closed automated daily period for every calendar date in that month, not only branch operating dates.
- Missing, ambiguous, non-automated, open, or review periods block month finalization.
- Submitted or approved manual journal drafts continue to block finalization.
- The activation month remains partial and is not automatically finalized unless it begins on the activation date.
- The monthly finalization marker and audit event remain atomic under the branch advisory lock. Existing markers are not duplicated.

## Activation and scope

- AUTO_DAILY activation still requires an explicit non-retroactive `effectiveFrom` date and an audited activation snapshot.
- Opening hours and closure rows are not required for financial activation and cannot delay, suppress, or close a financial period.
- No ledger posting, balance, journal, manual-period permissions, production migration, worker activation, Render configuration, or deployment is changed by this follow-up.
