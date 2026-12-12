# ARIMAS GYM — UI-002 Dashboard Information Architecture

**Document ID:** UI-002  
**Date:** 2026-12-07  
**Current audit baseline:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c` (2026-12-09; see `UI-00-CURRENT-STATE-AUDIT-2026-12-09.md`). The pre-cutover baseline is identified in Section 2 as historical.  
**Status:** Domain-oriented architecture remains the approved target. The React console became canonical at `/admin/` when PR #119 merged on 2026-12-08; `/admin-v2/` is now a compatibility redirect. This document's earlier pre-cutover baseline and migration steps are historical unless explicitly updated below.  
**Scope:** Staff/admin web dashboard for one organization with multiple branches.  
**Companions:** DASHBOARD-SCREEN-MAP.md, ADMIN-ACTION-CATALOG.md, MASTER-FEATURE-CATALOG.md, RBAC-PERMISSION-MATRIX.md, FRONTEND-DESIGN-SYSTEM.md, UI-001-ADMIN-CONSOLE-AUDIT.md.

> This document separates verified current behavior from target navigation and future capabilities. A proposed menu item is not evidence that its backend, API, permission, workflow, or UI exists.

## 1. Executive decision

Adopt a domain-oriented dashboard organized around the work employees perform, not around database tables or controller names.

The target experience follows:

**ARIMAS Core → Business Domains → Modules → Screens → User Tasks → Actions**

The dashboard must remain one coherent application over the existing NestJS API. The frontend must not duplicate business rules, money calculations, membership state, branch authorization, or access decisions.

The React + TypeScript + Vite + Tailwind migration has since been cut over: React is canonical at `/admin/`, while `/admin-v2/` redirects to it (PR #119). The legacy plain-JavaScript console was removed after owner authorization. Preserve the existing feature, role, branch, security, accessibility, responsive, browser and rollback gates for all subsequent changes.

## 1.1 Current delivery status — 2026-12-09

The post-cutover mainline is materially newer than the historical baseline below:

- PR #119 merged on 2026-12-08: React is now the canonical staff console at `/admin/`; `/admin-v2/` redirects to `/admin/`; the legacy plain-JavaScript source was removed.
- The current `frontend/src/App.tsx` composes the dashboard overview, Reception, Members, Leads, Cash, Invoices, Audit, Reports, Import and Administration feature workspaces.
- UI-13 dashboard overview and UI-14 member activity timeline were marked superseded into the merged UI release (PR #118); their standalone feature docs must not continue to say pending.
- PR #141 has merged grouped, collapsible domain navigation and a collapsible desktop sidebar, with the tablet drawer retained. PR #142 adds URL-addressable workspaces, browser history and permission-aware fallback; it remains open and review-ready after CI #802 passed. PR #143 adds shared UI primitives; it remains open and review-ready after CI #807 passed.
- PR #138 (NOT-001A) and PR #139 (NOT-001B) remain open Drafts; the notification schema/API is not part of current main and there is no inbox UI in the current shell.
- Classes/scheduling, training/PT, retail/POS/inventory, HR, global search and production AI remain planned unless independently proven by current backend/API/UI evidence.

## 2. Historical verified baseline (pre-React cutover)

### 2.1 Repository and runtime at the historical baseline

- Repository: amer7422-code/arimasgym.
- Default branch: main.
- Audited commit: 0d97762c82b267ed5856670967ef17124a99d8d9.
- At this historical baseline, the staff UI was admin/index.html, admin/app.js, admin/styles.css.
- At this historical baseline, the UI was plain browser JavaScript, same-origin with the NestJS API.
- At this historical baseline, main did not contain a React/Vite frontend workspace.
- At this historical baseline, the current UI was Arabic RTL.
- Branch selection is part of the current application state; available tabs are filtered using the authenticated staff context and selected-branch permissions.
- The current app chooses the first permitted tab as its landing view. There is no dedicated owner/manager overview dashboard screen in the current tab registry.

### 2.2 Historical navigation and screens before React cutover

The current TABS registry in admin/app.js defines nine top-level tabs:

| Current tab | Current permission gate | Current screen/function | Current state |
|---|---|---|---|
| Reception | checkin.record | renderReception | Implemented |
| Members | member.read | renderMembers | Implemented for current API surface |
| Leads | lead.manage | renderLeads | Implemented |
| Cash & payments | payment.collect | renderCash | Implemented |
| Invoices | invoice.read | renderInvoices | Read/detail/print; issue workflows unavailable |
| Audit log | audit.read | renderAuditLogs | Read-only, implemented |
| Reports | report.view | renderReports | Summary, expiring, debtors and trial balance |
| Import | import.run | renderImport | CSV dry-run and commit |
| Administration | staff.manage, with branch.manage/plan.manage exceptions | renderAdmin | Partial; branches, branch schedule/closures, plans/branch prices, staff |

Additional verified details:
- Branch hours and closure editing are rendered inside Administration through renderBranchSchedule.
- Plan management and per-branch plan pricing are rendered inside Administration.
- Staff management, assignments, activation and temporary-password reset are rendered inside Administration.
- Member detail includes member identity, subscriptions and financial context/actions as supported by the existing API.
- Subscription sale, freeze, unfreeze, cancellation and payment collection are available through current member workflows; there is not a separate full subscription-management workspace in the current tab registry.
- The current Reports view contains the trial-balance capability; it is not a separate top-level tab.
- The existing screen and action catalogs are more detailed than this summary and remain the source for individual current controls and endpoint mappings.

### 2.3 Historical CI evidence

GitHub Actions run 47862772816 for the audited main commit completed with conclusion success. This confirms that run's configured CI checks passed; it does not prove production deployment health or exhaustive user acceptance.

### 2.4 Known limitations at the historical baseline

1. No dedicated role-aware home dashboard; first permitted tab is used.
2. Navigation is a flat tab strip, not a grouped/collapsible domain sidebar.
3. Current frontend is a single large browser JavaScript file with screen functions in one closure.
4. There is no React/Vite runtime in main.
5. Current interface is Arabic RTL; complete English LTR localization is not implemented.
6. Systematic responsive/mobile viewport, accessibility, keyboard, reduced-motion and per-form validation coverage remains incomplete.
7. No production member Flutter app or staff Flutter app is present in the repository tree.
8. Scheduling/classes, PT, POS, stock/procurement, HR/payroll, device management and production AI workflows are not implemented as complete dashboard domains.
9. Invoice read/detail/print exists, but manual invoice issue and credit-note issue are not available because approved backend write contracts are not present.
10. The existing docs/DASHBOARD-SCREEN-MAP.md and docs/UI-001-ADMIN-CONSOLE-AUDIT.md contain older baseline references. Reconcile their evidence and baseline metadata before treating them as a current acceptance record.

## 3. Target navigation tree

The following is the proposed target information architecture. Labels and grouping may be refined during screen design, but domain ownership and status distinctions must remain.

### 3.1 Home and workspace

- Home / Overview — target new landing page.
  - Owner overview: cross-branch summary, only where owner scope permits.
  - Branch manager overview: selected branch summary.
  - Staff workspace: role-specific shortcuts and assigned tasks.
  - Operational alerts: only from authoritative backend records.
  - Recent activity: permission-filtered and branch-scoped.
- Global search — target capability; search must return only records the user may access.
- Notifications and task inbox — planned; no delivery/task engine is implied by this menu proposal.

A first version of Home may compose existing authorized report endpoints. It must not invent aggregate totals, silently combine currencies, or expose cross-branch figures to branch-limited staff. If the existing report contract cannot provide a correct KPI, omit that KPI until a reviewed backend contract exists.

### 3.2 Front desk and access

- Reception / Check-in — current.
- Attendance history — current capability within reception.
- Access decision details — current response, limited to what the caller is authorized to see.
- Live occupancy — planned; requires reliable entry/exit semantics and stale-session handling.
- Kiosk / scanner management — planned; device integration is not present.

### 3.3 Members and CRM

- Members list — current.
- Member profile — current.
  - Overview and identity.
  - Subscriptions and entitlements.
  - Payments, invoices and statement.
  - Attendance / visit history.
  - Notes, tags and documents — future, only after privacy and data-retention design.
- Leads and follow-ups — current.
- Member acquisition / self-registration — planned.
- Retention and churn workspace — planned analytics, not an operational adverse decision engine.

### 3.4 Memberships and products

- Plans and pricing — current, currently inside Administration.
  - Global plan.
  - Branch-specific plan.
  - Per-branch prices for global plans.
  - Activation state and allowed branches.
- Subscription operations — current actions are embedded in member workflows.
  - Sell / renew.
  - Freeze / unfreeze.
  - Cancel with reason.
  - Entitlement state.
- Subscription register and lifecycle workspace — target navigation improvement; do not create duplicate records or a second source of truth.
- Trial/day passes, recurring billing, promotions, vouchers and proration — planned/candidate/decision-gated features; do not expose as working screens until approved and implemented.

### 3.5 Finance

- Cash sessions and cash reconciliation — current.
- Payments and receipts — current.
- Payment detail, refund, allocation and allocation reversal — current according to the action catalog.
- Invoices — current read/detail/print.
- Invoice issuance and credit-note issuance — unavailable until backend contracts and financial rules are approved.
- Trial balance — current, inside Reports.
- Expenses, bank reconciliation, tax/e-invoicing, revenue recognition policy changes — planned or decision-gated; not part of the current operational UI.

### 3.6 Scheduling and training

- Class calendar, capacity and bookings — planned.
- Waitlists and cancellation rules — planned.
- Trainer profiles and PT appointments — planned.
- Rooms, zones and resources — planned/specification work exists outside main; not a current dashboard capability.
- Workout programs, assessments, body measurements and nutrition — planned/decision-gated; sensitive wellness data requires a separate privacy and permission review.

### 3.7 Commerce and inventory

- Product catalogue — planned.
- POS — planned.
- Stock by branch and stock movements — planned.
- Suppliers and purchase orders — planned.
- Café / retail sales — candidate.
- These screens must not be built as visual-only placeholders. POS and inventory require reviewed integration with invoices, payments, cash sessions, ledger posting, stock movement and audit.

### 3.8 People and operations

- Staff directory and staff profiles — current under Administration.
- Role/branch assignments — current under Administration.
- Branch administration — current under Administration.
- Branch hours and closures — current under Administration.
- Equipment register and maintenance — planned.
- Employee attendance, shifts, leave, payroll and commissions — planned.
- Opening/closing and cleaning checklists — candidate.

### 3.9 Reports and intelligence

- Summary — current.
- Expiring subscriptions — current.
- Debtors — current.
- Trial balance — current.
- Owner multi-branch comparison — target only after scope/currency-safe reporting contract is confirmed.
- Retention, churn, occupancy, sales funnel and trainer performance — planned.
- Exports and scheduled delivery — partial/planned; permission, audit, currency and privacy requirements apply.

### 3.10 System administration

- Staff and assignments — current.
- Branches — current.
- Plans — current.
- Audit log — current, read-only.
- Import — current, CSV.
- Integrations and devices — planned.
- Security/session controls and custom roles — planned or partial according to the feature catalog.
- Module activation / feature switches — planned; no disabled module should be presented as operational merely because it appears in the target tree.

### 3.11 AI workspace

- Management Assistant — planned, read-only first.
- Contextual assistant — planned, embedded in authorized screens.
- Explanations and report summaries — planned, grounded in server-provided aggregates.
- Forecasting and recommendations — later, only after data quality and evaluation gates.
- Action execution — not in the initial AI release.

AI must not directly access SQL/database credentials or decide payments, balances, journal entries, prices, entitlements, access, RBAC, or branch scope. The server derives actor and scope from the authenticated session. AI outage must not affect core gym operations.

## 4. Current-to-target navigation mapping

| Current location | Target group | Target location | Migration approach |
|---|---|---|---|
| Reception tab | Front desk and access | Reception | Preserve existing workflow and API |
| Members tab | Members and CRM | Members | Preserve member list/profile and action contracts |
| Leads tab | Members and CRM | Leads | Preserve current lead workflow |
| Cash tab | Finance | Cash sessions / Payments | Split navigation labels only after confirming screen boundaries; do not duplicate state |
| Invoices tab | Finance | Invoices | Preserve read/detail/print; do not add unsupported issue actions |
| Audit tab | System administration | Audit log | Preserve read-only behavior and scope |
| Reports tab | Reports and intelligence | Reports | Keep current reports; trial balance can be a report sub-route |
| Import tab | System administration / Data tools | Import | Keep CSV workflow and permission |
| Admin tab | System administration + Memberships | Branches, Plans, Staff | Split into routes/pages only as part of a tested UI migration; keep API ownership unchanged |

The navigation change is presentational and routing-level. It must not change the underlying resource ownership, business services, or API authorization.

## 5. Role-aware workspaces

Role names and permission assignments remain backend-owned. The frontend may compose workspaces but may not invent permissions or broaden access.

| Role | Suggested default workspace | Visible capabilities follow |
|---|---|---|
| OWNER | Organization overview | Actual OWNER/branch permissions returned by the server |
| BRANCH_MANAGER | Selected-branch operations | Branch-scoped staff, members, leads, plans where authorized, cash, reports and audit |
| RECEPTIONIST | Front desk | Reception, member lookup/edit where allowed, leads, subscription sale/freeze where allowed, payment collection and cash session where allowed |
| ACCOUNTANT | Finance workspace | Payments/refunds, invoices, allocations, cash sessions, reports and audit according to current permission matrix |
| TRAINER | Training workspace (future) | Only trainer capabilities after trainer domain and permissions exist; current member read permission does not imply a trainer portal |
| KIOSK | Focused check-in | Check-in only; no general dashboard navigation |

The frontend should use the actual branchPermissions returned by /auth/me and the authorized branch list returned by the API. Never infer an all-branch role from a missing selected branch. Branch selection must be explicit and server-enforced.

## 6. Standard screen anatomy

Use a consistent page structure where appropriate:

1. Breadcrumb / page title / concise description.
2. Explicit branch context and date/time context when relevant.
3. Page-level actions filtered by permissions.
4. KPI strip only when backed by a correct server contract.
5. Search, filters, sorting and server-side pagination.
6. Main content: table, cards, calendar or focused operational workspace.
7. Detail panel/page with related records.
8. Activity timeline when an auditable event history exists.
9. Loading, empty, error, retry, forbidden and partial-data states.
10. Confirmation and result feedback for consequential actions.

Do not force every screen to contain KPI cards, tables and charts. Use the smallest structure that matches the task.

## 7. Shared design-system requirements

Use FRONTEND-DESIGN-SYSTEM.md as the visual/technical direction, subject to reconciliation with this baseline.

Required shared components:
- AppShell, Sidebar, Topbar, BranchSwitcher and Breadcrumbs.
- PageHeader and PageActions.
- Button, IconButton, Input, Select, DateRange, Dialog and ConfirmDialog.
- DataTable with server pagination/filter/sort.
- StatsCard and MoneyValue with explicit currency.
- StatusBadge with text/icon as well as color.
- LoadingState, Skeleton, EmptyState, ErrorState and RetryAction.
- FormField with accessible label/help/error association.
- PermissionGate for visibility only, never as a security boundary.
- ActivityTimeline and RelatedRecords.
- SearchCommand / GlobalSearch only after permission-safe search contracts exist.

Visual direction:
- Premium, calm, readable operations UI; strong hierarchy and high contrast.
- Use the approved ARIMAS brand palette; do not introduce an unrelated theme.
- Use semantic success/warning/danger/information tokens.
- Keep gradients, glass and clay effects restrained and never at the expense of readability.
- Arabic RTL is default; English LTR is a supported target, not a current completed capability.
- Use CSS logical properties and locale-aware date/number/currency formatting.
- Keep identifiers, phone numbers, email, timestamps and monetary values directionally readable.
- Respect reduced motion and avoid animations in consequential financial/check-in interactions.
- Responsive behavior must be deliberate for desktop, tablet and mobile; no hover-only actions.

## 8. Frontend architecture and migration boundary

Target source structure (subject to detailed F0 design):

frontend/
  src/
    app/
    api/
    auth/
    components/
      ui/
      layout/
    features/
      dashboard/
      reception/
      members/
      leads/
      subscriptions/
      finance/
      reports/
      administration/
      audit/
      imports/
    i18n/
    styles/
    test/

Rules:
- React app is a presentation/client layer; NestJS remains authoritative.
- Centralize API client, session handling, error mapping and idempotency headers.
- Do not move access tokens to URLs, logs, analytics or persistent browser storage.
- Do not expose secrets or privileged keys through Vite environment variables.
- Do not render untrusted API text as HTML.
- No API endpoint may be invented solely to satisfy a screen.
- Do not add a second copy of member, subscription, payment or branch state as a separate source of truth.
- Historical migration instruction superseded by PR #119: React is now canonical at `/admin/`; `/admin-v2/` redirects to it.
- Do not perform route cutover until feature parity and rollback acceptance.

## 9. Delivery sequence

| Work ID | Scope | Main outputs | Exit criteria |
|---|---|---|---|
| UI-00 | Current-state audit | This baseline and evidence map | Main paths, screens, permissions, docs and known gaps recorded |
| UI-01 | Information architecture approval | Navigation tree, role workspaces, current-to-target mapping | Owner accepts labels/grouping and scope |
| UI-02 | Design system reconciliation | Tokens, RTL/LTR, component contracts and responsive rules | No conflict with existing design-system decision |
| UI-03 | React foundation | frontend package, Vite, TS, Tailwind, test setup | Merged; React is served at canonical `/admin/` after PR #119 |
| UI-04 | App shell | Auth adapter, sidebar, topbar, branch switcher, route permission visibility | Branch and permission regression tests pass |
| UI-05 | Home dashboard | Role-aware overview using existing report contracts only | Currency and branch-scope correctness verified |
| UI-06 | Core experience migration | Reception, members, leads, subscriptions | Browser and API regression parity |
| UI-07 | Finance migration | Cash, payments, invoices and report finance views | Financial invariants and idempotency tests pass |
| UI-08 | Administration and data tools | Branches, plans, staff, audit and import | RBAC, branch-scope and destructive-action tests pass |
| UI-09 | Planned domains | Scheduling, POS, inventory, HR, devices only after their own feature gates | Each domain follows full feature lifecycle |
| UI-10 | AI experience | Read-only management/context assistant | Evaluation, privacy, scope, safety and cost gates pass |
| UI-11 | Hardening and cutover | RTL/LTR, accessibility, responsive, performance, rollback | Owner acceptance; no legacy route removal before gate |

This sequence is dependency-aware, not a commitment to build all planned domains in one release.

## 10. Required acceptance and regression gates

### Functional
- Login, logout, refresh, forced password change and session revocation remain correct.
- Every current action remains available to the same authorized users after migration.
- Branch switching refreshes every branch-scoped view.
- Search, filters, pagination and detail links preserve query/scope correctly.
- No visual success is shown before the API confirms the operation.
- Duplicate submissions remain prevented for consequential operations.
- All existing current actions remain mapped to the existing action catalog.

### Authorization and data isolation
- UI visibility uses /auth/me and actual branchPermissions.
- Backend remains the authorization boundary.
- Negative cross-branch tests cover list, detail, mutation, exports and related records.
- Changing the selected branch cannot widen server permissions.
- KIOSK remains limited to check-in.
- Audit remains read-only in the UI.

### Financial
- No browser-side journal posting or balance calculation.
- All displayed amounts include currency.
- No cross-currency sum without a reviewed conversion contract.
- Refund, allocation and reversal use existing server operations and idempotency.
- Invoice print remains a read-only representation of immutable source data.
- No unsupported invoice/credit-note issue buttons.

### UX and accessibility
- Arabic RTL and English LTR screenshots and interaction tests.
- Desktop, tablet and mobile layouts.
- Keyboard navigation, visible focus, labels, semantic tables and dialogs.
- Contrast, zoom/reflow and reduced-motion checks.
- Loading, empty, retry, forbidden and server-error states.
- Responsive tables have an intentional mobile alternative.

### Delivery and rollback
- Typecheck, lint, build, unit, API/E2E and Playwright browser tests pass.
- Existing /admin/ remains deployable and available until explicit cutover acceptance.
- New frontend output cannot delete or overwrite legacy admin assets.
- Rollback path is documented and rehearsed before default-route cutover.
- No merge or production deployment without owner approval.

## 11. Existing work and branch reconciliation

The audit found existing dashboard documentation and frontend work on branches. They must not be blindly merged or cherry-picked:

- docs/DASHBOARD-SCREEN-MAP.md and docs/ADMIN-ACTION-CATALOG.md already document current screens and actions; their content is useful, but their baseline headers are older than the audited main commit.
- docs/FRONTEND-DESIGN-SYSTEM.md records the original isolated React migration plan; its route/legacy-fallback statements are superseded by the PR #119 cutover and should be read with the 2026-12-09 current-state addendum.
- execution/frontend-react-foundation-2026-12-05 is 58 commits ahead and 176 behind main, with changes beyond frontend foundation including backend and documentation changes. Do not merge or cherry-pick it as a unit.
- execution/ui-001-admin-console-2026-12-05 is 10 commits ahead and 160 behind main. Reconcile individual changes only if still missing and independently verified.
- docs/ui-001-retry-coverage-reconciliation-2026-12-07 is 2 commits ahead and 10 behind main. Its changes touch existing screen-map/backlog docs; reconcile against current main before reuse.
- docs/feature-lifecycle is 2 commits ahead and aligned with main at audit time, but its lifecycle proposal is in open PR #87 and is not merged into main.
- docs/feature-tree-2026-12-07 is 14 commits ahead and 2 behind main, and its feature tree is in open stacked PR #84. Do not treat its full tree as merged/current-main evidence.
- Open PR #82 is a broader architecture documentation proposal. Its base/head relationship and current content must be reconciled before using it as an authority.
- Open PR #88 is a specification-only F-54 branch resource proposal based on the feature-lifecycle branch; it is not a delivered dashboard feature.

This document is intentionally additive and does not alter current screen/action catalogs or any runtime code.

## 12. Owner-approved decisions — 2026-12-07

The owner approved the domain-oriented top-level navigation tree and the following branch-context policy:

1. Do not carry forward old frontend components, libraries, branch work or screen patterns merely because they exist. Reuse only items that pass current code, security, accessibility, maintainability and acceptance review.
2. Do not delete the currently deployed /admin/ console or its active business workflows before the replacement reaches feature parity, passes regression/security/browser acceptance, and has a verified rollback. Obsolete branches and duplicate experimental implementations are not merge inputs; delete repository artifacts only after checking references, CI/deploy usage, open PR dependencies and production routing.
3. Branch selection occurs in the sign-in experience after credentials are authenticated and the server returns the caller's authorized branch list. Do not expose branch lists publicly before authentication.
4. Non-owner staff select one authorized branch before entering the dashboard. That branch remains fixed for the session; the selector is not available inside the dashboard. They may choose again on the next login.
5. OWNER may change the selected branch inside the dashboard. The owner selector must use only branches returned by the authenticated API.
6. On reload/session restoration, retain the session's selected branch. Clear it on logout/session invalidation. Do not persist branch choice as a cross-session local preference.
7. Branch selection is a UI context, not an authorization grant. The server must continue deriving actor identity and validating branch scope and resource permissions on every API operation. Hiding a selector is not a security control.
8. When a branch is changed by OWNER, every branch-scoped screen, query, action, permission-derived navigation item and cached result must be refreshed or invalidated before further interaction.
9. If the account has no available active branch, only a caller with the existing server-authorized branch-management capability may enter the appropriate branch setup workflow; all other users receive a clear no-branch state.
10. Forced password change remains ahead of branch selection and dashboard access.

The approved navigation labels and grouping in Section 3 are the target. Reception/KIOSK may use a focused landing route where the authenticated role and device mode require it; this does not create a separate application or broaden permissions.

### Remaining design defaults

These details do not block the information architecture and will be resolved during the relevant screen design:
- Home is the default for OWNER and BRANCH_MANAGER; reception/KIOSK roles may land directly in Reception when the server-authorized workspace requires it.
- OWNER overview defaults to a consolidated view only where the backend supplies correctly scoped, currency-safe aggregates; otherwise it opens on the selected branch.
- Finance is one grouped navigation domain with separate Cash, Payments and Invoices destinations.
- The App Shell, authentication/branch-selection flow, role-aware overview and operational workspaces are now present in the React console. Subsequent UI work should focus on grouped domain navigation, stable URL routes, shared page patterns and verified missing workflows; backend contracts remain authoritative.
- Brand typography and color tokens must be reconciled with approved ARIMAS assets before visual polish.

## 13. Audit and implementation verdict — reconciled 2026-12-09

**UI-00:** Repository/dashboard audit complete for the audited main baseline recorded in docs/UI-00-CURRENT-STATE-AUDIT-2026-12-09.md. This does not mean every target domain is implemented.

**UI-01 / navigation:** Approved core decisions are in effect. PR #141 delivered grouped/collapsible navigation and desktop sidebar collapse; tablet drawer behavior remains. URL-addressable workspaces are in PR #142, open and CI-green but not merged.

**React implementation:** Delivered and canonical at /admin/ after PR #119. /admin-v2/ is a compatibility redirect. The legacy plain-JavaScript console was removed. UI-13 dashboard overview and UI-14 member activity timeline are included in merged UI release PR #118.

**Shared interface primitives:** PR #143 is open and CI-green; do not describe it as merged or deployed.

**Production status:** PR #141 deployment was reported live and the NestJS process started. This is process-start evidence only; a separate HTTP readiness/smoke verification is not claimed.

**Remaining work:** Build on the current modular React console without rebuilding the foundation. Prioritize feature-level acceptance and missing operational workflows only where backend contracts, permissions, branch scope and tests support them. Keep classes/scheduling, training, retail/inventory, HR/payroll, device management, global search, production AI and mobile apps labelled planned or partial until end-to-end evidence exists.
