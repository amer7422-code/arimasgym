# ARIMAS GYM — UI-00 Dashboard & Feature Architecture Audit

**Date:** 11 December 2026  
**Repository:** `amer7422-code/arimasgym`  
**Baseline:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Status:** Audit and product-architecture proposal; not an implementation claim  
**Authority:** Canonical Master Specification v1.2.1 remains the engineering constitution. This document records the UI-00 evidence snapshot and the owner-directed dashboard/product tree. It does not supersede the master specification.

> Evidence labels used throughout:
> - **VERIFIED ON MAIN** — directly observed in source files at the stated baseline.
> - **OWNER-DIRECTED TARGET** — product direction explicitly supplied by the owner; not necessarily implemented.
> - **PROPOSAL** — recommended design requiring review/approval.
> - **NEEDS VERIFICATION** — source-level evidence is incomplete or runtime behavior was not inspected.

---

## 1. Purpose and non-goals

UI-00 establishes a traceable map from the operational core to domains, capabilities, user actions, APIs/data ownership, permissions and screens. It prevents screen-first development, duplicated records and decorative controls.

This is a source and documentation audit. It is not a live production audit: no deployed session, production database, physical ZKTeco device, local worktree or production logs were inspected. No tests were run for this document.

### Product principle

**One Core – Modular Domains – Unified Experience – Contextual AI**

The product tree is:

`ARIMAS CORE → Domains → Modules → Capabilities → Actions → API / Rules / Data / Permissions → Screens / Components`

A screen is the final presentation of a real business capability, not the owner of business logic.

### Simplicity rule

Before adding any entity, page, setting, permission, API or workflow, answer:
1. What real business problem does it solve?
2. Is the same capability already present elsewhere?
3. Can the result be achieved with fewer concepts or steps?
4. Which domain owns the data and business rule?
5. What evidence will prove the action works?

Do not create an independent model merely because a screen needs a tab. Do not add a button without a real action, API contract, permission and failure behavior. Simplicity must not weaken security, financial correctness, auditability or data integrity.

---

## 2. Repository baseline and verified application shape

### 2.1 Stack and application entry points

**VERIFIED ON MAIN**
- Backend: NestJS modular monolith, TypeScript, Prisma and PostgreSQL.
- Backend root module: `src/app.module.ts`; domain composition: `src/domain.modules.ts`.
- Admin frontend: React application under `frontend/`; entry point `frontend/src/main.tsx`; application and navigation shell in `frontend/src/App.tsx`.
- The backend serves the built React app from `admin-v2/` under `/admin/`; `/admin-v2` redirects to `/admin/`. See `src/app.setup.ts`.
- Frontend stack recorded in repository package manifests: React 19, TypeScript, Vite, Tailwind CSS 4 and Lucide.
- Prisma schema currently contains 32 models.

The README and older reconciliation documents contain stale historical statements about the vanilla-JavaScript UI and the earlier React migration status. Those statements must be reconciled in a separate documentation task; they are not evidence of the current UI state.

### 2.2 Backend modules currently registered

**VERIFIED ON MAIN — `src/app.module.ts` and `src/domain.modules.ts`**
- Environment, Prisma, Audit and Auth.
- Organization: branches and staff assignments.
- Finance: cash sessions, payments, invoices, allocations and central ledger service.
- Members and Leads.
- Plans and Subscriptions.
- Attendance / Access.
- Member App API.
- Reports and Audit Logs.
- Imports.
- Outbox primitives and dead-letter operations.

The module registry is the current executable boundary. Product areas listed later as future targets are not thereby implemented.

### 2.3 Current Prisma model inventory

