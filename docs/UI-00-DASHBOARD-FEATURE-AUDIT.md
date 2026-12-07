# UI-00 — Dashboard & Feature Architecture Audit

**Date:** 2026-12-07 · **Baseline audited:** production `main @ 0d97762` (F-52 and F-53 included; F-54 not yet released, noted separately).  
**Type:** read-only. No code, schema or configuration was changed.  
**Method:** generated from the code at that commit, not from memory or earlier documents:
- console tabs and every `api()` call in `admin/app.js`;
- every route in the NestJS controllers;
- the service method each route calls, and the Prisma models each service method reads or writes;
- cross-checked against `docs/openapi.json`, whose route list CI verifies with `api:verify`.

The extraction scripts are reproducible (see §7).  
**Direction compared against:** [DASHBOARD-DIRECTION-2026-12-07.md](DASHBOARD-DIRECTION-2026-12-07.md).

## 1. Summary

| Item | Count | Note |
|---|---|---|
| Database models (Prisma) | 30 | single organization, many branches |
| Backend modules (`src/*`) | 12 functional | auth, org, members, subscriptions, entitlements, attendance, finance, reports, imports, audit, member-app, health |
| API operations | 69 | 62 staff/public + 7 member-app (OpenAPI, CI-verified) |
| Console tabs | 9 | one flat tab bar, each shown by one permission |
| Console API calls | 63 | in 16 screen functions |
| Buttons / forms / inputs / tables in the console | 75 / 23 / 56+14 selects / 25 | §4 |
| Staff API operations **not reachable from the console** | 1 | `GET /subscriptions/{id}` (subscriptions are shown inside the member detail instead) |
| Console calls to **undocumented** routes | 0 | — |

**Verdict:**
- **Connected.** Every staff capability the backend has is reachable from a screen, and no screen calls a route that does not exist.
- **The gap is in organisation and experience, not in wiring:**
  - one flat tab bar;
  - one 1,300-line file;
  - no app shell or member profile with tabs;
  - no dashboard home, global search or activity timeline;
  - no role-specific home.
- **Six of the ten target domains have no backend at all**, so they cannot have screens yet: classes, training, retail/inventory, HR, AI, notifications.

## 2. Target tree vs current system

Legend:
- **Built**: backend, API and console screen exist.
- **Partial**: some of it exists.
- **Missing**: no backend.

"Screen" refers to the current console.

