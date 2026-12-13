# UI-13 — Role-aware Dashboard Overview

**Status:** Implemented on an isolated feature branch; review and CI pending.  
**Target:** React dashboard at `/admin-v2/`.  
**Baseline:** `main @ 365672bc5261ed51704156713c233fb72a991b84`.

## Scope

Replace the React home placeholder with a real role-aware operational overview.

- Show the authenticated staff member and selected branch.
- Read the current-day branch summary from the existing `GET /reports/summary` API.
- Display only server-derived allowed/denied check-ins, new members, new subscriptions, revenue and net collections.
- Preserve currency separation; amounts are rendered as returned by the API and never combined in the browser.
- Gate KPI retrieval and display by `report.view`; users without this permission see no KPI request or financial/operational totals.
- Show quick actions only when the authenticated user has the corresponding existing permission; Reception & check-in and Attendance activity are separate dashboard widgets, never quick actions.
- Keep the check-in registration widget independently positioned at the top by default; attendance activity has its own visibility and ordering preference so it can be moved lower without moving registration.
- Allow each user who has dashboard customization access to show or hide each quick action they are permitted to use; save these preferences per user in the current browser.
- Keep all navigation on the shared React shell and preserve `/admin/` as the legacy fallback.
- Auto-collapse the desktop sidebar to navigation-item icons when idle; expand it on pointer hover or keyboard focus, and reveal it on touch interaction. Collapsed navigation hides group headings and group icons while retaining each permitted destination icon.

## Non-goals

- No new backend endpoint, database model, migration, ledger operation, financial write, or access decision.
- No AI-generated summary or recommendation.
- No invented KPIs, sample figures, or client-side financial calculations.
- No route cutover, legacy retirement, merge, or deployment.

## Acceptance

- [ ] Dashboard summary request is GET-only and includes the currently selected branch.
- [ ] KPI values and currency amounts match the server response exactly.
- [ ] A user without `report.view` triggers no report-summary request.
- [ ] Quick actions are limited to existing permissions and never include Reception & Attendance.
- [ ] An authorized user can independently show or hide each permitted quick action; choices persist per user and cannot grant permissions.
- [ ] Check-in registration and attendance activity are separate widgets with independent visibility and ordering; moving attendance activity does not move check-in registration.
- [ ] Branch changes cannot allow an older response to overwrite the current branch's dashboard.
- [ ] Responsive smoke coverage at 320, 390, 768, 1024 and 1440 CSS pixels shows no document/body horizontal overflow.
- [ ] Frontend typecheck, unit tests, production build, backend checks and complete Playwright suite pass.
- [ ] Existing `/admin/` route and runtime remain unchanged.
- [ ] Desktop sidebar collapses to destination icons when idle and expands on hover/focus; collapsed mode does not show group-heading icons.

## Implementation

- `frontend/src/features/dashboard/DashboardPage.tsx`
- `frontend/src/App.tsx`
- `test/ui/dashboard-overview.spec.cjs`

The dashboard is an overview, not a replacement for the detailed Reports workspace. Reports remain the source for date-range and multi-currency drill-down.