**VERIFIED ON MAIN — `prisma/schema.prisma`**
`Branch`, `BranchOpeningHours`, `BranchClosure`, `BranchCounter`, `User`, `StaffAssignment`, `RefreshToken`, `OtpChallenge`, `IdempotencyKey`, `Member`, `Lead`, `LeadFollowUp`, `Plan`, `PlanBranch`, `PlanBranchPrice`, `Subscription`, `SubscriptionFreeze`, `LedgerAccount`, `JournalEntry`, `JournalLine`, `CashSession`, `Invoice`, `InvoiceLine`, `CreditNote`, `CreditNoteLine`, `PaymentAllocation`, `Payment`, `AccessDecision`, `UsedQrNonce`, `AuditLog`, `OutboxEvent`, `ConsumerInbox`.

The count is 32. There are no employee/HR, payroll, inventory, supplier, class booking, trainer-program, notification-delivery or persistent product-catalog models in this baseline.

---

## 3. Current dashboard and screen inventory

### 3.1 Actual navigation in `frontend/src/App.tsx`

**VERIFIED ON MAIN**

| Current navigation group | Current page | Component | Visibility gate |
|---|---|---|---|
| Overview | Dashboard | `DashboardPage` | Authenticated workspace |
| Club management | Members | `MembersPage` | `member.read` |
| Club management | Leads | `LeadsPage` | `lead.manage` |
| Club management | Import members | `ImportPage` | `import.run` |
| Daily operations | Reception & attendance | `ReceptionPage` | `checkin.record` |
| Finance | Cash & payments | `CashPage` | `cash.session` or `payment.collect` |
| Finance | Invoices | `InvoicesPage` | `invoice.read` |
| Reports & analytics | Reports | `ReportsPage` | `report.view` |
| System & governance | Audit log | `AuditPage` | `audit.read` |
| System & governance | Administration | `AdministrationPage` | `branch.manage`, `plan.manage` or `staff.manage` |

Authentication states also include checking session, anonymous/login, forced password change and branch selection. The branch selector is shown after login when branch selection is required; the current header permits in-session branch switching to the owner only. This is consistent with the owner-directed restriction, subject to server-side authorization.

### 3.2 Existing shell capabilities

**VERIFIED ON MAIN**
- Collapsible desktop sidebar and mobile navigation drawer.
- Five grouped navigation sections plus Overview.
- Arabic/English locale switch and document direction change.
- Active branch label for non-owner users.
- Owner-only branch switcher in the header.
- Logout and session/authentication state screens.
- Navigation items are filtered by the frontend permission map.

**NOT FOUND IN THE REVIEWED SHELL**
- Global search field on Dashboard.
- Floating quick-search control on other pages.
- Always-available barcode/QR scan handler across all pages.
- Notification center.
- Task center.
- Role-configurable Dashboard cards.
- Contextual AI assistant.
- Dedicated Staff App UI.

These are gaps against the owner-directed target, not defects to patch blindly. Each requires a feature specification and backend contract.

### 3.3 Current page-to-backend map

| Current screen | Backend owner | Existing API family (README route summary) | Key permissions | Notes |
|---|---|---|---|---|
| Dashboard | Reports + domain summaries | `GET /reports/summary`, plus dashboard-specific data calls to verify | `report.view` and data-specific access | **NEEDS VERIFICATION:** inspect component requests and per-widget permissions before treating all KPIs as available. |
| Reception | Attendance / Access, Members, Subscriptions | `POST /check-ins`, `GET /check-ins?branchId=` | `checkin.record` plus server-side access rules | Member lookup/QR and check-in path; inspect exact component action flow. |
| Members | Members | `GET/POST /members`, `GET/PATCH /members/:id`, transfer and statement | `member.read`, `member.write` | Single source for member identity; no duplicate member records in finance or attendance. |
| Leads | Members/CRM | `GET/POST /leads`, patch, follow-ups, convert | `lead.manage` | CRM pipeline automation is not evidenced. |
| Cash & payments | Finance | `GET/POST /payments`, refund, cash session list/open/close | `payment.collect`, `payment.refund`, `cash.session` | All ledger posting stays in LedgerService. |
| Invoices | Finance | Invoice, credit note and allocation controllers | `invoice.read`, `invoice.issue`, `credit_note.issue`, `payment.allocate` | Exact route list must be confirmed from controllers/DTOs before new UI work. |
| Reports | Reports | summary, expiring, debtors, trial balance | `report.view` | Currency and branch filters must remain server-authorized. |
| Audit | Audit / Reports | `GET /audit-logs` | `audit.read` | Read-only audit view; never edit or delete audit records from UI. |
| Import members | Imports | `POST /imports/members` | `import.run` | Preserve dry-run/commit and idempotency/validation behavior. |
| Administration | Org + Subscriptions configuration | `GET/POST /branches`, `GET/POST /staff`, assignments, plans | `branch.manage`, `staff.manage`, `plan.manage` | It is currently a combined page; future separation only if usability or permissions require it. |