| Target group → item | Status | Backend (module / service) | Current screen | Main gap |
|---|---|---|---|---|
| **Dashboard** → home, KPIs, alerts, tasks | **Missing** (KPIs partial) | reports: `summary`, `expiring`, `debtors` | KPIs only inside the Reports tab | No home page, no alerts or tasks engine, no role homes |
| **Club** → Members | **Built** | members: `MembersService` (member, ledger reads) | `renderMembers`: list, search, create, detail, edit, transfer, statement | Detail is one long panel, not a profile with tabs; no photo, archive or timeline |
| Club → Subscriptions | **Built** (inside member) | subscriptions: sell, freeze, unfreeze, cancel | Inside the member detail | No subscriptions list page; `GET /subscriptions/{id}` unused |
| Club → Plans & prices | **Built** | `SubscriptionsService` plans, branch prices (F-53) | Admin tab: plans, «أسعار الفروع» | Mixed into Admin |
| Club → Sales & registration | **Partial** | leads (`LeadsService`), member create, sale | Leads tab + member create + sale form | No single registration and sale flow; no trials or day passes (F-18) |
| **Operations** → Attendance & access | **Built** | attendance + entitlements (`decideAccess`), F-52 branch open check | Reception tab | No live occupancy (F-36); no devices |
| Operations → Classes & schedules | **Missing** | — (F-54 resources awaiting release; F-29 not started) | — | Scheduling domain |
| Operations → Trainers & training | **Missing** | — | — | F-16, F-43, F-46 |
| Operations → Branches & hours | **Built** | org: `OrgService`, `BranchScheduleService` (F-52) | Admin tab: branches, «المواعيد» | Mixed into Admin |
| **Finance** → overview | **Partial** | reports summary, trial balance | Reports tab | No finance home |
| Finance → Invoices & collection | **Built** (issue and credit-note issue are not exposed) | finance: invoices, payments, allocations, refunds | Invoices tab + Cash tab | Invoice issue and credit notes have no route yet |
| Finance → Cash boxes & accounts | **Built** | cash sessions, ledger | Cash tab | — |
| Finance → Expenses & journals | **Missing** (journals exist internally) | ledger posts journals; no expense model | — | F-33; no journal browser |
| Finance → Reports | **Built** | trial balance, debtors, summary by currency | Reports tab | Exports (F-24) |
| **Retail & inventory** (POS, products, stock, suppliers) | **Missing** | — | — | Phase 5 |
| **Team** → Staff | **Built** | org: staff CRUD, assignments, status, password reset | Admin tab + `staffEditor` | Mixed into Admin |
| Team → Roles & permissions | **Partial** | fixed role → permission map in code; per-branch grants | Assignments editor | No custom roles (F-58), by design for now |
| Team → Attendance & shifts | **Missing** | — | — | F-34 |
| **Intelligence** (assistant, analytics, forecasts) | **Missing** | — | — | AI platform (EPIC P) |
| **System** → Club settings | **Missing** | env-based config only | — | No settings model |
| System → Branch settings | **Partial** | branch fields, hours, prices | Admin tab | Spread over several sub-screens |
| System → Audit log | **Built** | audit: `AuditLogsService` | Audit tab | — |
| System → Integrations & devices | **Missing** | — | — | F-111 |
| System → Import (not in target menu) | **Built** | imports: CSV dry-run and commit | Import tab | **Needs a place in the target menu** (suggest System → Data import) |
| **Account** → role, permissions, branch | **Partial** | `/auth/me` with per-branch permissions | Top bar: branch select, password button | No account page; MFA screens are local only (unpushed) |

## 3. Findings

**Duplicated or scattered (to consolidate, not rebuild):**
1. **Administration tab holds four target domains:** branches + hours, plans + prices, staff, branch prices. In the target these split into Branches, Plans & prices, and Team.
2. **Plans are loaded in two places:** Admin, and the member sale form, which calls `GET /plans?branchId=`. Same API, so no data duplication. The UI should share one component.
3. **Member money appears in two places:** member statement (members) and invoices/payments (finance). Same ledger, two views; the target profile should link them, not copy them.

**Missing infrastructure that several target items depend on:**
- **Server KPIs per role:** only `reports/summary`, `expiring` and `debtors` exist.
- **Global search:** no endpoint.
- **Activity timeline:** `audit_logs` exist, but there is no member- or entity-scoped timeline endpoint with privacy rules.
- **Notifications and tasks:** none (EVT/NOT backlog).
- **Settings:** no settings model.

**Structural:**
- The console is one file of 1,307 lines.
- Navigation is a flat permission-filtered tab bar.
- A branch switch reloads the tab.
- Screens are built imperatively with a small `h()` helper.

This works and is fully tested (19 browser tests), but it cannot carry the page template, profile tabs or role homes without the shell and component work in UI-02/UI-03.

**Unaffected and must not regress:**
- The CSP (no inline script or style);
- Arabic RTL;
- the server-side permission and branch-scope rules;
- idempotency keys on money writes;
- 19 browser tests and 99 e2e tests.

## 4. Screen inventory (current console)

