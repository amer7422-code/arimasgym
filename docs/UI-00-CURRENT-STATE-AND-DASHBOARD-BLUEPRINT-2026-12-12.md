# ARIMAS GYM — UI-00 Current-State Audit and Dashboard Blueprint

**Document ID:** UI-00  
**Date:** 12 December 2026  
**Verified baseline:** main @ 9c4af27c305a44ca41a8bc4429e309c1cfa8110b  
**Repository:** amer7422-code/arimasgym only  
**Scope:** Current staff dashboard, target product/navigation blueprint, screen/API/permission crosswalk, domain workflows, AI boundaries, dependencies and acceptance.  
**Change type:** Documentation only. No runtime, schema, migration, API, permission, secret, Render, production or deployment change.

## 1. Purpose and authority

This document consolidates the current UI-00 audit and target dashboard blueprint against the exact current main commit. It replaces the stale current-runtime statements in older UI audit/screen-map snapshots; it does not replace the implementation, OpenAPI, permission source code, Prisma schema, domain ownership map or owner-approved product decisions.

Use these evidence labels throughout:

- **Verified on main:** directly supported by code, schema, OpenAPI or tests at the baseline above.
- **Owner-approved direction:** an explicit product decision or requirement from the owner; it is not proof of implementation.
- **Engineering conclusion:** a conclusion derived from verified implementation and its boundaries.
- **Proposal / planned:** a future capability that is not currently shipped.
- **Needs verification:** the available evidence does not prove the behavior or completeness.

### Source-of-truth order

1. Current implementation at the verified main SHA.
2. Prisma schema and SQL migrations for data ownership and constraints.
3. Current OpenAPI route contracts and CI/browser/backend tests.
4. Canonical domain, RBAC and action maps, where their baseline is current.
5. Owner-approved direction and feature requirements.
6. Historical PRs, drafts and external product references.

A navigation label, API route, database model, design document or successful test on an old branch does not independently prove a complete end-user workflow.

## 2. Executive result

**Verified on main @ 9c4af27:**

- The canonical staff web application is React + TypeScript under frontend/, served at /admin/. The previous plain-JavaScript admin console is not the current runtime.
- The shell has grouped/collapsible navigation, an Overview page, role/permission-filtered navigation, Arabic RTL and English LTR direction switching, responsive mobile navigation and branch context.
- Staff authentication, forced password change and branch selection are separate states. Non-owner staff choose an authorized branch after authentication and before entering the workspace. The OWNER can change the active branch inside the dashboard.
- The current visible workspaces are Overview, Reception, Members, Subscription Register, Plans & Pricing, Leads, Cash & Payments, Invoices, Audit Log, Reports, Member Import and Administration.
- The React member workspace supports profile deep links. Branch changes invalidate stale member requests and clear a deep-linked profile that belongs to the previous branch.
- The backend remains authoritative for identity, permissions, branch scope, subscription lifecycle, financial calculations and access decisions.
- The NestJS modular monolith currently wires Auth, Organization, Members/CRM, Memberships, Finance, Attendance, Member App, Reports/Audit and Imports modules. A separate mobile client, full HR, classes, training, POS/inventory and production AI workspace are not established by those modules.
- The checked-in OpenAPI document inventories 72 operations. The UI calls only a subset; a route is not evidence of a mobile app or a complete UI.
- CI run 1000 succeeded on this exact main commit. This is evidence for that run only, not a production health claim or proof of every future acceptance criterion.

**Owner-approved product principle:** One Core – Modular Domains – Unified Experience – Contextual AI. The interface must be the visible expression of real domain workflows, not a collection of disconnected mock screens.

## 3. Current runtime and source map