Route summaries above are navigation aids, not complete API contracts. Before implementation, inspect controller DTOs, service rules, response types, branch scoping, idempotency and tests. Never invent a route from a page label.

---

## 4. Target product tree — owner-directed architecture

**OWNER-DIRECTED TARGET — NOT A CLAIM OF CURRENT IMPLEMENTATION**

### 4.1 ARIMAS CORE

Shared platform capabilities used by all domains:
- Organization and branches.
- Identity, authentication and sessions.
- Roles, permissions and branch/data scope.
- System and branch settings.
- Audit trail.
- Integration contracts and device adapters.
- Business events and workflow orchestration.
- Shared UI design system and application shell.

Core owns cross-cutting invariants. It must not become a generic dumping ground for unrelated business features.

### 4.2 Business domains

| Domain | Primary modules / capabilities | Current baseline |
|---|---|---|
| Member Management | Member profile, contact data, membership history, notes, transfer, status, related activity | Core profile/API/UI present; richer media, merge and full timeline need assessment |
| Membership & Sales | Plans, branch prices, subscriptions, freeze, cancellation, renewals, sales, invoices | Plans/subscriptions and sales present; complete lifecycle and UI coverage need reconciliation |
| Finance | Cash sessions, payments, refunds, invoices, credit notes, allocations, ledger, expenses, reporting | Finance core and invoice models/controllers present; expenses and broader accounting workflows need assessment |
| Access & Attendance | Member check-in, access decision, QR, manual scan, staff attendance, device adapters | Member access/check-in present; staff timekeeping and device integration absent |
| Classes & Scheduling | Class calendar, capacity, reservations, waitlist, trainer/resource schedule | Not present in current baseline |
| Training & Fitness | Trainer profiles, workout plans, measurements, progress, personal training | Not present in current baseline |
| Retail & Inventory | POS, products, SKUs, stock, warehouses, suppliers, purchase orders | Not present in current baseline |
| Staff & HR | Employee profile, employment periods, placements, contracts, shifts, leave, payroll | Staff login/assignments present; HR lifecycle/payroll absent |
| Reports & Analytics | Role-aware KPIs, operational/financial reports, trends, exports | Existing reports partial; future analytics breadth not implemented |
| AI Intelligence | Dashboard insights, contextual copilot, predictive signals, approved operational suggestions | Not present as a product capability in current baseline |
| Workflow & Integrations | Rules, events, notifications, tasks, API integrations, devices, audit | Audit and Outbox primitives exist; reliable dispatcher/notifications/task engine not proven complete |

### 4.3 Domain ownership and source-of-truth rules