| Console function | Lines | Buttons | Forms | Inputs | Selects | Tables | Confirmations |
|---|---|---|---|---|---|---|---|
| `renderMembers` | 176 | 15 | 6 | 15 | 6 | 3 | 1 |
| `renderCash` | 146 | 11 | 3 | 3 | 1 | 3 | 1 |
| `renderAdmin` | 107 | 10 | 3 | 11 | 3 | 3 | 1 |
| `staffEditor` | 99 | 6 | 3 | 4 | 2 | 0 | 1 |
| `renderReports` | 98 | 1 | 1 | 2 | 0 | 4 | 0 |
| `renderInvoices` | 81 | 4 | 0 | 0 | 0 | 6 | 0 |
| `renderAuditLogs` | 64 | 6 | 1 | 2 | 0 | 1 | 0 |
| `renderBranchSchedule` | 64 | 3 | 2 | 4 | 0 | 1 | 1 |
| `renderPasswordChange` | 60 | 1 | 1 | 3 | 0 | 0 | 0 |
| `renderLeads` | 55 | 8 | 1 | 4 | 0 | 1 | 0 |
| `renderReception` | 52 | 3 | 1 | 1 | 0 | 1 | 0 |
| `go` | 37 | 2 | 0 | 0 | 0 | 0 | 0 |
| `staffForm` | 32 | 1 | 1 | 4 | 2 | 0 | 0 |
| `planBranchPrices` | 26 | 1 | 0 | 1 | 0 | 1 | 0 |
| `renderImport` | 22 | 2 | 0 | 2 | 0 | 1 | 0 |
| `renderTabs` | 15 | 1 | 0 | 0 | 0 | 0 | 0 |
| **Total** | 1134 | 75 | 23 | 56 | 14 | 25 | 5 |

## 5. Generated operation tree

Baseline: `origin/main @ 0d97762` · 69 API operations (OpenAPI, CI-verified) · 63 API calls in the console · 9 console tabs

### A. Console tabs (current navigation)

| Tab | Label | Permission to see it | Render function |
|---|---|---|---|
| reception | الاستقبال | `checkin.record` | `renderReception` |
| members | الأعضاء | `member.read` | `renderMembers` |
| leads | العملاء المحتملون | `lead.manage` | `renderLeads` |
| cash | الصندوق والمدفوعات | `payment.collect` | `renderCash` |
| invoices | الفواتير | `invoice.read` | `renderInvoices` |
| audit | سجل التدقيق | `audit.read` | `renderAuditLogs` |
| reports | التقارير | `report.view` | `renderReports` |
| import | استيراد | `import.run` | `renderImport` |
| admin | الإدارة | `staff.manage` | `renderAdmin` |

### B. Operation tree: route → controller → service → tables → console screen

