# UI-CNT-01 — Subscription and package counter customization

## Scope

One shared presentation feature serves:
- the subscription register state counters;
- the package page summary counters;
- the five existing per-package metrics (sold, active subscriptions, active members, remaining sessions and remaining seats).

Each staff member stores their own preferences per page. Preferences persist in PostgreSQL and follow that user across devices. They do not change source records or business rules.

## Presentation controls

For each counter: show/hide, label, order, preset color, size and card shape. Ordering supports drag-and-drop and keyboard/tap move controls. Restore defaults resets the current user's page settings.

Page-level aggregation controls:
- Period: all time, today, last 7/30/90 days, or a custom inclusive date range.
- Data scope: selected branch or all branches within the caller's effective branch scope.

## Calculation rules

### Subscription register

Counts use the same state precedence as `subscriptionState`:
1. CANCELLED
2. EXPIRED when end date is before the branch-local current date
3. FROZEN
4. UPCOMING when start date is after the branch-local current date
5. ACTIVE otherwise

Period selection filters by subscription creation timestamp. Local-day boundaries are calculated independently for each included branch timezone. Existing register filters (search, stored status, plan and start/end dates) also constrain the counters.

### Packages

Catalog counts (total, active, inactive, archived, shown in member app) are not time-window metrics. Average price remains based on the selected branch's currency and current branch price. Sold, active subscriptions, active members and remaining sessions use subscriptions created in the selected period and the current branch-local active state. Remaining seats are capacity metrics, not period metrics.

When a user cannot see all branches, organization-wide package capacity is not disclosed; the API marks that value unavailable rather than presenting it as unlimited.

## Access and isolation

- OWNER can customize their own counter views.
- Other staff can customize only their own views when enabled by the existing dashboard-customization access setting.
- The existing owner-only controls for granting customization access are unchanged.
- Preference reads/writes are keyed by the authenticated user ID; clients cannot select another user's preference.
- Subscription counters use the member's home branch, and accessible-branch aggregation is limited by the request's permission-narrowed branch scope.
- Package stats require `plan.manage` in the requested branch; accessible-branch aggregation is limited to the effective branch scope.
- No financial amount or ledger data is added to these endpoints.

## API and storage

- `GET /counter-customization/:page`
- `PUT /counter-customization`
- `GET /subscriptions/stats`
- `GET /plans/stats` (period and data-scope query parameters)

Preferences are stored in `counter_customization_preferences`, unique by user and page. The migration is additive.

## Acceptance tests

- State counts and state precedence, including expired frozen subscriptions.
- Branch-local timezone period boundaries.
- Search/filter parity between the register rows and counters.
- Current-branch and accessible-branch scope isolation.
- Per-user preference isolation and existing customization-access gate.
- Package capacity is hidden when organization-wide occupancy is outside scope.
- Hidden or restyled counters do not mutate subscriptions, packages, sales or ledger data.