- Member identity and member profile are owned by Members. Subscriptions, Finance, Attendance and Training reference the member; they do not create shadow member profiles.
- Subscription and entitlement state is owned by Membership/Access policies. Payment status does not by itself grant entry.
- Financial documents and payments are owned by Finance. Ledger posting and reversal happen only through `LedgerService`.
- Staff account/login and system assignments remain in Identity/Org. HR employee/employment records are separate business records linked to staff identity; job title does not grant system permission.
- Attendance records for members and employees are separate concepts and policies.
- Product stock is owned by Inventory; a POS sale must call inventory/finance contracts rather than writing their tables directly.
- Notifications and audit are cross-domain projections/records, not alternate sources of business truth.
- No cross-domain direct table writes. Use an explicit service/API/event contract and document consistency/retry behavior.

---

## 5. Proposed dashboard navigation — simple, role-aware and expandable

**PROPOSAL based on the owner direction.** Preserve the current shell and migrate groups incrementally; do not replace it with a new application.

1. **لوحة التحكم**
   - نظرة عامة.
   - مؤشرات الأداء.
   - التنبيهات والمهام (only after real notification/task services exist).

2. **إدارة النادي**
   - الأعضاء.
   - العملاء المحتملون.
   - الاشتراكات.
   - الخطط والأسعار.
   - التسجيل والمبيعات.

3. **التشغيل اليومي**
   - الاستقبال والحضور.
   - الحصص والجداول.
   - التدريب والمدربون.
   - الفروع وساعات العمل.

4. **الإدارة المالية**
   - النظرة المالية.
   - الفواتير والتحصيل.
   - الصناديق والمدفوعات.
   - الحسابات والقيود.
   - المصروفات (when specified and implemented).
   - التقارير المالية.

5. **المتجر والمخزون**
   - نقطة البيع.
   - المنتجات.
   - المخزون والمستودعات.
   - المشتريات والموردون.

6. **إدارة الفريق**
   - الموظفون.
   - التوظيف والعقود.
   - الحضور والورديات والإجازات.
   - الرواتب والتسويات.
   - الأدوار والصلاحيات (system access remains owned by Core/Identity).

7. **الذكاء والتحليلات**
   - مساعد ARIMAS AI.
   - تحليلات النادي.
   - التوقعات والتوصيات.

8. **إدارة النظام**
   - إعدادات النادي.
   - إعدادات الفروع.
   - المستخدمون والتعيينات.
   - سجل التدقيق.
   - التكاملات والأجهزة.

9. **الحساب الشخصي**
   - بيانات الحساب.
   - اللغة والتفضيلات الشخصية.
   - الفرع النشط (as allowed by owner policy).

Navigation rules:
- Show only pages/actions that the role can use; the backend remains the final authorization authority.
- Keep the main navigation at domain level. Put sub-functions inside the relevant page/workspace, not all in the sidebar.
- Do not show empty future sections or dead links. A domain appears when at least one useful, implemented capability is available to that role.
- Keep one coherent shell and shared components; role workspaces are filtered views, not separate copies of the product.
- Branch scope must be enforced in every API, not inferred from a selected UI branch.

---

## 6. Page patterns and interaction rules

### 6.1 Reusable page anatomy

Use only the elements that help the specific task:
1. Page header: title, short purpose, active branch/context.
2. Optional KPI strip: only trusted metrics available to the user's permissions.
3. Toolbar: search, filters, sort, primary action.
4. Main work area: table, list, calendar or focused workflow.
5. Detail view: canonical record data and related records.
6. Action area: permitted actions with clear confirmations for sensitive changes.
7. Activity timeline: sourced from audited/domain events, not fabricated client-side.
8. Related records: links to source-owned records, not duplicated data.

Not every page needs all eight elements. Avoid oversized dashboards, excessive cards, redundant tabs and forms that collect unrelated details at once.

### 6.2 Unified member profile

The member profile is the canonical place to view member-owned identity/contact data and links to:
- Subscriptions and entitlement history.
- Invoices, payments and account statement (permission-gated).
- Visits/access decisions.
- Leads/conversion history where applicable.
- Training/measurements when that domain exists.
- Notes, files and timeline only after their ownership, privacy and audit rules are defined.