| Method | Route | Audience | Permission | Controller | Service | Tables touched | Used by console function |
|---|---|---|---|---|---|---|---|
| GET | `/audit-logs` | staff | audit.read | AuditLogs.list | ? | — | renderAuditLogs |
| POST | `/auth/logout` | public | — | Auth.logout | logout | — | renderPasswordChange |
| GET | `/auth/me` | staff | — | Auth.me | me | user | start |
| POST | `/auth/password` | staff | — | Auth.changePassword | changePassword | user | renderPasswordChange |
| POST | `/auth/refresh` | public | — | Auth.refresh | refresh | — | refresh |
| POST | `/auth/staff/login` | public | — | Auth.login | staffLogin | user | showLogin |
| GET | `/branches` | staff | — | Branches.list | listBranches | branch | start, renderAdmin |
| POST | `/branches` | staff | branch.manage | Branches.create | createBranch | branch | renderAdmin |
| PATCH | `/branches/{id}` | staff | branch.manage | Branches.update | updateBranch | branch | renderAdmin |
| POST | `/branches/{id}/closures` | staff | branch.manage | Branches.addClosure | addClosure | branch, branchClosure | renderBranchSchedule |
| DELETE | `/branches/{id}/closures/{closureId}` | staff | branch.manage | Branches.removeClosure | removeClosure | branchClosure | renderBranchSchedule |
| PUT | `/branches/{id}/hours` | staff | branch.manage | Branches.setHours | setHours | branch, branchOpeningHours | renderBranchSchedule |
| GET | `/branches/{id}/schedule` | staff | — | Branches.getSchedule | get | branch, branchClosure, branchOpeningHours | renderBranchSchedule |
| GET | `/cash-sessions` | staff | cash.session | CashSessions.list | listSessions | cashSession | renderCash |
| POST | `/cash-sessions/{id}/close` | staff | cash.session | CashSessions.close | closeSession | cashSession, payment | renderCash |
| POST | `/cash-sessions/open` | staff | cash.session | CashSessions.open | openSession | branch, cashSession | renderCash |
| GET | `/check-ins` | staff | checkin.record | Attendance.list | list | accessDecision, branch | renderReception |
| POST | `/check-ins` | staff | checkin.record | Attendance.checkIn | checkIn | accessDecision, branch, member, subscription | renderReception |
| GET | `/health` | public | — | ? | ? | — | — |
| GET | `/health/live` | public | — | ? | ? | — | — |
| GET | `/health/ready` | public | — | Health.ready | ? | — | — |
| POST | `/imports/members` | staff | import.run | Imports.importMembers | importMembers | branch, member, plan, subscription | renderImport |
| GET | `/invoices` | staff | invoice.read | Invoices.list | list | invoice | renderCash, renderInvoices |
| GET | `/invoices/{id}` | staff | invoice.read | Invoices.get | get | invoice | renderInvoices |
| GET | `/leads` | staff | lead.manage | Leads.list | list | lead | renderLeads |
| POST | `/leads` | staff | lead.manage | Leads.create | create | lead | renderLeads |
| PATCH | `/leads/{id}` | staff | lead.manage | Leads.update | update | lead | renderLeads |
| POST | `/leads/{id}/convert` | staff | lead.manage, member.write | Leads.convert | convert | lead | renderLeads |
| POST | `/leads/{id}/follow-ups` | staff | lead.manage | Leads.followUp | followUp | lead, leadFollowUp | renderLeads |
| POST | `/member/auth/logout` | public | — | MemberApp.logout | logout | — | — |
| POST | `/member/auth/otp/request` | public | — | MemberApp.requestCode | requestCode | member, otpChallenge | — |
| POST | `/member/auth/otp/verify` | public | — | MemberApp.verify | verifyCode | member, otpChallenge, user | — |
| POST | `/member/auth/refresh` | public | — | MemberApp.refresh | refresh | — | — |
| GET | `/member/me` | member | — | MemberApp.me | profile | member | — |
| GET | `/member/me/qr` | member | — | MemberApp.qr | qr | — | — |
| GET | `/member/me/visits` | member | — | MemberApp.visits | visits | accessDecision | — |
| GET | `/members` | staff | member.read | Members.search | search | member | renderMembers |
| POST | `/members` | staff | member.write | Members.create | create | branch, member | renderMembers |
| GET | `/members/{id}` | staff | member.read | Members.get | get | member | renderMembers |
| PATCH | `/members/{id}` | staff | member.write | Members.update | update | member | renderMembers |
| GET | `/members/{id}/statement` | staff | member.read | Members.statement | statement | journalLine, member | renderMembers |
| POST | `/members/{id}/transfer` | staff | member.write | Members.transfer | transfer | branch, member | renderMembers |
| POST | `/payment-allocations/{id}/reverse` | staff | payment.allocate | PaymentAllocations.reverse | reverseAllocation | paymentAllocation | renderCash |
| GET | `/payments` | staff | payment.collect | Payments.list | listPayments | payment | renderCash |
| POST | `/payments` | staff | payment.collect | Payments.collect | collect | branch, cashSession, invoice, member, payment, subscription | renderMembers |
| GET | `/payments/{id}` | staff | payment.collect | Payments.get | getPayment | payment | renderCash |
| POST | `/payments/{id}/allocations` | staff | payment.allocate | Payments.allocate | allocate | payment | renderCash |
| POST | `/payments/{id}/refund` | staff | payment.refund | Payments.refund | refund | cashSession, payment, paymentAllocation | renderCash |
| GET | `/plans` | staff | — | Plans.list | listPlans | branch, plan | renderMembers, renderAdmin |
| POST | `/plans` | staff | plan.manage | Plans.create | createPlan | branch, plan | renderAdmin |
| PATCH | `/plans/{id}` | staff | plan.manage | Plans.update | updatePlan | plan | renderAdmin |
| DELETE | `/plans/{id}/branch-prices/{branchId}` | staff | plan.manage | Plans.removeBranchPrice | removeBranchPrice | planBranchPrice | planBranchPrices |
| PUT | `/plans/{id}/branch-prices/{branchId}` | staff | plan.manage | Plans.setBranchPrice | setBranchPrice | branch, plan, planBranchPrice | planBranchPrices |
| GET | `/reports/debtors` | staff | report.view | Reports.debtors | debtors | member | renderReports |
| GET | `/reports/expiring` | staff | report.view | Reports.expiring | expiring | subscription | renderReports |
| GET | `/reports/summary` | staff | report.view | Reports.summary | summary | accessDecision, member, payment, subscription | renderReports |
| GET | `/reports/trial-balance` | staff | report.view | Reports.trialBalance | trialBalance | — | renderReports |
| GET | `/staff` | staff | staff.manage | Staff.list | listStaff | user | renderAdmin |
| POST | `/staff` | staff | staff.manage | Staff.create | createStaff | user | staffForm |
| PATCH | `/staff/{userId}` | staff | staff.manage | Staff.update | updateStaff | user | staffEditor |
| PUT | `/staff/{userId}/assignments` | staff | staff.manage | Staff.setAssignments | setAssignments | staffAssignment, user | staffEditor |
| POST | `/staff/{userId}/disable` | staff | staff.manage | Staff.disable | setStatus | user | renderAdmin |
| POST | `/staff/{userId}/enable` | staff | staff.manage | Staff.enable | setStatus | user | renderAdmin |
| POST | `/staff/{userId}/password` | staff | staff.manage | Staff.resetPassword | resetPassword | user | staffEditor |
| POST | `/subscriptions` | staff | subscription.sell | Subscriptions.sell | sell | branch, member, plan, subscription | renderMembers |
| GET | `/subscriptions/{id}` | staff | member.read | Subscriptions.get | get | — | **not in console** |
| POST | `/subscriptions/{id}/cancel` | staff | subscription.cancel | Subscriptions.cancel | cancel | journalEntry, subscription | renderMembers |
| POST | `/subscriptions/{id}/freeze` | staff | subscription.freeze | Subscriptions.freeze | freeze | subscription, subscriptionFreeze | renderMembers |
| POST | `/subscriptions/{id}/unfreeze` | staff | subscription.freeze | Subscriptions.unfreeze | unfreeze | subscription, subscriptionFreeze | renderMembers |

