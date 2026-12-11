# UI-00 — Current Dashboard & Feature Architecture Audit

**Audit date:** 2026-12-09  
**Audited ref:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c` (PR #141 merged; inspected 2026-12-09)  
**Scope:** ARIMAS GYM single-organization, multi-branch staff dashboard and its authoritative backend contracts.  
**Purpose:** Current-state evidence and reconciliation addendum. This is not a claim that every target domain is implemented.

## 1. Executive findings

1. The React + TypeScript + Vite dashboard is now the canonical staff console at `/admin/`. PR #119 merged on 2026-12-08, removed the legacy plain-JavaScript console, and made `/admin-v2/` a compatibility redirect to `/admin/`. Any older document that describes React as a preview or `/admin-v2/` as the final canonical route is stale and must be reconciled.
2. The current React application is a working operational dashboard, not an empty shell. Its root composition is in `frontend/src/App.tsx`; feature screens are separated under `frontend/src/features/`.
3. PR #141 is merged: navigation is now grouped by operational domain, supports collapsible groups and a collapsible desktop sidebar, and retains the tablet navigation drawer. PR #142 adds URL-addressable workspaces with deep links, browser back/forward, reload support and permission-aware fallback; it is CI-green but not yet merged.
4. The current dashboard overview (UI-13) and permission-scoped member activity timeline (UI-14) were included in squash PR #118 and are part of the inspected mainline. The standalone feature docs that still say “isolated branch / pending” are stale.
5. Backend capabilities and UI workspaces are not equivalent. Some domains are implemented only in part; other target domains have no verified API/schema/UI foundation. The target tree must label these honestly.
6. The existing screen map, action catalog, RBAC matrix, feature catalog and integration matrix remain useful references, but their baseline/status statements must be updated against this post-cutover mainline before being treated as release evidence.



## 1.1 Delivery status snapshot — 2026-12-09

- PR #141 (UI-IA-01) is merged to `main` at `d2a983b697b856258085cda7325f71b6ee9ece4c`; Render reported the resulting deployment `live` and the NestJS application started successfully. This confirms service startup, not a separately verified HTTP readiness probe.
- PR #142 (UI-IA-02) remains open and review-ready; CI run #802 passed all 24 checks on head `ddd4375584ae61d5e709418c019c6ae7c01ec969`. It is not merged or deployed.
- PR #143 (UI-DS-01) is Ready for review on head `d687482cf1fcfc3b12f9f18802c376fd3ef06a9f`; CI run #807 passed all 28 steps, including E2E and dashboard browser tests. It remains unmerged and undeployed.
- PR #140 is a documentation-only reconciliation and must be reviewed against the current mainline plus the open #142/#143 state. None of #140, #142 or #143 is merged by this audit update.

## 2. Current runtime and application shell

| Concern | Verified current state | Evidence |
|---|---|---|
| Canonical staff URL | React application at `/admin/` | PR #119; Vite base and server route changes |
| Compatibility URL | `/admin-v2/` redirects to `/admin/` | PR #119 |
| Frontend stack | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React | `frontend/package.json`, `frontend/src/main.tsx` |
| Root composition | AuthProvider → Application → DashboardShell | `frontend/src/App.tsx` |
| Authentication states | Session check, anonymous/login, forced password change, branch selection, authenticated shell | `frontend/src/App.tsx`, `frontend/src/auth/AuthProvider.tsx` |
| Branch context | Branch list and permissions come from authenticated API context; OWNER can switch branch in shell; non-owner selects an authorized branch before entry | `frontend/src/App.tsx`, auth provider, RBAC policy |
| Locale/direction | Arabic RTL default; English LTR switch in shell | `frontend/src/App.tsx`, `frontend/src/styles.css` |
| Navigation | Permission-filtered domain groups with collapsible groups/sidebar; tablet drawer retained | PR #141; `frontend/src/App.tsx` |
| Page switching | Stable hash routes/deep links; browser history and reload; unauthorized/unknown destinations canonicalize to home | PR #142 (open, CI run #802 passed); `frontend/src/App.tsx` |
| Top bar | Current branch context, OWNER branch selector, locale toggle, logout | `frontend/src/App.tsx` |
| Global search / notification bell | Not present in the inspected shell | `frontend/src/App.tsx` |
| Production fallback | Legacy plain-JS console was removed by PR #119; rollback is a code revert to the parent commit, not a parallel legacy route | PR #119 |

**Implication:** Domain grouping and URL-addressable workspace navigation are implemented in merged #141 and review-ready #142 respectively. Remaining shell work should focus on validated usability/accessibility, breadcrumbs and global utilities; do not imply those remaining items are already shipped.


### 2.1 Verified shell behavior and utility gaps

The following details were checked directly against the current `main` frontend source during this reconciliation. They describe the current implementation, not the future target:

| Concern | Verified current behavior | Consequence for follow-on work |
|---|---|---|
| Workspace navigation | `DashboardShell` keeps `activeSection` in React state and switches among the ten current workspaces. The navigation is grouped and permission-filtered. | Do not describe URL-addressable workspaces, deep links, or browser back/forward as merged current behavior; PR #142 remains separate until merged. |
| Global search | No global search field, search overlay, or floating quick-search control exists in `App.tsx`. Member search is inside the Members workspace. | The approved dashboard-only global search and compact in-page quick-search remain future work, not existing functionality. |
| Barcode / QR input | The Reception workspace has an auto-focused input and `parseCheckInInput` accepts a positive member number or a QR token; it submits to `POST /check-ins`. | Keyboard-wedge scanners can populate that focused field while Reception is active. There is no verified application-wide scanner listener or scan action available from every page. Do not claim global barcode scanning. |
| Dashboard attendance | Dashboard overview requests `/reports/summary` and shows summary metrics plus permission-filtered quick-navigation cards. It does not render the live check-in list or an attendance registration control. | The requested attendance list/card below the dashboard metrics remains a UI proposal until implemented against the check-in API and permissions. |
| Notifications and tasks | No notification center, notification bell, task center, or operational task inbox is present in the inspected shell. | Keep these out of the live navigation until the owning backend/API, permission and delivery contracts are ready. |
| Branch context | Non-owner users see the active branch label. OWNER sees a branch selector in the shell. Branch selection for users without an active branch occurs before entering the shell. | UI branch controls remain convenience only; every backend operation must enforce branch scope. |
| Locale and sidebar | Arabic RTL / English LTR switch, collapsible desktop sidebar, grouped navigation and mobile drawer are present. | These are current shell capabilities and should be reused rather than rebuilt in parallel. |

**Source evidence:** `frontend/src/App.tsx`, `frontend/src/features/dashboard/DashboardPage.tsx`, `frontend/src/features/reception/ReceptionPage.tsx`, and `frontend/src/features/reception/parse-check-in.ts` on `main @ d2a983b697b856258085cda7325f71b6ee9ece4c`.

## 3. Current UI workflow inventory

The following are current React workspaces visible in `frontend/src/App.tsx`. Permission codes are enforced by the backend; UI visibility is only a usability layer.

| Current workspace | Feature component | Primary permission gate | Existing API family | Audit status |
|---|---|---|---|---|
| Overview | `features/dashboard/DashboardPage.tsx` | `report.view` for KPIs; each quick action has its own gate | `GET /reports/summary` | Implemented; server-derived KPIs, branch-aware, currency-separated |
| Reception & attendance | `features/reception/ReceptionPage.tsx` | `checkin.record` | `GET/POST /check-ins` | Implemented; access decision remains server-owned |
| Members | `features/members/MembersPage.tsx` | `member.read`; writes additionally require `member.write` | `/members`, member detail/statement, subscription and payment workflows where supported | Implemented workflow slices; preserve canonical Member identity |
| Leads | `features/leads/LeadsPage.tsx` | `lead.manage`; conversion also requires `member.write` | `/leads`, follow-ups, conversion | Implemented |
| Cash & payments | `features/cash/CashPage.tsx` | `cash.session`, `payment.collect`, action-specific refund/allocation permissions | `/cash-sessions`, `/payments`, payment allocations | Implemented; all posting through Finance/Ledger services |
| Invoices | `features/invoices/InvoicesPage.tsx` | `invoice.read` | `GET /invoices`, `GET /invoices/:id` | Read/detail/print; no general staff invoice-issue or credit-note-issue workflow is verified |
| Audit | `features/audit/AuditPage.tsx` | `audit.read` | `GET /audit-logs` | Implemented read-only |
| Reports | `features/reports/ReportsPage.tsx` | `report.view` | `/reports/summary`, `/reports/expiring`, `/reports/debtors`, `/reports/trial-balance` | Implemented current report set; preserve currency separation |
| Import | `features/imports/ImportPage.tsx` | `import.run` | `POST /imports/members` | Implemented dry-run/preview and commit workflow |
| Administration | `features/administration/AdministrationPage.tsx` | `branch.manage`, `plan.manage`, `staff.manage` per action | `/branches`, branch schedule/closures, `/plans`, `/staff` | Implemented subset: branches, schedules/closures, plans/prices, staff/assignments |

### 3.1 Related member activity

UI-14 member activity timeline is included in the merged dashboard delivery recorded by PR #118. Its visibility must remain permission-scoped and it must not turn audit records into mutable member-owned data. Verify the exact component placement and route/action catalog during the next screen-level reconciliation.

### 3.2 Notification status

- Notification-center architecture/readiness is documented, but the current mainline does not yet include the pending NOT-001A schema and NOT-001B inbox API implementation.
- PR #138 (notification persistence) and PR #139 (internal inbox API/consumer) are open Draft PRs; #139 is stacked on #138.
- The current shell has no notification bell/inbox UI.
- FCM and WhatsApp remain deferred. Do not add an active UI entry or claim delivery is operational until schema/API/UI and runtime gates are accepted.

## 4. Backend domain ownership

The inspected `src/domain.modules.ts` registers these NestJS domain modules:

| Backend domain module | Owned controllers/services (high-level) | Current responsibility |
|---|---|---|
| Auth | AuthModule and shared guards | Staff/member authentication, sessions, permission context |
| Org | BranchesController, StaffController; OrgService, BranchScheduleService | Branches, staff assignments, branch hours/closures |
| Members | MembersController, LeadsController; MembersService, LeadsService | Canonical member records, statements, leads/follow-ups/conversion |
| Subscriptions | PlansController, SubscriptionsController; SubscriptionsService | Plans, branch prices, subscription lifecycle |
| Finance | CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController; FinanceService, InvoicesService, LedgerService | Cash, payments, refunds, allocations, invoices and journal posting |
| Attendance | AttendanceController; AttendanceService | Server-side access decisions and check-in |
| MemberApp | MemberAppController; MemberAppService and OTP sender adapter | Member-facing API endpoints; not proof of a delivered Flutter app |
| Reports | ReportsController, AuditLogsController; ReportsService | Reports and audit reads |
| Imports | ImportsController; ImportsService | Member import validation and commit |

**Ownership rules:**
- NestJS services and PostgreSQL are authoritative for business rules, branch scope, membership state, access decisions and financial values.
- `LedgerService` is the only journal-writing path. UI clients must never create journal entries directly.
- Member identity is canonical in the Members domain. Subscriptions, finance, attendance, training and reports must reference that identity; no duplicated member master records.
- A UI page may orchestrate multiple domain reads, but writes must call the owning domain API and preserve its transaction/idempotency rules.
- The application is one organization with multiple branches, not a multi-tenant SaaS product.

## 5. Database capability evidence and gaps

The current Prisma schema includes core identity/organization, membership, finance, attendance, audit and event-delivery persistence. Verified model families include:

- Identity/organization: `Branch`, `User`, `StaffAssignment`, `RefreshToken`, `OtpChallenge`.
- Member/CRM: `Member`, `Lead`, `LeadFollowUp`.
- Membership: `Plan`, `PlanBranch`, `Subscription`, `SubscriptionFreeze`.
- Finance: `LedgerAccount`, `JournalEntry`, `JournalLine`, `CashSession`, `Payment`, `Invoice`, `InvoiceLine`, `CreditNote`, `CreditNoteLine`, `PaymentAllocation`.
- Access/audit: `AccessDecision`, `UsedQrNonce`, `AuditLog`.
- Events: `OutboxEvent`, `ConsumerInbox`.

The existence of a model does not imply that every desired UI operation or complete domain workflow exists. In particular, invoice/credit-note issue screens, stock transactions, class bookings, trainer programs and HR payroll must not be inferred from adjacent models or menu labels.

## 6. Target information architecture — status-aware

The following is the target navigation tree. Only destinations marked **Existing** should be exposed as active operational routes today. **Partial** means the current system supports a narrower workflow than the target label. **Planned** means no complete end-to-end implementation was verified.

| Target domain / module | Capability status | Current evidence / constraint |
|---|---|---|
| Core: identity, sessions, branch context, fixed roles, permissions, audit | Existing | Auth, branch/staff APIs, RBAC and audit |
| Dashboard overview | Existing | UI-13; current-day server summary and permission-gated quick actions |
| Members: profiles, search, edit, transfer, statement | Existing | Members APIs and React workspace |
| CRM: leads and follow-ups | Existing | Leads APIs and React workspace |
| Memberships: plans, branch pricing, sell/freeze/unfreeze/cancel | Existing / Partial UI grouping | APIs exist; actions are surfaced across current administration/member workflows rather than a full independent membership workspace |
| Finance: cash, payments, refunds, allocations | Existing | Finance APIs and React Cash workspace |
| Finance: invoices | Partial | List/detail/print exists; general issue/credit-note UI not verified |
| Access and attendance | Existing | Check-in workflow and server-side access decision |
| Branch and staff administration | Existing subset | Branches, schedules/closures, staff/assignments; fixed roles only |
| Reports and analytics | Existing basic reports | Summary, expiring, debtors, trial balance; predictive analytics not present |
| Notifications / inbox | Planned / in progress | PR #138/#139 open; no current shell inbox UI |
| Classes and scheduling | Planned | No complete class/session/booking API+model+UI verified |
| Training and fitness / PT | Planned | No complete training program, measurement and trainer workflow verified |
| Retail catalogue, POS, stock, warehouses, procurement | Planned | No complete retail/inventory transaction domain verified |
| HR: shifts, payroll, staff attendance | Planned | Staff administration exists; HR lifecycle does not |
| AI intelligence / copilot | Planned | No production AI workflow verified; any first release must be read-only and permission/branch-scoped |
| Global search | Planned | No global search UI/API contract verified |
| Member/staff mobile apps | Planned / partial API | Member APIs exist; no complete Flutter client verified |

## 7. Roles and authorization

The current fixed role vocabulary is:

- `OWNER`
- `BRANCH_MANAGER`
- `RECEPTIONIST`
- `ACCOUNTANT`
- `TRAINER`
- `KIOSK`

There is no verified custom-role editor. Permissions are fixed in `src/common/permissions.ts` and branch scope is enforced separately by authentication guards and service-level resource checks. The canonical permission/action mapping remains `docs/RBAC-PERMISSION-MATRIX.md`; it must be kept synchronized with controller metadata and tests.

Required UI policy:
1. Filter navigation and actions from authenticated permissions for the selected branch.
2. Treat hidden controls as UX only; every API operation still enforces server-side permission and branch/resource scope.
3. Do not show cross-branch data merely because the user can see a branch selector.
4. OWNER branch switching must invalidate/refetch all branch-scoped data; stale responses must never overwrite the active branch.
5. Trainer and kiosk screens must remain narrowly scoped; role names do not imply unimplemented class or training capabilities.

## 8. Gaps between the target tree and current shell

| Gap | Current evidence | Recommended work item |
|---|---|---|
| Grouped domain navigation | Implemented and merged in PR #141: domain groups, collapse behavior, desktop sidebar and tablet drawer | Completed; retain role/permission regression coverage |
| URL-addressable workspaces | Implemented in open, review-ready PR #142; latest-head CI run #802 passed (24/24 checks) | Merge gate remains; not yet part of main |
| Dedicated membership workspace | Subscription actions distributed across member and administration workflows | UI-MEM-01: unify navigation over existing APIs without duplicating state |
| Unified member detail/activity | Member profile and UI-14 timeline exist; verify all related records and permission gates | UI-MEM-02: canonical profile tabs and related-record contracts |
| Notification center | No current UI; schema/API PRs pending | UI-NOT-01: inbox UI only after NOT-001A/B accepted and safely integrated |
| Global search | No verified global search contract | UI-CORE-SEARCH-01: define searchable resources, permissions, branch scope and API first |
| Page-level action/related-record consistency | Shared `PageHeader`, `InlineAlert`, `LoadingState`, `EmptyState` and `Panel` primitives are implemented and adopted incrementally by Leads, Invoices, Reports, Cash and Audit; PR #143 CI #807 passed all 28 steps and the PR is Ready for review | Continue adoption screen-by-screen and retain accessibility/component tests |
| Classes, training, retail, HR | No complete backend capability | Domain discovery/design before any navigation route or screen |
| AI | No production implementation | AI governance/data-scope/evaluation first; read-only initial capability |

## 9. Navigation architecture and remaining target

The grouped, collapsible sidebar is implemented by merged PR #141. PR #142 adds URL-addressable workspace hashes, browser back/forward and reload behavior, plus permission-aware fallback; it remains open and review-ready. The broader destination tree below remains a product target, not a claim that every listed workflow exists:

- **Overview:** Home, daily KPIs, alerts, tasks (only when real task/notification sources exist).
- **Club operations:** Members, Leads, Memberships, Plans & pricing, Sales/registration.
- **Daily operations:** Reception/check-in, Classes & schedule (planned), Trainers (planned), Branch hours.
- **Finance:** Financial overview, Cash sessions, Payments/collections, Invoices, Journal/reports.
- **Retail:** POS, Products, Inventory/warehouses, Purchasing/suppliers (planned).
- **People:** Staff, Roles/assignments, Shifts and HR (partly/planned).
- **Insights:** Reports, analytics, AI assistant (AI planned/read-only gate).
- **System:** Branch settings, Audit, Integrations/devices, account/session.

A destination becomes an active menu route only when it has: (a) an owning backend domain, (b) an API contract, (c) permission and branch/resource policy, (d) complete workflow definition, and (e) acceptance tests. Planned destinations may appear in product planning, not as dead or fabricated operational pages.

## 10. UI-00 audit acceptance and next sequence

UI-00 is not closed merely because this addendum exists. Complete the following evidence work before declaring the audit complete:

1. Reconcile `DASHBOARD-SCREEN-MAP.md`, `ADMIN-ACTION-CATALOG.md`, `RBAC-PERMISSION-MATRIX.md`, `MASTER-FEATURE-CATALOG.md`, `SYSTEM-INTEGRATION-MATRIX.md` and `docs/openapi.json` to the current mainline after PR #119 and the UI feature release.
2. Build a screen-to-component-to-action-to-API-to-permission matrix from the actual `frontend/src/features/*` components and backend controllers/services.
3. Record each action's HTTP method, endpoint, request DTO, response DTO, idempotency requirement, owner domain, branch scope, role/permission and negative tests.
4. Reconcile member profile tabs and UI-14 activity timeline with the canonical Member, Subscription, Payment, Invoice, Attendance and Audit records.
5. Confirm each current workspace's loading, empty, forbidden, validation, conflict, network and retry states.
6. Run/record frontend typecheck, unit/build, backend CI, PostgreSQL integration/E2E and Playwright role/branch/RTL/LTR/viewport checks on the exact audited commit.
7. Keep notification UI blocked until the notification schema/API dependency is merged and independently verified; no worker/provider activation is implied.
8. Keep planned domains out of active navigation until their backend/API/security contracts exist.

### Ordered implementation after UI-00

- UI-IA-01: completed and merged in PR #141 (grouped navigation, collapsible sidebar and tablet drawer).
- UI-IA-02: implemented in open PR #142; latest-head CI #802 passed. Stable URL-addressable hashes, browser history/reload and permission-aware fallback are covered; breadcrumbs remain a separate follow-up if required.
- UI-DS-01: implemented in open PR #143; latest-head CI #807 passed all 28 steps. Incremental adoption and broader design-system/accessibility acceptance remain.
- UI-MEM-01: consolidate membership workflows into a dedicated workspace using existing subscription APIs.
- UI-NOT-01: notification inbox UI after NOT-001A/B integration and security review.
- UI-CORE-SEARCH-01: global search contract and permission/branch-scoped implementation.
- Future domains (classes, training, retail, HR) only after their own backend-first domain design.
- AI remains a later, read-only, permission-scoped capability.

## 11. Explicit non-actions

This audit does not authorize:
- merging any open pull request;
- changing production data or applying a production migration;
- enabling a worker or external provider;
- changing Render services, secrets, domains or environment variables;
- replacing the current authentication mechanism;
- adding unsupported backend endpoints or fabricated dashboard data.

## 12. Source evidence reviewed

- `frontend/src/App.tsx`
- `frontend/src/main.tsx`
- `frontend/src/auth/AuthProvider.tsx`
- `frontend/src/features/dashboard/DashboardPage.tsx`
- `frontend/src/features/reception/ReceptionPage.tsx`
- `frontend/src/features/members/MembersPage.tsx`
- `frontend/src/features/leads/LeadsPage.tsx`
- `frontend/src/features/cash/CashPage.tsx`
- `frontend/src/features/invoices/InvoicesPage.tsx`
- `frontend/src/features/audit/AuditPage.tsx`
- `frontend/src/features/reports/ReportsPage.tsx`
- `frontend/src/features/imports/ImportPage.tsx`
- `frontend/src/features/administration/AdministrationPage.tsx`
- `src/domain.modules.ts`
- `src/common/permissions.ts`
- `prisma/schema.prisma`
- `docs/openapi.json`
- PR #118 (squash release including UI-13/UI-14) and PR #119 (React canonical route cutover)
- PR #138/#139 (notification schema/API work still open at audit time)


## 13. Screen → component → action → API crosswalk

This operation map is based on the current React feature components and their `apiRequest` calls, cross-checked against `docs/openapi.json`. It records the present workflow surface; it does not replace DTO-level review or server-side authorization tests.

| Screen / component | User action | API contract | Permission / scope rule |
|---|---|---|---|
| AuthProvider / Login | Sign in, refresh session, load identity, logout, change password | `POST /auth/staff/login`, `POST /auth/refresh`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/password` | Staff authentication; branch context comes from authenticated `/auth/me` and authorized `/branches` |
| AuthProvider / branch selection | Load authorized branches and select session branch | `GET /branches` | Server filters available branches; branch selection is not an authorization grant |
| DashboardPage | Load/retry daily KPIs | `GET /reports/summary?from=&to=&branchId=` | Only request when `report.view` and a branch is selected; values/currencies are server-derived |
| ReceptionPage | Load attendance history; submit member-number or QR check-in | `GET /check-ins?branchId=&page=&pageSize=`, `POST /check-ins` | `checkin.record`; server decides ALLOWED/DENIED and entitlement; UI must not implement access policy |
| MembersPage | Search/list, open profile, create/edit member, transfer branch, view statement | `GET /members`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer`, `GET /members/:id/statement` | Read requires `member.read`; writes require `member.write`; branch/resource checks remain server-owned |
| SubscriptionsPanel | Load eligible plans, sell subscription, freeze, unfreeze, cancel | `GET /plans?branchId=`, `POST /subscriptions`, `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze`, `POST /subscriptions/:id/cancel` | `plan.manage` for plan administration; `subscription.sell/freeze/cancel` per action; sale requires `Idempotency-Key` |
| PaymentsPanel | Load member payments/invoices/open cash session, collect payment, inspect payment, refund | `GET /payments`, `GET /invoices`, `GET /cash-sessions`, `POST /cash-sessions/open`, `GET /payments/:id`, `POST /payments`, `POST /payments/:id/refund` | `payment.collect`, `cash.session`, `invoice.read`, `payment.refund` as applicable; collect/refund require `Idempotency-Key` |
| LeadsPage | List/create/update lead, add follow-up, convert lead | `GET/POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/follow-ups`, `POST /leads/:id/convert` | `lead.manage`; conversion also requires `member.write` |
| CashPage | Load cash sessions/payments, open/close session, inspect receipt, allocate/reverse allocation, refund | `GET /cash-sessions`, `POST /cash-sessions/open`, `POST /cash-sessions/:id/close`, `GET /payments`, `GET /payments/:id`, `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse`, `POST /payments/:id/refund` | `cash.session`, `payment.collect`, `payment.allocate`, `invoice.read`, `payment.refund`; allocation/reversal/refund require idempotency keys |
| InvoicesPage | List and inspect invoice | `GET /invoices?branchId=&page=&pageSize=`, `GET /invoices/:id` | `invoice.read`; read-only UI; no invoice issue/credit-note issue control |
| AuditPage / MemberActivityTimeline | Filter and view audit/activity entries | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | `audit.read`; read-only, branch-scoped, safe payload rendering |
| ReportsPage | Load summary, expiring subscriptions, debtors and trial balance | `GET /reports/summary`, `GET /reports/expiring`, `GET /reports/debtors`, `GET /reports/trial-balance` | `report.view`; explicit branch scope; currencies remain separate |
| ImportPage | Preview/commit member import | `POST /imports/members` | `import.run`; server response is authoritative for preview/commit result |
| AdministrationPage — branches | List/create/update branches | `GET /branches`, `POST /branches`, `PATCH /branches/:id` | `branch.manage`; owner policy and branch scope enforced server-side |
| AdministrationPage — schedule | Read schedule, update hours, add/remove closure | `GET /branches/:id/schedule`, `PUT /branches/:id/hours`, `POST /branches/:id/closures`, `DELETE /branches/:id/closures/:closureId` | `branch.manage` for writes; branch-scoped |
| AdministrationPage — plans | List/create/update plans and branch prices | `GET /plans`, `POST /plans`, `PATCH /plans/:id`, `PUT/DELETE /plans/:id/branch-prices/:branchId` | `plan.manage`; visible branch/global plan constraints enforced by API |
| AdministrationPage — staff | List/create/update staff, replace assignments, reset password, enable/disable | `GET/POST /staff`, `PATCH /staff/:userId`, `PUT /staff/:userId/assignments`, `POST /staff/:userId/password`, `POST /staff/:userId/enable`, `POST /staff/:userId/disable` | `staff.manage`; OWNER-only role grants and manager branch limits are server-enforced |

### 13.1 Cross-cutting API rules

- `frontend/src/api/client.ts` centralizes same-origin requests, access-token attachment, refresh handling, unauthorized-session cleanup and request errors.
- The UI must not infer permissions from role names. It consumes authenticated permission context and still expects the API to enforce every operation.
- Branch-scoped screens are keyed/reset on branch change; asynchronous responses must remain bound to the branch context that initiated them.
- Financial write requests use stable `Idempotency-Key` values where the OpenAPI contract requires them. Never retry a financial write with a new key for the same logical operation.
- Monetary values remain decimal strings and are displayed with their currency. No client-side journal posting, FX conversion or cross-currency summation.
- Check-in is a server-side access decision, not a client-side toggle.
- The current invoice screen is read/detail/print. Permission codes such as `invoice.issue` or `credit_note.issue` do not prove that a corresponding UI/API workflow exists.

### 13.2 Evidence limits

The crosswalk captures the API calls visible in the current React components. Before UI-00 can be marked fully accepted, the remaining review must inspect each request DTO and response contract, map every visible button/form to a specific operation, verify all error/loading/empty states, and link each action to its backend controller/service and positive/negative tests. This avoids treating an API family name as proof that every action in the target product tree is implemented.


## 14. Existing automated acceptance coverage

The current repository already contains broad browser and backend E2E coverage. This is evidence to reuse, not a substitute for rerunning the suite on the exact candidate commit.

### 14.1 Playwright dashboard coverage — `test/ui/admin-v2.spec.cjs`

The current suite includes named scenarios for:

- Reception: existing API/server decision, previous-branch stale history, permission visibility.
- Authentication and shell: CSP asset loading, OWNER branch switching on desktop/mobile, non-owner branch selection and fixed session scope, forced password change, branch context after reload, Arabic/English sidebar behavior.
- Members: branch-scoped list/profile/statement, permission-gated create/edit/transfer, duplicate-phone conflict, member profile subscription lifecycle, plan eligibility by branch.
- Subscription/payment: individual permission gates, idempotent sale/collection/refund, retry after failed refresh without repeating a financial write, receipt detail, cash session and invoice allocation.
- Leads: create/follow-up/convert with scoped permissions.
- Cash: open/close reconciliation, receipt inspection, allocation and refund.
- Invoices: list/detail/immutable print.
- Audit: branch filters, immutable entries and safe payload details.
- Reports: per-currency totals and branch-scoped report reads.
- Import: successful dry-run required before committing the same validated CSV.
- Administration: branch details, weekly hours, closure dates, plans/prices and staff lifecycle/assignments.
- Regression: late responses from previous branch cannot overwrite Leads, Invoice or Reports views; all six staff-role navigation sets; manager administration grant limits; lead conversion hidden without `member.write`.

### 14.2 Backend operations coverage — `test/operations.e2e-spec.ts`

The suite contains E2E groups for:

- Branch and staff administration, assignment scope, staff disable/password reset and unique identity fields.
- Member creation, cross-branch IDOR denial, owner transfer and lead conversion.
- Plan ownership, idempotent subscription sale, sequential renewal, overlap/concurrency, discount authorization and debt/access policy.
- Door/access decisions, branch eligibility, session packs, expired/frozen subscriptions and duplicate/replayed QR handling.
- Refund authorization/limits, cancellation reversals, cash close, immutable posted payments/closed drawers and balanced ledger invariants.
- Trial balance by branch/currency, reports, import all-rows validation, audit metadata and currency-separated member balances.
- Invoice allocation, FIFO behavior, excess credit, same-subscription invoice constraints and cross-currency protection.

### 14.3 Audit/event atomicity coverage — `test/audit.e2e-spec.ts`

The suite checks transaction rollback when audit writes fail for branch, staff, member, plan, lead, cash session, login, password and logout operations. It also checks successful member/audit/outbox atomicity and outbox lease/consumer deduplication behavior.

### 14.4 Remaining test-evidence gap

The tests above cover many high-risk workflows, but UI-00 still needs a traceability pass that links each rendered form/button to its exact browser test and backend E2E assertion. A test name covering a workspace does not prove every visible control, every error state, keyboard interaction, screen-reader label, or all responsive states are covered. Record missing cases explicitly rather than inferring coverage from suite success.