Related domains expose their own records through contracts. A member profile must not copy or own the finance ledger, access decision or subscription state.

### 6.3 Search and scanning — owner-directed interaction

- Global search appears as a full search control on Dashboard only.
- On other pages it becomes a compact floating quick-search action, not a persistent large search bar.
- Barcode/QR scanning should be available as a global action from any authorized page, without requiring the user to navigate back to Dashboard.
- A scan must be context-aware: resolve the identifier, show the matched entity and allowed next actions; never silently perform an unrelated financial or access mutation.
- Check-in should remain a deliberate, permission-checked operation with a clear success/failure result and duplicate/replay protection.
- Keyboard-wedge scanners and camera scanning are different input adapters; device/browser support and permission prompts require testing.
- **Current status:** these global search/scan behaviors were not found in the reviewed `App.tsx` shell. They are target requirements, not implemented claims.

### 6.4 Member and staff QR identity

Keep two distinct concepts:
- **Stable identity code:** durable member/staff identifier shown on the person's profile/app; it is not a bearer credential and must not grant access by itself.
- **Access token/QR:** short-lived, signed, replay-protected credential used for an access attempt.

**VERIFIED ON MAIN:** member QR generation currently creates a signed, short-lived token (60-second TTL) with a nonce and verification logic. `UsedQrNonce` exists in the schema. This is not the same as a permanent profile QR.

**OWNER-DIRECTED TARGET:** generate an identity code for every new member and employee, store it with the profile, and show it in the member/staff app. Keep the ability to use QR, fingerprint or face recognition as alternative identification methods in future.

Security/privacy constraints:
- Do not use a permanent QR as an authorization token.
- Do not store raw fingerprint/face templates in ordinary profile fields.
- Biometric processing, legal basis, retention, vendor protocol, encryption and fallback require a separate security/privacy/device review.
- ZKTeco K40 is the currently named fingerprint device, but its exact protocol and live integration have not been verified.
- Future ZKTeco face/fingerprint support must use a device-adapter boundary; do not hardcode one device protocol into Attendance domain rules.

---

## 7. Role workspaces and permissions

### 7.1 Current role-to-permission facts

**VERIFIED ON MAIN — `src/common/permissions.ts`**

| Role | Current permissions (summary) |
|---|---|
| OWNER | All current permission codes |
| BRANCH_MANAGER | Staff management; member/lead; subscription sale/freeze/cancel; discounts; payments/refunds/invoices/allocations; cash; check-in; reports; imports; audit |
| RECEPTIONIST | Member read/write; leads; subscription sale/freeze; payment collection; invoice read; cash session; check-in |
| ACCOUNTANT | Member read; payment collect/refund; invoice read/issue; credit note; allocations; cash session; reports; audit |
| TRAINER | Member read |
| KIOSK | Check-in |

Current permission codes:
`branch.manage`, `staff.manage`, `member.read`, `member.write`, `lead.manage`, `plan.manage`, `subscription.sell`, `subscription.freeze`, `subscription.cancel`, `discount.apply`, `payment.collect`, `payment.refund`, `invoice.read`, `invoice.issue`, `credit_note.issue`, `payment.allocate`, `cash.session`, `checkin.record`, `report.view`, `import.run`, `audit.read`.

The current model is fixed roles mapped to permissions in code; it is not a configurable custom-role builder.

### 7.2 Target role workspaces

| Role | Default workspace emphasis | Must not imply |
|---|---|---|
| Owner | Cross-branch overview, financial/operational performance, risks, settings | Automatic authority for an AI agent to post or alter records |
| Branch manager | Branch operations, members, team and branch KPIs | Access to branches outside assigned scope |
| Reception | Member lookup, registration, renewals, check-in, cash actions explicitly permitted | Payroll, ledger administration or unrestricted reports |
| Accountant | Invoices, collections, cash sessions, financial reports and audit | Editing member access rules or staff employment |
| Trainer | Assigned training/member context and schedule when implemented | Access to financial/member sensitive data without permission |
| Inventory operator | POS/stock/purchases when those domains exist | Finance ledger or HR access by default |
| System administrator | Users, assignments, integration and system settings as authorized | Owner-only financial or organization powers merely due to job title |