### C. Staff API operations with no console screen (1)

- `GET /subscriptions/{id}` — Get subscription details

### D. Console calls with no documented route (0)

- none

## 6. What UI-01 (information architecture) needs from this audit

1. **Map current screens into target groups:**
   - Reception → Operations;
   - Members → Club;
   - Leads → Club (sales);
   - Cash + Invoices → Finance;
   - Reports → Finance reports and Analytics;
   - Audit + Import → System;
   - Admin split into Branches (Operations), Plans (Club) and Staff (Team).
2. **Menu rule (pending owner decision R3):** show only built modules the user has permission for. Today that is 13 menu entries across 6 groups; the other groups stay hidden until their backend exists.
3. **New backend for the shell and home, designed in UI-03/UI-04 through the FDL:**
   - `GET /search` (scoped);
   - KPI endpoints per role home;
   - an entity timeline endpoint over `audit_logs` with privacy rules.
4. **Decisions R1–R3** in the direction document (stack, strangler migration, menu rule) are needed before UI-02.

## 7. Reproduce

The scripts used for this audit read only git objects at the baseline commit:
- `ui00-extract.cjs`: console calls, controller routes, service methods and models;
- `ui00-join.cjs`: joins them and checks them against OpenAPI;
- `ui00-elements.cjs`: interactive elements per screen.

They are in `scripts/audit/` (run from the repository root: `node scripts/audit/ui00-extract.cjs <ref> && node scripts/audit/ui00-join.cjs && node scripts/audit/ui00-elements.cjs <ref>`), so the map can be regenerated for every release and stays true.
