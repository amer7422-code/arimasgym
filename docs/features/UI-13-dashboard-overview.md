# UI-13 — Role-aware Dashboard Overview

**Status:** Merged into main in the UI release recorded by PR #118 (standalone PR #115 superseded). Canonical staff route is `/admin/` after PR #119.  
**Target:** Canonical React dashboard at `/admin/`; `/admin-v2/` is a compatibility redirect.  
**Baseline:** Current mainline after PR #119 (audited 2026-12-09).

## Scope

Replace the React home placeholder with a real role-aware operational overview.

- Show the authenticated staff member and selected branch.
- Read the current-day branch summary from the existing `GET /reports/summary` API.
- Display only server-derived allowed/denied check-ins, new members, new subscriptions, revenue and net collections.
- Preserve currency separation; amounts are rendered as returned by the API and never combined in the browser.
- Gate KPI retrieval and display by `report.view`; users without this permission see no KPI request or financial/operational totals.
- Show quick actions only when the authenticated user has the corresponding existing permission.
- Keep all navigation on the shared React shell; the React console is canonical at `/admin/`.

## Non-goals

- No new backend endpoint, database model, migration, ledger operation, financial write, or access decision.
- No AI-generated summary or recommendation.
- No invented KPIs, sample figures, or client-side financial calculations.
- No additional route cutover or legacy retirement is part of UI-13; the later PR #119 performed the canonical route cutover.

## Acceptance

- [x] Dashboard summary request is GET-only and includes the currently selected branch (Playwright coverage).
- [x] KPI values and currency amounts match the server response exactly (component and Playwright coverage).
- [x] A user without `report.view` triggers no report-summary request (Playwright coverage).
- [x] Quick actions are limited to existing permissions (Playwright coverage).
- [x] Branch changes cannot allow an older response to overwrite the current branch's dashboard (request-version guard).
- [x] Responsive smoke coverage at 320, 390, 768, 1024 and 1440 CSS pixels shows no document/body horizontal overflow.
- [x] Frontend typecheck, unit tests, production build, backend checks and dashboard Playwright suite passed in the verified CI pipeline.
- [x] UI-13 itself did not change backend contracts; the later PR #119 made React canonical at `/admin/`.

## Implementation

- `frontend/src/features/dashboard/DashboardPage.tsx`
- `frontend/src/App.tsx`
- `test/ui/dashboard-overview.spec.cjs`

The dashboard is an overview, not a replacement for the detailed Reports workspace. Reports remain the source for date-range and multi-currency drill-down.