### 7.3 Authorization requirements

- UI visibility is a usability aid only. Backend guards and service-level scope checks decide access.
- Evaluate permission and branch scope together for each record/action.
- Do not assume that a role with a permission in one branch has it in every branch.
- Sensitive writes require audit, validation, idempotency where appropriate and negative tests.
- Job title, employment placement and HR manager status do not automatically map to application roles.
- Proposed new roles/permissions must be justified by a real workflow and reviewed against current fixed-role policy before adding codes.

---

## 8. Cross-domain workflow map

### 8.1 Sell a membership

1. Reception/authorized seller finds or creates the canonical Member.
2. Membership selects a valid Plan and branch price.
3. Subscription service validates eligibility, dates, policy and branch.
4. Finance issues the appropriate invoice/document.
5. Payment collection records the actual received amount; it is not assumed from subscription creation.
6. Finance posts the accounting effect through the single LedgerService.
7. Access/Entitlement evaluates the purchased right; payment and access remain separate states.
8. Member profile shows links to subscription, invoice, payment and visit history.
9. Reports update from authoritative data; AI may analyze only after the source data is available and authorized.

Do not force every step into one database transaction if boundaries require separate commits. Specify idempotency, events, retries and reconciliation for cross-module consistency.

### 8.2 Member check-in

1. Resolve manual lookup or QR.
2. Verify token/identity, member state, subscription entitlement, branch and access policy.
3. Record the access decision and visit outcome.
4. Prevent QR replay and duplicate requests.
5. Show a clear result and reason; never convert a denied decision into an allowed one in the UI.
6. Expose visit history in the canonical member profile.

### 8.3 Employee attendance (future)

1. Resolve staff identity and active employment/placement.
2. Authenticate the selected method (app, stable staff ID + short-lived challenge, device event or approved biometric adapter).
3. Verify staff permission, branch assignment, shift policy and allowed location policy.
4. Record the attendance event with source/device metadata and audit trail.
5. Apply correction through a reviewed, approved adjustment workflow; never silently rewrite history.

Member attendance and employee timekeeping must not share one ambiguous attendance table or policy.

### 8.4 Payroll (future)

1. Prepare payroll period and snapshot source inputs.
2. Calculate from approved contract, attendance, allowances, commissions and adjustments.
3. Review exceptions.
4. Approve payroll.
5. Post through LedgerService only.
6. Record disbursement and reconciliation separately from member payment collection.
7. Close the period with immutable history and auditable correction/reversal paths.

HR-002E and HR-002F are owner-approved design decisions in discussion; HR-002G payroll design remains a proposal pending explicit approval. Do not generate all proposed HR tables automatically. Prefer the smallest viable data model after API, permissions and finance impact review.

---

## 9. AI experience and governance

**OWNER-DIRECTED TARGET — no AI product module is verified as implemented on this baseline.**

AI is a contextual capability, not a separate source of truth.

| AI layer | Intended experience | Initial authority |
|---|---|---|
| AI Dashboard | Summarize authorized daily/branch KPIs and exceptions | Read/analyze |
| Contextual AI | Explain the current member, subscription, finance or operations page | Read/analyze current authorized context |
| Predictive AI | Estimate expiry risk, attendance pressure or stock needs | Advisory; show data window and uncertainty |
| Operational AI | Suggest tasks or next steps | Prepare suggestions; human approval before mutation |
| Management Copilot | Answer management questions over permitted data | Read/analyze; permission and branch scoped |

