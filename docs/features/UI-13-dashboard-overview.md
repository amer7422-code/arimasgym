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
- Render the dashboard's existing branch-scoped attendance history as a compact RTL/LTR activity timeline (time, server-returned outcome, method and denied reason); preserve the existing paginated API, `checkin.history.read` gate and loading/error/empty states.
- Allow each user who has dashboard customization access to show or hide each quick action they are permitted to use; save these preferences per user in the current browser.
- DASH-DND-01 (owner, 2026-12-22): the six-dot drag handles show only while the "تخصيص الداشبورد" panel is open. Dragging a handle (mouse, finger or pen, via pointer events) reorders the dashboard sections, and a handle on each quick-action card reorders the cards; a focused handle also moves its item with the arrow keys (left means later in RTL). The old up/down arrow buttons are removed. Quick-action order is saved per user in this browser under `arimas.dashboard.quick-actions-order.v1.<userId>`; "استعادة الإجراءات الافتراضية" resets both the order and the visibility.
- DASH-DND-01: the Services and Bookings cards are quick actions of the same size as the others, with no arrow; their figures move to the card's footer line (active services; today and upcoming bookings). They still show only while services are on, the owner shows that card in Settings > الخدمات والحجوزات, and the account may open its page; each user can also hide or reorder them like any other quick action.
- Render all dashboard quick-action cards with the same shared card shell and visual treatment as the owner-approved Services and Bookings cards; the shared component is also used by Services and Bookings so future cards inherit the same design.
- DASH-LOOK-01 (owner, 2026-12-24: "انا اقصد جعل التصميم احالي مثل تصميم الصورة"): the dashboard takes the look of the owner's reference picture. From the top: a revenue card (today, this month against the same days of last month, one bar per day), the overdue-instalments bar as a coloured strip with a review button, four coloured buttons (add a member, new subscription, record a check-in, record a payment), cards with a large number and chips, and a notifications panel beside the cards on wide screens and under them on phones. Chips and labels wrap; none is cut off. The picture's lion is not used: the panel shows the club's own logo, or the bell.
- DASH-LOOK-01: the revenue card reads `GET /reports/revenue-glance` (`report.view` in that branch); the card numbers read `GET /dashboard-cards`, where each group is null without the permission of the screen it opens. Both are read-only and add no table. The notifications panel shows what the bell already read, for the active branch, so the notification rules are unchanged.
- DASH-LOOK-01: the whole club can hide each part in Settings > عام > تخصيص لوحة التحكم (`role.manage`, the `dashboard` entry of the screen-layouts registry); each user who may customize can also hide or move the revenue card, the coloured buttons and the notifications panel for themselves. A stored layout that is still the old default moves to the new default; an order somebody chose is kept.
- DASH-LOOK-02 (owner, 2026-12-24: "زجاج أبيض وألوان زاهية"): in the liquid glass colour style the dashboard shows white glass cards over a coloured background, with vivid icons, buttons and bars of equal strength (`dashboardBright.css`). The club can turn it off with "الألوان الزاهية" in Settings > عام > تخصيص لوحة التحكم; the other colour styles are unchanged. White drawings and large button words keep 3:1 contrast, smaller words 4.5:1. Since APPLE-01 (see `APPLE-01-system-design-layer.md`) it follows Apple's guidance: one filled button (add a member) and three quiet ones, a plain white panel head, figures on a grouped grey, a flat red overdue bar, and hairline edges with no shadow.
- Keep all navigation on the shared React shell and preserve `/admin/` as the legacy fallback.
- Keep the desktop sidebar compact at rest and expand it on pointer hover or keyboard focus; a per-user pin preference can keep it expanded across reloads. The pin control replaces the redundant manual collapse/expand toggle. Mobile navigation remains a full-width drawer and never inherits desktop compact styling.
- Preserve the sidebar's vertical geometry while it expands: fixed-height brand row, fixed workspace-label slot, unchanged navigation row heights and a constant main-content gutter. Expansion changes width only, overlays the content area, and must not move the item under the pointer.
- Open the dashboard with a full-width welcome card (owner-approved design, 2026-12-13). It keeps the greeting as the page heading, shows the active branch, the branch-local date and the existing customize toggle, and rotates nine owner-written messages, each with its own animated illustration. It uses the project font stack and only the identity palette; the accent follows the user's functional accent mode. Rotation pauses on hover, on keyboard focus, while the tab is hidden and on the pause button, and starts paused when the device asks for reduced motion. No inline style attributes, so the strict CSP is unchanged.

## Non-goals

- No database model, migration, ledger operation, financial write, or access decision. (Since DASH-LOOK-01 there are two read-only endpoints.)
- No AI-generated summary or recommendation.
- No invented KPIs, sample figures, or client-side financial calculations.
- No route cutover, legacy retirement, merge, or deployment.

## Acceptance

- [ ] Dashboard summary request is GET-only and includes the currently selected branch.
- [ ] KPI values and currency amounts match the server response exactly; the browser only scales the daily bars.
- [ ] A user without `report.view` triggers no report-summary request.
- [ ] Quick actions are limited to existing permissions and never include Reception & Attendance.
- [ ] An authorized user can independently show or hide each permitted quick action; choices persist per user and cannot grant permissions.
- [ ] Every quick-action card uses the shared Services/Bookings card shell (top accent, section icon tile, rounded surface, spacing, typography, footer divider, hover/focus states); Services and Bookings use the same shared shell.
- [ ] Check-in registration and attendance activity are separate widgets with independent visibility and ordering; moving attendance activity does not move check-in registration.
- [ ] Branch changes cannot allow an older response to overwrite the current branch's dashboard.
- [ ] Responsive smoke coverage at 320, 390, 768, 1024 and 1440 CSS pixels shows no document/body horizontal overflow.
- [ ] Frontend typecheck, unit tests, production build, backend checks and complete Playwright suite pass.
- [ ] Existing `/admin/` route and runtime remain unchanged.
- [ ] Desktop sidebar is compact at rest, expands on hover/focus, and supports a per-user persistent pin preference.
- [ ] Sidebar expansion changes width only; brand, workspace label, group rows and navigation targets retain their vertical positions.
- [ ] Mobile drawer keeps its full layout and close control in the same position regardless of desktop hover/pin state.
- [ ] The welcome card keeps the greeting heading, switches messages from its indicators, can be paused and resumed, and adds no document/body horizontal overflow at the responsive smoke widths.

## Implementation

- `frontend/src/features/dashboard/DashboardPage.tsx`
- `frontend/src/features/dashboard/DashboardActionCard.tsx` (shared shell for quick actions, services and bookings)
- `frontend/src/features/dashboard/DashboardActionCard.test.tsx`
- `frontend/src/features/dashboard/WelcomeHero.tsx` and `WelcomeScenes.tsx` (welcome card and its illustrations; styles at the end of `frontend/src/styles.css`)
- `frontend/src/features/dashboard/RevenueGlanceCard.tsx`, `DashboardShortcuts.tsx`, `DashboardAlertsPanel.tsx`, `useDashboardCards.ts`, `dashboardPreferences.ts` and `dashboardLook.css` (DASH-LOOK-01)
- `src/reports/dashboard-look.service.ts` and `dashboard-look.rules.ts` (DASH-LOOK-01)
- `test/dashboard-look.e2e-spec.ts`
- `frontend/src/App.tsx`
- `test/ui/dashboard-overview.spec.cjs`

The dashboard is an overview, not a replacement for the detailed Reports workspace. Reports remain the source for date-range and multi-currency drill-down.