| Concern | Verified implementation source | Responsibility |
|---|---|---|
| Staff app shell, route hashes, grouped navigation, page composition | frontend/src/App.tsx | Authentication-state routing, branch context, page navigation and visible workspace selection |
| Staff auth/session and branch context | frontend/src/auth/AuthProvider.tsx | Login, session restore/refresh, forced password change, branch selection and OWNER-only in-app branch switching |
| API client | frontend/src/api/client.ts | Same-origin requests, session tokens, refresh and unauthorized handling |
| Overview | frontend/src/features/dashboard/DashboardPage.tsx | Branch/date-scoped summary and permission-filtered shortcuts |
| Members | frontend/src/features/members/MembersPage.tsx | Member list/profile, edit/create/transfer, statement and linked profile panels |
| Member profile panels | frontend/src/features/members/SubscriptionsPanel.tsx; PaymentsPanel.tsx; MemberActivityTimeline.tsx; frontend/src/features/attendance/MemberAttendanceCalendar.tsx | Related subscription/payment/activity and branch-local attendance calendar within the canonical member profile |
| Reception | frontend/src/features/reception/ReceptionPage.tsx | Check-in input, history and server access decision |
| Subscription register and plans | frontend/src/features/subscriptions/* | Subscription register and plan/pricing workspace |
| Leads | frontend/src/features/leads/LeadsPage.tsx | Leads, follow-ups and conversion |
| Cash and payments | frontend/src/features/cash/CashPage.tsx | Cash sessions, payments and supported payment operations |
| Invoices | frontend/src/features/invoices/InvoicesPage.tsx | Read-only invoice list/detail/print |
| Audit | frontend/src/features/audit/AuditPage.tsx | Read-only audit log |
| Reports | frontend/src/features/reports/ReportsPage.tsx | Summary, expiring subscriptions, debtors and trial balance |
| Member import | frontend/src/features/imports/ImportPage.tsx | CSV dry-run and commit |
| Administration | frontend/src/features/administration/AdministrationPage.tsx | Branch, schedule/closure and staff administration |
| Backend module composition | src/domain.modules.ts and src/app.module.ts | NestJS module wiring and provider boundaries |
| Permission registry and role grants | src/common/permissions.ts | Fixed permission codes and fixed role-to-permission map |
| Staff branch scope | src/auth/staff-scope.ts; src/auth/auth.guard.ts | Server-side permission and branch enforcement |
| Route/request/response contract | docs/openapi.json | Checked-in OpenAPI 3.1 contract, verified against controller route/auth metadata in CI |
| Domain ownership | docs/DOMAIN-RELATIONSHIP-MAP.md; prisma/schema.prisma; migrations | Canonical data ownership, relations and SQL-only invariants |
| Browser acceptance | test/ui/admin-v2.spec.cjs and related test/ui files | Browser-level workflow, role, branch and regression coverage |

### Current backend module boundaries

The current composition root in src/domain.modules.ts defines:

- FinanceModule: cash sessions, payments, invoices, payment allocations, FinanceService, InvoicesService and the single LedgerService.
- OrgModule: branches, staff, organization service and branch schedules.
- MembersModule: member and lead controllers/services; depends on FinanceModule.
- SubscriptionsModule: plans and subscription controllers/service; depends on FinanceModule.
- AttendanceModule: attendance controller/service; depends on FinanceModule and OrgModule.
- MemberAppModule: member auth/profile/QR/visits API; depends on Auth, Finance and Attendance.
- ReportsModule: reports and audit-log controllers/service.
- ImportsModule: member import controller/service; depends on FinanceModule.
- AuthModule is composed separately and imported where required.

These are actual module boundaries, not a proposed new module tree. Do not add another ledger, shadow member registry, duplicate subscription lifecycle or cross-domain table writer.

## 4. Current navigation and screen tree

The current shell groups navigation by employee work. The following is the actual main navigation grouping, not the future product tree.

### 4.1 Sign-in and workspace entry

1. Staff login.
2. Session restoration and refresh.
3. Forced password-change screen when required.
4. Authorized branch selection for non-OWNER staff.
5. Dashboard workspace.
6. Logout and local session cleanup.

Branch policy:
- The authenticated server response supplies roles, permissions, branch grants and visible branches.
- A non-OWNER chooses an authorized branch before entering the dashboard; the current UI does not offer them an in-dashboard branch switch.
- OWNER can change branch inside the dashboard.
- Branch selection is a UI context choice, not an authorization boundary. Every protected API independently enforces branch scope.

### 4.2 Current sidebar tree

- **Overview**
  - Daily summary from the authorized reports API.
  - Branch context and currency-separated revenue/collection figures.
  - Permission-filtered quick actions.
- **Club Management**
  - Members.
  - Subscription Register.
  - Plans & Pricing.
  - Leads.
  - Member Import.
- **Daily Operations**
  - Reception & Attendance.
- **Finance**
  - Cash & Payments.
  - Invoices.
- **Reports & Analytics**
  - Reports.
- **System & Governance**
  - Audit Log.
  - Administration.

The shell filters groups with no permitted child item. Hiding a navigation item is a usability measure only; backend authorization remains mandatory.

### 4.3 Screen layout and real actions

| Screen | Layout / primary content | Real actions supported by current UI/API | Gate / status |
|---|---|---|---|
| Login | Brand, username/phone and password form, error feedback | Authenticate, restore/refresh session, logout | Public login endpoint; protected requests use staff audience |
| Branch selection | Authorized branch list and explicit continue action | Select one branch for the session | Authenticated staff; server returns visible branches |
| Overview | Greeting, active branch, daily KPI summary, quick-action list | Load/retry authorized summary; navigate to permitted workspaces | report.view controls metrics; actions are individually permission-filtered |
| Reception | Member number/QR input, access result, paginated check-in history | Submit check-in, show ALLOWED/DENIED response, refresh history | checkin.record |
| Members | Search and paginated list; member profile/detail; related panels and activity | Create, view, edit, transfer with confirmation, view statement, open linked subscription/payment panels | member.read; writes require member.write or the relevant domain permission |
| Subscription Register | Search/filter by member, status, plan and date; paginated register | Read branch-scoped subscription records and details | member.read; lifecycle writes use subscription.sell/freeze/cancel on their supported flows |
| Plans & Pricing | Plan list/editor and branch-price context | Read plans; create/update plans; set/remove branch prices | plan.manage; current role map grants it to OWNER only |
| Leads | Leads list and follow-up workspace | Create/update lead, record follow-up, convert lead to member | lead.manage; conversion additionally requires member.write |
| Cash & Payments | Cash session state/history, payment list/detail and payment allocation context | Open/close session, collect payment, inspect payment, refund, allocate and reverse allocation where exposed | cash.session, payment.collect, payment.refund and payment.allocate |
| Invoices | Read-only invoice list, detail and printable immutable document | List, inspect and print issued invoice | invoice.read; general invoice issue and credit-note issue UI/API are not established by this screen |
| Reports | Date/branch-aware summary, expiring, debtors and trial balance | Read reports and retry failed loads | report.view; preserve currency separation |
| Audit Log | Filterable, paginated audit history and safe detail view | Read/filter audit records | audit.read; read-only |
| Member Import | CSV input/upload, dry-run preview and commit state | Dry-run, inspect validation result, commit exact validated content | import.run; server revalidates and commits atomically |
| Administration | Branches, branch hours/closures and staff/assignments | Create/update branch, edit schedule/closures, manage staff and assignments, enable/disable and set temporary password where authorized | branch.manage and/or staff.manage; server validates grantable roles and branch scope |

**Not supported as a general screen action:** manual invoice issuance, credit-note issuance, arbitrary journal posting, custom role creation, or client-side access approval. A permission code by itself does not prove a matching operation is available in the UI.

## 5. Page → API → permission crosswalk

The route names below are taken from the current checked-in OpenAPI contract. Query parameters and DTO details remain defined by docs/openapi.json and the corresponding DTOs. This table is a dashboard-level map, not a replacement for the full OpenAPI schemas.

| Workspace | Current API operations | Required permission / enforcement |
|---|---|---|
| Login / identity | POST /auth/staff/login; GET /auth/me; POST /auth/refresh; POST /auth/logout; POST /auth/password; GET /branches | Login/refresh/logout are token lifecycle routes; password and identity routes require staff authentication. /branches returns only visible branches. |
| Overview | GET /reports/summary?from=&to=&branchId= | report.view; requested branch must be in caller scope; omitted branch means only the caller's visible scope |
| Reception | GET /check-ins?branchId=&date=&page=&pageSize=&memberId=; POST /check-ins | checkin.history.read for reads; checkin.record for POST; required branchId checked server-side; the response is the authoritative ALLOWED or DENIED decision |
| Members | GET /members; POST /members; GET /members/{id}; PATCH /members/{id}; POST /members/{id}/transfer; GET /members/{id}/statement | member.read for reads; member.write for create/edit/transfer; record IDs and target branch are checked against branch scope |
| Subscription register | GET /subscriptions; GET /subscriptions/{id} | member.read; rows are filtered through the related member's home branch and related price visibility rules |
| Subscription lifecycle | POST /subscriptions; POST /subscriptions/{id}/freeze; POST /subscriptions/{id}/unfreeze; POST /subscriptions/{id}/cancel | subscription.sell, subscription.freeze or subscription.cancel; sale requires Idempotency-Key and server validates plan/member/branch/currency/lifecycle |
| Plans & pricing | GET /plans; POST /plans; PATCH /plans/{id}; PUT /plans/{id}/branch-prices/{branchId}; DELETE /plans/{id}/branch-prices/{branchId} | plan.manage for writes; current role map reserves plan.manage to OWNER |
| Leads | GET /leads; POST /leads; PATCH /leads/{id}; POST /leads/{id}/follow-ups; POST /leads/{id}/convert | lead.manage; conversion requires both lead.manage and member.write |
| Cash sessions | GET /cash-sessions; POST /cash-sessions/open; POST /cash-sessions/{id}/close | cash.session; branch-scoped; close reconciliation values are server-calculated |
| Payments | GET /payments; POST /payments; GET /payments/{id}; POST /payments/{id}/refund; POST /payments/{id}/allocations; POST /payment-allocations/{id}/reverse | payment.collect, payment.refund, payment.allocate as applicable; financial branch/currency/member linkage enforced server-side; retry-sensitive writes use idempotency |
| Invoices | GET /invoices; GET /invoices/{id} | invoice.read; immutable issued-document detail. No general POST invoice-issue or credit-note-issue operation is exposed in the current dashboard contract |
| Reports | GET /reports/summary; GET /reports/expiring; GET /reports/debtors; GET /reports/trial-balance | report.view; branch and currency semantics remain server-owned |
| Audit | GET /audit-logs | audit.read; branch-filtered read-only history |
| Import | POST /imports/members | import.run; branchId must be within caller scope; dry-run and commit are server-validated |
| Administration | GET/POST/PATCH /branches; GET/POST /staff; PATCH /staff/{userId} (other account); PATCH /staff/me (current account); PUT /staff/{userId}/assignments; POST /staff/{userId}/password; POST /staff/{userId}/disable; POST /staff/{userId}/enable; branch schedule/hours/closures routes | branch.manage and staff.manage for administration; staff.self.update only for own name/phone/email; server enforces owner-only branch operations, assignment grant limits and branch scope |

### 5.1 Member-facing API boundary

Current member API operations include member OTP request/verify, member token refresh/logout, GET /member/me, GET /member/me/qr and GET /member/me/visits. The API exists; a production Flutter member app is not established in this repository baseline. The current QR endpoint issues a fresh single-use access token with a 60-second lifetime. That token is not a durable member identity code.

A stable member/staff profile QR is an owner-directed future requirement. It must identify a record only and must never grant access by itself. Access credentials remain signed, short-lived, single-use/replay-protected and server-validated.

## 6. Permissions and role workspaces

### 6.1 Permission source

The authoritative fixed permission registry is src/common/permissions.ts. The current permission codes are:

- Organization and team: branch.manage, staff.manage.
- Members and CRM: member.read, member.write, lead.manage.
- Memberships: plan.manage, subscription.sell, subscription.freeze, subscription.cancel, discount.apply.
- Membership Policy governance (feature-branch only in PR #173): membership.policy.manage (OWNER only; not present on the verified main baseline).
- Finance: payment.collect, payment.refund, invoice.read, invoice.issue, credit_note.issue, payment.allocate, cash.session.
- Operations and governance: checkin.record, report.view, import.run, audit.read.

The current system uses fixed roles; custom roles are not implemented. Permission checks and branch scope are separate dimensions. The server reloads current staff status/assignments for protected requests and narrows scope to the branches where the caller holds the required permission.

### 6.2 Current role-to-permission matrix

| Role | Current permission set |
|---|---|
| OWNER | All registered permissions |
| BRANCH_MANAGER | staff.manage; member.read/write; lead.manage; subscription.sell/freeze/cancel; discount.apply; payment.collect/refund/allocate; invoice.read/issue; credit_note.issue; cash.session; checkin.record; report.view; import.run; audit.read. Does not receive branch.manage or plan.manage in the current role map. |
| RECEPTIONIST | member.read/write; lead.manage; subscription.sell/freeze; payment.collect; invoice.read; cash.session; checkin.record |
| ACCOUNTANT | member.read; payment.collect/refund/allocate; invoice.read/issue; credit_note.issue; cash.session; report.view; audit.read |
| TRAINER | member.read only |
| KIOSK | checkin.record only |

### 6.3 Screen visibility gates in the current React shell

| Workspace | Frontend visibility gate |
|---|---|
| Reception | checkin.record |
| Members | member.read |
| Subscription Register | member.read |
| Plans & Pricing | plan.manage |
| Leads | lead.manage |
| Cash & Payments | cash.session OR payment.collect |
| Invoices | invoice.read |
| Audit Log | audit.read |
| Reports | report.view |
| Member Import | import.run |
| Administration | branch.manage OR staff.manage |
| Membership Policies (PR #173 feature branch only) | membership.policy.manage (OWNER only); registry and immutable DRAFT versions only; not available on main until merged and deployed |
| Overview | Available as the landing page; metrics require report.view and shortcuts are filtered individually |

Frontend gates improve navigation only. They do not replace endpoint permissions, object ownership checks or branch scope. The full route-level matrix remains in docs/RBAC-PERMISSION-MATRIX.md and OpenAPI extensions; if a summary here conflicts with code/OpenAPI, code/OpenAPI wins.

## 7. Canonical data ownership and cross-domain flows

### 7.1 Ownership rules

- Organization owns branches, branch schedules and staff assignments.
- Identity/Auth owns staff authentication, session and authorization context.
- Members owns the canonical member profile and member lifecycle.
- CRM owns leads and follow-up history; conversion delegates to canonical member creation.
- Memberships owns plans, branch prices and subscription lifecycle/entitlements.
- Attendance owns check-in/access-decision records and attendance behavior.
- Finance owns cash sessions, payments, refunds, invoices, credit notes, allocations and accounting records.
- Reports reads authoritative domain records; it does not post financial entries.
- Audit records protected business mutations and remains read-only in the dashboard.
- Imports validates and delegates to existing domain paths; it must not bypass normal services.
- Member App exposes member-audience self-service APIs; it is not a second member master.

### 7.2 Key cross-domain flows

**A. Lead conversion**
1. Staff reads or creates a branch-scoped lead.
2. Staff records follow-ups or updates lead state.
3. Conversion requires lead.manage and member.write.
4. The backend creates the canonical member through the normal member path and links the lead.
5. Conversion does not automatically sell a subscription or collect money.

**B. Membership sale and entitlement**
1. Select the canonical member and eligible plan.
2. Backend validates member visibility, sale branch, plan eligibility, currency and lifecycle rules.
3. POST /subscriptions creates the subscription and its invoice/financial effects through the existing finance path; the request is idempotent.
4. Payment collection is a separate real-money operation and uses payment services.
5. Ledger effects remain through the single LedgerService.
6. Access decisions evaluate the persisted entitlement on the server.
7. Member profile and reports display authoritative linked records.

**C. Payment, allocation and refund**
1. Collect payment against a visible member/branch and open cash session where cash policy requires it.
2. Backend records payment/receipt and accounting effects through LedgerService.
3. Allocation is constrained by same member, same currency, outstanding invoice and unallocated credit.
4. Refund is bounded by the refundable balance and existing allocations.
5. Reversals/refunds create auditable correcting records; posted journal entries and issued financial documents are not edited in place.

**D. Reception / access**
1. Staff submits a member number or short-lived access QR with a required branch.
2. Backend validates token/nonce or member identifier, branch scope, membership entitlement and access policy.
3. Backend records an ALLOWED or DENIED decision.
4. UI displays the server result; it never decides to grant access locally.
5. A stable profile identity QR, if added later, is only a lookup identifier and cannot be accepted as an access credential.

**E. Member branch transfer**
1. A staff member with member.write requests a transfer to an authorized target branch.
2. Backend checks the member and target branch scope and records the transfer.
3. Historical payments, journal attribution and access records are not rewritten merely because homeBranchId changes.
4. The UI clears previous branch-scoped profile context after an OWNER branch switch and rejects late responses from the old branch.

**F. Staff identity and future HR**
1. Organization/Auth owns the staff User identity, login and branch/role assignments.
2. HR, when implemented, owns employment periods, placements and contracts linked to that stable identity.
3. Job title, contract or placement does not itself grant application permissions.
4. Employee timekeeping remains distinct from member attendance.
5. Approved HR-002E/F design decisions are referenced by the owner-direction addendum; HR-002G remains a proposal until approved.

### 7.3 Transaction and integrity boundaries

- No cross-domain direct table writes. Use the owning service and explicit API/event contract.
- Money uses exact decimal values and explicit currency; no silent cross-currency aggregation.
- Ledger posting uses one LedgerService. Posted journal entries and issued documents are immutable; corrections use documented reversal/credit-note paths.
- Sensitive business mutations and their audit records must commit or roll back together.
- Retry-sensitive commands use idempotency and safe replay semantics.
- Events/outbox, notifications and background workers are not considered operational merely because a specification or unmerged PR exists.

## 8. Target product tree and navigation blueprint

This section is **Owner-approved direction / target**, not a list of currently shipped screens.

### 8.1 Product hierarchy

**ARIMAS CORE**
- Organization and branch context.
- Identity, authentication, staff assignments and permissions.
- Security, audit and system settings.
- API/event contracts, integration adapters and device boundary.
- Shared dashboard shell, design system and workflow infrastructure.

**Business domains**
1. Members & CRM — member profile, contacts, status, leads, follow-ups, history and retention.
2. Membership & Sales — plans, branch pricing, subscription sale/renewal and lifecycle.
3. Finance — invoices, collections, cash sessions, allocations, refunds, accounting and reporting.
4. Access & Attendance — member access, attendance, employee attendance and device integration.
5. Classes & Scheduling — calendar, classes, capacity, bookings, waitlists, rooms and resources.
6. Training & Fitness — trainers, PT, programs, assessments and progress.
7. Retail & Inventory — product catalogue, POS, stock, warehouses, purchasing and suppliers.
8. Staff & HR — employee profiles, employment periods, placements, contracts, shifts, leave, payroll and settlements.
9. Reports & Analytics — operational and financial metrics, branch comparisons and trends.
10. AI Intelligence — dashboard insight, contextual assistant, forecasts and supervised suggestions.
11. Workflow & Integrations — rules, events, notifications, tasks, audit, APIs and device adapters.

### 8.2 Proposed sidebar after future domains have real workflows

- Overview.
- Club Management: Members, Leads, Memberships, Plans & Pricing, Sales.
- Daily Operations: Reception, Access & Attendance, Classes & Scheduling, Training.
- Finance: Cash Sessions, Payments, Invoices, Accounting, Expenses, Financial Reports.
- Retail & Inventory: POS, Products, Stock, Purchasing, Suppliers.
- Team Management: Staff, Employment, Contracts, Attendance/Shifts, Leave, Payroll.
- Intelligence: Reports & Analytics, ARIMAS AI.
- System & Governance: Branches, Users & Assignments, Audit, Integrations, Devices, Settings.
- Personal Account: account details, locale and user preferences.

Rules:
- Keep the existing sidebar simple; show only capabilities that have a real workflow, API, permission and acceptance evidence.
- Role workspaces are filtered views over one product, not separate duplicated applications.
- Do not show empty future modules, dead links or visual-only placeholders.
- Keep branch context visible. Only OWNER may switch branches inside the current staff dashboard unless a future owner-approved policy changes.
- Global search on Overview and compact quick search elsewhere, plus scan invocation from authorized pages, remain target behavior until implemented and tested.
- A scan resolves an identifier and offers permitted next actions; it must not silently collect money or mutate access.

## 9. AI by domain — target governance

**Owner-approved direction:** Product AI is allowed broadly, provider strategy is agnostic, and development agents remain controlled. AI is contextual and must respect the current user's role and branch permissions. Start with read/analyze and human-supervised suggestions; the core product must work when an AI provider is unavailable.

| Domain | Appropriate AI assistance | Hard boundary |
|---|---|---|
| Core / Governance | Explain authorized settings, summarize audit activity, help locate permitted workflows | No credential access, permission grants, role changes or branch-scope decisions |
| Members & CRM | Summarize permitted member history, draft follow-up text, identify explainable retention signals | No hidden PII access, member status mutation or autonomous lead/member conversion |
| Membership & Sales | Explain plan terms, compare permitted pricing and summarize renewal/expiry cohorts | No autonomous sale, discount, freeze, cancellation or entitlement mutation |
| Finance | Explain currency-separated reports, identify reconciliation anomalies and summarize cash variance | No collection, refund, invoice issuance, journal posting, balance change or LedgerService write |
| Access & Attendance | Summarize attendance trends and operational exceptions | Never decide ALLOWED/DENIED, issue access, alter entitlement or operate a biometric device |
| Classes & Scheduling | Suggest schedules, capacity balance and waitlist priorities | No booking/cancellation or staff assignment mutation without an approved human-confirmed workflow |
| Training & Fitness | Summarize trainer notes and progress where authorized; suggest general program ideas | Wellness/body data requires privacy controls; no diagnosis or hidden access to sensitive records |
| Retail & Inventory | Forecast stock demand and explain stock movement | No purchase order, price, stock adjustment or POS mutation |
| Staff & HR | Explain approved policies and summarize permitted workforce metrics | Compensation, payroll and personal employment records are separately permission-gated; no autonomous contract/payroll/commission changes |
| Reports & Analytics | Explain source-backed metrics, trends and forecasts with date, branch, currency and uncertainty | No fabricated KPIs, mixed-currency totals or claims without source/time context |
| Workflow & Integrations | Explain event/notification/device status and suggest remediation | No secret disclosure, provider credential use, worker activation or device command |

No production AI feature is claimed to exist in main by this blueprint. AI execution APIs, model provider, evaluation set, prompt-injection controls, data minimization, audit, cost controls and kill switch require their own reviewed contracts and acceptance.

## 10. Delivery dependencies and risk order

| Order | Work package | Must exist first | Main risks / exit gate |
|---|---|---|---|
| 0 | Core identity, authentication, organization, branch scope, RBAC and audit | Existing backend foundations | Security-critical; API authorization and negative cross-branch tests before UI reliance |
| 1 | Canonical data ownership and API contracts | Domain map, Prisma schema/migrations, OpenAPI | No duplicate member/subscription/ledger source; no unreviewed direct cross-domain writes |
| 2 | Shared React shell and design system | Auth context, branch selection, permission map, route model | Arabic RTL, English LTR, keyboard, mobile/tablet, loading/error/empty/forbidden states |
| 3 | Member and membership workflows | Members, plans, subscription APIs and finance invariants | Canonical profile, idempotent sale, lifecycle transition and branch isolation |
| 4 | Reception and access | Entitlement policy, attendance service and access QR contract | Server-only decision, replay protection, branch scope and no client-side access grant |
| 5 | Cash, payments and invoices | LedgerService, payment/allocation/refund APIs, immutable documents | High financial risk; exact decimal/currency, idempotency, audit and explicit owner approval for financial policy changes |
| 6 | Reports, audit and imports | Stable source APIs, branch scope, data validation | Currency-safe aggregation, read-only audit, atomic import and no partial writes |
| 7 | Classes, scheduling and training | Resource model, booking policy, trainer/availability APIs | Capacity/concurrency, cancellation, privacy and role scope |
| 8 | POS and inventory | Product/stock ownership plus invoice/payment/cash/ledger contracts | Stock valuation, race conditions, returns and financial reconciliation |
| 9 | HR and employee attendance | Identity/Org separation, approved HR feature specs and attendance policies | Sensitive employment/payroll data, contract versioning, seller-vs-collector and finance integration |
| 10 | Notifications, workflow automation and devices | Selected event/outbox design, recipient/audience policy and adapter contracts | Duplicate consumers, retries, privacy, device protocol and production activation approval |
| 11 | AI intelligence | Permission-safe read APIs, data quality, evaluations and governance | Prompt injection, data leakage, hallucinated numbers, provider failure and cost controls |

No page should be built before its data owner, API contract, authorization, branch behavior, error states and acceptance tests are defined. Finance, authentication/security, personal data, payroll, biometric data, production settings and cost-bearing infrastructure retain their separate explicit approval gates.

## 11. Screen-level acceptance matrix

These are minimum acceptance gates for the current screens. They complement, and do not replace, the detailed test suites.

| Screen | Minimum acceptance tests |
|---|---|
| Login / session | Valid and invalid credentials; expired refresh; forced password change; logout clears local session even if network logout fails; member token rejected on staff route |
| Branch selection | Non-OWNER sees only authorized branches; cannot enter without a valid choice; OWNER can switch inside app; non-OWNER cannot switch after entry |
| Overview | report.view gating; summary uses selected branch and branch-local date; no mixed currencies; no false zero on API failure; retry works |
| Reception | Member number and valid QR; ALLOWED and DENIED responses; malformed/expired/replayed QR; required branch; branch history pagination; old-branch delayed response cannot replace new-branch history |
| Members | Search/pagination; create/edit/transfer permission; direct cross-branch ID denied; statement currency and branch visibility; profile deep link; branch switch clears profile; delayed prior-branch response ignored |
| Subscription Register | Branch/home-member scope; filters and pagination; status labels; unauthorized member or subscription ID rejected; no duplicate subscription source |
| Plans & Pricing | OWNER-only plan write; branch price currency matches branch; inactive/unauthorized branch rejected; server response refreshes displayed price |
| Leads | Branch-scoped list/create/update/follow-up; conversion requires lead.manage + member.write; duplicate conversion blocked; conversion does not silently sell or collect |
| Cash & Payments | Open/close session; server-calculated expected cash/difference; collection idempotency; payment detail; same-member/same-currency allocation; over-allocation/refund blocked; reversal audited |
| Invoices | Branch-scoped list/detail; immutable line/total display; print is read-only; no issue/credit-note action unless a future approved API exists |
| Reports | Each report permission-gated; selected branch and date filters; currency separation; branch-limited user cannot request another branch; retry/empty/error states |
| Audit | Branch-scoped read-only filters/pagination; safe rendering of untrusted JSON/text; no mutation controls |
| Import | Dry-run before commit; exact content/branch confirmation; server revalidates; invalid rows do not partially write; permission and branch denial |
| Administration | Branch/assignment scope; grantable role limits; OWNER-only organization operations; schedule timezone/closure validation; password reset forces change; enable/disable takes effect on next request |

### Shared UI acceptance

- Every action has a real API operation and server-side permission.
- Server response determines success; no optimistic false-success state.
- Retry-sensitive writes use idempotency and prevent double submission.
- Loading, empty, validation, forbidden, error and retry states are accessible.
- Keyboard focus, labels, contrast, reduced motion and semantic status text are checked.
- Arabic RTL and English LTR are verified on every changed page; numbers, identifiers, phone numbers, timestamps and currency remain directionally readable.
- Desktop, tablet and mobile viewport behavior is tested; no hover-only action.
- Branch changes invalidate outstanding requests and clear branch-specific selections.
- Financial amounts retain exact decimal and currency context.
- UI visibility is never treated as authorization.

## 12. Current-code match and known gaps

| Blueprint capability | Main evidence at baseline | Result |
|---|---|---|
| React dashboard at /admin/ | frontend/ app, Vite setup and current route composition | Implemented |
| Grouped/collapsible sidebar | frontend/src/App.tsx navigationGroups and sidebar | Implemented |
| Overview with real report summary | DashboardPage calls /reports/summary by branch/date | Implemented for report.view users |
| Role/permission-filtered workspaces | AuthProvider and App.tsx permission gates | Implemented as UI filtering; backend remains authoritative |
| Login-time branch choice for non-OWNER | AuthProvider status select-branch | Implemented |
| OWNER in-app branch switch | switchBranch checks OWNER role | Implemented |
| Member profile deep link | #/members/{UUID} route and MembersPage initialMemberId | Implemented |
| Stale member-profile response protection on branch switch | App.tsx clears deep link; MembersPage request versioning; UI-MEM-03 regression | Implemented in current main |
| Stable member and employee identity QR | Current member API issues a short-lived access QR; no stable staff identity QR proven | Planned / not implemented |
| ZKTeco K40 / future face device integration | No verified live device adapter or protocol integration in current module wiring | Needs verification / future adapter |
| Global search across all records | No global search API/UI in current shell | Planned |
| Scan invocation from every authorized page | Reception accepts member number/QR; cross-page scanner launcher not proven | Planned |
| Full member Flutter app | Member APIs exist; Flutter client not present in repository baseline | API only / app not implemented |
| Staff Flutter app | No staff Flutter client in repository baseline | Not implemented |
| Classes, bookings, PT and training workspace | No corresponding current domain module/UI workflow in current module composition | Planned |
| POS, inventory and purchasing | No current domain module/UI workflow in current module composition | Planned |
| HR employment, contracts, shifts and payroll | HR design references exist; no complete HR module/UI/API proven in current module composition | Planned |
| Internal notification inbox / external delivery | Open proposals exist; no current inbox UI established by this UI baseline | Needs separate event/notification reconciliation |
| Production AI workspace | No current AI dashboard module/API/workspace proven | Planned |
| Full accessibility, RTL/LTR and responsive acceptance | Some mobile and locale behavior exists; exhaustive screen-by-screen acceptance is not established | Partial / needs verification |

## 13. UI documentation and PR reconciliation

### 13.1 Related PRs rechecked against current main

The exact current main is 9c4af27c305a44ca41a8bc4429e309c1cfa8110b. The following open documentation branches still use the older merge base d2a983b697b856258085cda7325f71b6ee9ece4c, which is 104 commits behind current main:

| PR | Purpose | Current comparison to main | Decision |
|---|---|---|---|
| #140 | Current-state UI audit and 18 companion-doc edits | 49 ahead / 104 behind | Do not merge as-is; useful source material only. Its old baseline and companion edits need a fresh review against current code. |
| #167 | Owner-direction addendum | 6 ahead / 104 behind | Keep owner-approved product direction separate from verified current-state facts; do not merge the stale branch as-is. |
| #168 | Open-PR/dependency inventory | 7 ahead / 104 behind | Historical inventory snapshot; not a live PR tracker and not a current main baseline. |
| #169 | UI-00 baseline and PR-lineage reconciliation | 2 ahead / 104 behind | Superseded as a baseline record; its claim that d2a983b is current main is stale. |
| #166 | Owner direction and HR design | 3 ahead / 104 behind | Separate HR/product-direction subject; do not fold HR design into the UI-00 audit. |

The previous CI successes on those branch heads do not establish merge safety against the current main. This document rebuilds the UI-00 facts from current main rather than importing the old branch histories.

### 13.2 Relevant implementation lineage, rechecked

- #143 shared UI primitives: merged.
- #147 subscription register API: merged.
- #148 earlier UI register branch: closed without merge; do not merge as a second implementation.
- #149 consolidated URL-workspace and subscription-register integration: merged.
- #150 plans/pricing workspace: merged.
- #151 branch-isolation regression PR: closed without merge; its required behavior is present through the subsequent consolidated work.
- #152 member-profile deep links: merged as 9c4af27.
- #142 URL-workspace source PR: closed without merge after consolidation; do not reintroduce it as a separate runtime implementation.
- #91 and #98: historical UI direction/blueprint sources with pre-current assumptions. Extract only requirements still valid and not superseded.

### 13.3 Canonical document roles after this reconciliation

- This UI-00 document: current dashboard audit, target dashboard blueprint, screen/API/permission crosswalk and current-code gap register at the stated baseline.
- docs/DOMAIN-RELATIONSHIP-MAP.md: backend data ownership and domain dependencies.
- docs/openapi.json: route/request/response/auth/permission/branch-scope contract.
- src/common/permissions.ts and docs/RBAC-PERMISSION-MATRIX.md: permission registry and role matrix; implementation wins on conflict.
- docs/MASTER-FEATURE-CATALOG.md: feature inventory and lifecycle status; verify its baseline/status against current implementation before treating an old row as current.
- docs/UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md: target IA/design direction; its pre-cutover current-runtime descriptions are historical and must not override this audit.
- docs/DASHBOARD-SCREEN-MAP.md and docs/ADMIN-ACTION-CATALOG.md: legacy detailed screen/action references; their old baseline/status statements must be reconciled before being used as current acceptance evidence.
- docs/UI-001-ADMIN-CONSOLE-AUDIT.md: historical legacy-console audit; it does not describe the current React runtime.
- PR #166 HR addendum: separate HR direction. HR-002E/F are approved design decisions; HR-002G remains proposed. It is not part of this UI-00 deliverable.

Do not create competing maps for the same domain. Future updates should amend the relevant canonical map and update its baseline/evidence in the same coherent PR.

## 14. Scope exclusions and next execution gate

This PR is documentation only. It does not:
- add or change application code, API, OpenAPI, database schema, migrations, permissions or financial policy;
- merge, close, retarget, rebase or force-push any existing PR;
- enable an outbox worker, notification provider, biometric integration or AI provider;
- change secrets, Render configuration, production data or deployment settings;
- authorize production cutover or legacy removal.

**Next implementation gate:** use this blueprint to select one screen/feature slice and write its exact feature contract: domain owner → user task → page/action → API request/response → permission/branch scope → data ownership → validation/error states → events/financial effects → acceptance tests. Do not start a screen whose backend contract or approval gate is missing.

---
**Audit status:** Current-state UI-00 rebuilt from main @ 9c4af27. Target domains remain proposals unless explicitly marked owner-approved. No implementation beyond the code already present on that main commit is claimed.


## ATT-CAL-01 — Attendance calendar and analytics UI

- Member profile: `frontend/src/features/attendance/MemberAttendanceCalendar.tsx` renders a read-only monthly/weekly calendar under `checkin.history.read`.
- Analytics workspace: `frontend/src/features/attendance/AttendanceAnalyticsPage.tsx` renders branch analytics, gender distribution, grouped trends, period-over-period comparison, and authorized branch comparison.
- Navigation and route authorization are registered in `frontend/src/App.tsx` and require `attendance.analytics.read`.
- CSV, Excel-compatible XLS, and print-to-PDF actions are visible only with `attendance.report.export` in addition to analytics read.