Mandatory boundaries:
- Provider-agnostic architecture; no business rule depends on one model vendor.
- Respect the signed-in user's role, permission and branch scope for every retrieval.
- No AI autonomous payment collection, refund, ledger posting, balance mutation, entitlement change, staff permission grant or access decision.
- Show source/time window and explain uncertainty for metrics/predictions.
- Keep the core product functional if an AI provider is unavailable.
- Log AI-triggered suggestions and approved actions; never treat generated text as authorization.
- Do not expose payroll, personal or sensitive data to a user without explicit permission.

---

## 10. Dashboard metrics and role-based configuration

**PROPOSAL**
- Dashboard widgets are chosen from a small catalog of server-backed metrics.
- Each widget declares: owner domain, API/data source, required permission, branch scope, currency behavior, time window, refresh behavior, empty/error state and acceptance test.
- Users may personalize visible widgets within an owner-approved set; personal preference cannot broaden access.
- Owner may compare authorized branches; branch manager sees assigned branch scope; reception sees operational queue and today's check-ins; accountant sees finance metrics; trainer sees assigned schedule/member context when implemented.
- Do not invent sample numbers in production. Empty data must display a truthful empty state.
- Currency-specific values must never be added across currencies without explicit conversion policy and timestamp.

---

## 11. UI-00 acceptance criteria and audit tests

UI-00 is accepted only when the following evidence exists. This document records the baseline but does not claim that runtime tests have passed.

| ID | Acceptance condition | Evidence required |
|---|---|---|
| UI00-AC-01 | Every visible navigation item maps to a real page and a permission | App navigation + role matrix |
| UI00-AC-02 | Every primary action maps to a real API/service operation | Component-to-controller trace |
| UI00-AC-03 | No button reports success without server success | UI tests for success/failure |
| UI00-AC-04 | Direct API calls cannot bypass branch scope | Negative API tests for out-of-scope IDs |
| UI00-AC-05 | Member profile references one canonical Member | Data ownership + integration tests |
| UI00-AC-06 | Subscription sale links invoice/payment/ledger/access correctly | Workflow integration test and reconciliation |
| UI00-AC-07 | Financial values use decimal-safe server responses and currency labels | DTO/schema tests and UI formatting tests |
| UI00-AC-08 | QR identity code cannot itself authorize entry | Security tests distinguishing stable ID from signed token |
| UI00-AC-09 | QR replay/expiry/invalid signature are rejected | Existing and additional attendance tests |
| UI00-AC-10 | Search and scan work according to the global interaction contract | Keyboard scanner, camera permission and cross-page UI tests |
| UI00-AC-11 | UI permission filtering matches backend authorization | Role-by-action positive and negative tests |
| UI00-AC-12 | Arabic RTL and English LTR work on all supported pages | Visual/component tests in both directions |
| UI00-AC-13 | Mobile/tablet navigation and critical workflows remain usable | Responsive viewport tests |
| UI00-AC-14 | Dashboard widgets show no unauthorized or fabricated data | API scope tests + empty/error-state UI tests |
| UI00-AC-15 | AI responses cannot mutate protected records or leak cross-branch data | Tool-policy tests and authorization tests |
| UI00-AC-16 | Every new feature includes loading, empty, error, conflict and duplicate-submit behavior | Feature acceptance checklist |

---

## 12. Dependency-aware delivery plan

| Phase | Deliverable | Prerequisite / gate | Status |
|---|---|---|---|
| UI-00 | Current dashboard and feature architecture audit | Source inventory and evidence labels | This document; review required |
| UI-00B | Main vs open PR reconciliation | Current main HEAD and PR diffs/dependencies | Pending |
| UI-01 | Approved Information Architecture and navigation map | UI-00 accepted; resolve duplicate/stale docs | Pending |
| UI-02 | Design System tokens and reusable primitives | UI-01; Arabic/English and responsive rules | Existing React primitives first; audit needed |
| UI-03 | App Shell consolidation | UI-02; route and permission contracts | Shell exists; search/scan/notifications gaps |
| UI-04 | Dashboard widgets and role workspaces | Metrics API ownership and scope tests | Partial/current Dashboard exists |
| UI-05 | Members and Membership workspaces | Existing APIs and workflows reconciled | Current pages exist; deepen incrementally |
| UI-06 | Finance workspace | Invoice/payment/ledger contract and financial tests | Finance pages/core exist |
| UI-07 | Access and attendance | Access policy, QR distinction, staff attendance design | Member path exists; staff/device future |
| UI-08 | HR, Retail, Classes, Training and Reports expansion | Domain models/contracts and role matrix | Mostly future domains |
| UI-09 | Workflow, notifications and integrations | Reliable dispatcher, event contract, retry/dead-letter ops | Primitives exist; runtime completeness needs proof |
| UI-10 | Contextual AI | Permission-aware retrieval, provider adapter, audit and human approval | Future |
| UI-11 | Responsive/accessibility hardening | Feature workflows stable | Ongoing requirement |
| UI-12 | Staged release and operations acceptance | CI, backup/restore, monitoring, rollback and explicit release approval | Not assessed in this audit |

No phase authorizes a production deployment, destructive migration or merge by itself.

---

## 13. Known documentation and repository reconciliation items

1. README status date is older than this baseline and its "ten modules built and tested" wording needs a current evidence-backed status update.
2. The canonical master specification Part 4 describes the earlier vanilla-JS frontend state. It conflicts with current React code and `src/app.setup.ts`. Update it through a reviewed documentation PR; do not silently rewrite the canonical constitution.
3. `MAIN-RECONCILIATION-v1.2.1.md` uses older baselines and reports a different UI/schema state. A fresh main reconciliation is required.
4. `EXECUTION-BACKLOG-v1.2.1.md` contains old baseline SHAs and historical PR reconciliation claims. Refresh only after comparing every open PR to current main.
5. Open PRs #82, #91, #98 and #140 concern overlapping architecture/UI documentation. Review their diffs before creating duplicate blueprint documents or merging any of them.
6. Open PR #166 contains the owner-direction and HR design addendum but is not part of main. This UI-00 document is a separate draft so that the two topics can be reviewed independently.
7. Outbox storage primitives and owner-facing dead-letter operations are present; a continuously running dispatcher/worker and complete notification delivery must not be claimed without runtime/module/worker evidence.
8. The current UI shell does not yet implement the requested global search, floating quick search, global scanner, notification/task center or contextual AI.

---

## 14. Files reviewed for this audit

- `README.md`
- `src/app.module.ts`
- `src/domain.modules.ts`
- `src/app.setup.ts`
- `src/common/permissions.ts`
- `src/auth/staff-scope.ts`
- `src/attendance/qr.ts`
- `src/events/outbox.controller.ts`
- `src/finance/ledger.service.ts`
- `frontend/src/main.tsx`
- `frontend/src/App.tsx`
- `prisma/schema.prisma`
- `docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`
- `docs/MAIN-RECONCILIATION-v1.2.1.md`
- `docs/EXECUTION-BACKLOG-v1.2.1.md`

This file list is a review trail, not a claim that every line in each file or every endpoint has been exhaustively audited.

---

## 15. Decision record and next gate

**Recommended decision:** accept the product-tree principle and the evidence-based UI-00 baseline as the starting point for UI-01. Keep the current React application and existing domain APIs. Do not start a UI rewrite.

Before UI-01:
1. Reconcile the overlapping open PRs and stale documentation.
2. Confirm the complete current page/component inventory, including nested page actions.
3. Build a page → action → API → service → data owner → permission → test matrix.
4. Review the target navigation labels and role workspaces against actual workflows.
5. Approve UI-01 information architecture before changing routes or adding pages.

**No code, schema, migrations, CI workflows, secrets, production configuration or deployment settings were changed as part of UI-00.**
