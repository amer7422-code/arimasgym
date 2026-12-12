# ARIMAS GYM — UI-00 Owner Direction Addendum

**Date:** 11 December 2026  
**Repository:** `amer7422-code/arimasgym`  
**Applies to:** Current-state UI-00 audit in PR #140 and product direction in PR #91 / #98  
**Status:** Owner-directed product decisions and proposals; this document is not a duplicate current-state audit and does not claim implementation.

## 1. Why this addendum exists

The repository already contains substantial UI-00 work:
- PR #140 is an open, unmerged candidate containing the post-cutover current-state audit, including current screens, backend ownership, authorization, gaps, source evidence and screen/action/API crosswalk. It is not part of main yet.
- PR #98 contains an earlier dashboard blueprint and legacy retirement plan, but its baseline and route assumptions predate the React cutover to `/admin/`.
- PR #91 records the original owner direction and an earlier audit baseline.

This addendum records the owner's latest product direction and requirements that should be carried into the canonical UI-00/ UI-01 material. It intentionally avoids repeating the full repository audit. When the overlapping documentation is reconciled, keep one current-state audit and one approved target blueprint/addendum rather than several competing UI-00 documents.

## 2. Product architecture — required hierarchy

**Owner-directed principle:**

**One Core – Modular Domains – Unified Experience – Contextual AI**

The product must grow as a connected tree:

`ARIMAS CORE → Domains → Modules → Capabilities → Actions → API / business rules / data ownership / permissions / tests → Screens and UI components`

Do not begin by dividing screens arbitrarily or copying a generic global dashboard. The screen is the last expression of a real business workflow.

### 2.1 ARIMAS CORE

- Organization and branch context.
- Identity, authentication, staff assignments and permissions.
- System and branch settings with explicit scope.
- Audit trail.
- Integration contracts and device adapters.
- Business events and workflow orchestration.
- Shared UI shell and design system.

### 2.2 Target business domains

| Domain | Scope |
|---|---|
| Member Management | Canonical member profile, contact details, status, home branch, notes, history and related records |
| Membership & Sales | Plans, branch pricing, subscriptions, sales, registration, renewals and lifecycle actions |
| Finance | Invoices, collections, cash sessions, accounts, expenses, journal views and financial reporting |
| Access & Attendance | Member entry, access decisions, QR validation, employee attendance and device integration |
| Classes & Scheduling | Class timetable, capacity, bookings, waitlist, rooms and resources |
| Training & Fitness | Trainers, personal training, workout plans, measurements and progress |
| Retail & Inventory | POS, products, stock, warehouses, purchases and suppliers |
| Staff & HR | Employee profile, employment, placements, contracts, shifts, leave, payroll and settlements |
| Reports & Analytics | Operational and financial reporting, branch comparisons and trends |
| AI Intelligence | Dashboard insights, contextual assistant, predictions and supervised operational suggestions |
| Workflow & Integrations | Business rules, events, notifications, tasks, audit, APIs and device adapters |

This is the target product tree, not a statement that every domain exists in `main`.

## 3. Target navigation — grouped by work, not by database tables

The proposed sidebar is domain-based and expandable. Keep it simple; do not expose every action as a top-level navigation item.

1. **Dashboard:** overview, KPIs, alerts and tasks when backed by real services.
2. **Club Management:** members, leads, subscriptions, plans/pricing, sales and registration.
3. **Daily Operations:** reception/access, attendance, classes/schedules, trainers/training, branches/hours.
4. **Finance:** financial overview, invoices/collections, cash sessions, accounts/journals, expenses and finance reports.
5. **Retail & Inventory:** POS, products, stock/warehouses, purchasing and suppliers.
6. **Team Management:** employees, employment/contracts, attendance/shifts/leave, payroll/settlements and system access.
7. **Intelligence:** ARIMAS AI, club analytics, forecasts and recommendations.
8. **System Management:** club/branch settings, users/assignments, audit, integrations and devices.
9. **Personal Account:** account details, language/preferences and active branch subject to owner policy.

Navigation rules:
- A role sees only useful workspaces it is authorized to use.
- Do not show empty future domains or dead links.
- Put less-used functions inside the relevant workspace rather than crowding the sidebar.
- Role workspaces are filtered experiences over one product, not separate duplicated applications.
- Job titles do not grant system permissions.
- Branch scope is enforced by backend APIs and services, not by hiding navigation items.

## 4. Page design and simplicity

Use a consistent page pattern where useful:
- Page title, short purpose and active branch/context.
- Relevant KPIs only, sourced from authorized APIs.
- Search/filter/sort and a clear primary action.
- Main table, list, calendar or workflow.
- Record detail and permitted contextual actions.
- Activity history and related records where meaningful.

Not every page needs every component. Avoid crowded cards, unnecessary tabs, duplicate forms and large forms that combine unrelated tasks. Every visible action must have a real operation, API contract, permission, validation, loading/error/empty states and acceptance test.

Before adding a model, page, setting, permission or action, ask whether the business need is real and whether a simpler design can satisfy it. Simplicity must not weaken security, financial accuracy, auditability or data integrity.

## 5. Canonical records and cross-domain flows

- Members owns the canonical member identity and profile. Finance, Membership, Attendance and Training reference that member; they do not create shadow member records.
- Membership owns subscription lifecycle and entitlement policy. Payment collection and access decisions remain distinct.
- Finance owns invoices, payments and accounting documents. All ledger posting and reversal continue through the single `LedgerService`.
- Identity/Organization owns staff login and system assignments. HR owns employment records and contracts, linked to staff identity; title/placement does not automatically change application permissions.
- Member attendance and employee timekeeping are distinct concepts and policies.
- Inventory owns product stock. POS integrates with Inventory and Finance through explicit contracts; no direct cross-domain table writes.

### Membership sale flow

1. Find or create the canonical member.
2. Select an eligible plan and branch price.
3. Validate and create the subscription.
4. Issue the appropriate invoice.
5. Record payment only when money is actually received.
6. Post the accounting effect through LedgerService.
7. Evaluate access entitlement under the Access policy.
8. Show linked records in the member profile and update reports from authoritative data.
9. Allow AI to analyze the resulting data only within the user's authorization scope.

Cross-domain work may use separate transactions and events. Each boundary must define idempotency, retries, reconciliation and failure recovery; do not imply that all steps are one database transaction.

## 6. Search, barcode and QR behavior

### 6.1 Search and scanning

Owner-directed interaction:
- Show the full global search control on the Dashboard only.
- On other pages, use a compact floating quick-search action rather than a persistent search bar.
- Barcode/QR scanning should be callable from every authorized page without navigating back to Dashboard.
- A scan resolves the identifier and presents the matching record and permitted next actions. It must not silently perform a financial or access mutation.
- Check-in remains an explicit permission-checked operation with a clear ALLOWED/DENIED result, duplicate protection and replay protection.

The current `main` shell audit did not find this full global search/scanner behavior; treat it as a target until implementation and cross-page tests prove it.

### 6.2 Two distinct QR concepts

Do not confuse:
1. **Stable identity code:** a durable code for the member/staff profile and app. It identifies a record but must never grant access by itself.
2. **Short-lived access QR/token:** a signed, expiring, replay-protected credential for an access attempt.

The current member QR implementation is a short-lived signed access token (60-second TTL) with nonce protection. It is not a permanent profile identity code.

Owner-directed target: generate a stable code for each new member and employee, store it with the profile and show it in the member/staff app. Keep access authorization separate.

### 6.3 Devices and biometrics

- Employee attendance may later support app attendance, scanning, fingerprint and face recognition according to role and policy.
- The currently named device is ZKTeco K40 fingerprint terminal. Its exact protocol and live connection have not been verified.
- Prepare a vendor-neutral device adapter boundary; do not hardcode one ZKTeco model/protocol into business rules.
- Future face/fingerprint devices require separate privacy, legal, retention, encryption, fallback and device-protocol review.
- Do not store raw biometric templates in ordinary member or employee profile fields.

## 7. Role-based workspaces

| Role | Main workspace emphasis |
|---|---|
| Owner | Cross-branch performance, finance/operations overview, risks and system governance |
| Branch manager | Assigned branch operations, members, team and branch performance |
| Reception | Member lookup, registration, renewals, check-in and explicitly permitted cash actions |
| Accountant | Invoices, payments, cash sessions, financial reports and audit |
| Trainer | Assigned schedules and permitted member/training context |
| Inventory operator | POS, stock, purchases and suppliers when implemented |
| System administrator | Users, assignments, integrations and system settings within granted permissions |

The current baseline uses fixed roles and permission codes. A custom role builder is not implied by this target. Any role/permission expansion needs a separate need, threat review and server-side authorization tests.

## 8. Contextual AI

AI is a provider-agnostic assistance layer, not a new source of truth.

| Layer | Intended role | Initial authority |
|---|---|---|
| AI Dashboard | Summarize authorized club/branch metrics and exceptions | Read/analyze |
| Contextual AI | Explain the current page or record | Read/analyze current authorized context |
| Predictive AI | Forecast expiry risk, attendance pressure and stock needs | Advisory with uncertainty and data window |
| Operational AI | Suggest tasks and next steps | Suggest; human approval before mutation |
| Management Copilot | Answer management questions over permitted data | Read/analyze only |

AI must respect role and branch scope, expose source/time context where possible, keep the core usable if the provider is unavailable, and never autonomously collect/refund payments, post ledger entries, change balances, grant access or permissions, or mutate employment records.

## 9. HR alignment

The owner-approved HR-002E and HR-002F decisions remain the design baseline:
- Separate employment period, placement and contract.
- Rehire creates a new employment period while preserving the stable employee profile/number.
- Preserve placement history and prevent prohibited overlapping primary placements.
- Job title is separate from system permissions.
- Approved contract changes create a new immutable contract version.
- Compensation supports the approved pay basis and separate allowance/commission components.
- Commission policy is versioned and distinguishes seller from collector.
- Refunds/cancellations reverse financial effects; they do not erase earned history.
- Sensitive payroll/commission data has separate permissions.
- Decimal-safe amounts retain currency; all financial posting goes through LedgerService.

Payroll/advances/deductions/settlements details in HR-002G remain proposals until explicitly approved as a complete design. Do not generate every proposed table before the smallest viable model, APIs, permissions and finance impact are reviewed.

## 10. Acceptance gates for future UI work

Before a screen or feature is accepted:
- It maps to a domain owner and canonical data source.
- Every action maps to a documented API/service and server-side permission.
- Branch and record scope are enforced on the backend.
- Success is shown only after server success; failures and retries are safe.
- Financial workflows preserve Decimal, currency and LedgerService invariants.
- QR identity cannot authorize access; access tokens are signed, expiring and replay-protected.
- Arabic RTL and English LTR are tested.
- Mobile/tablet behavior is usable.
- Dashboard metrics are real, permission-scoped and currency-safe.
- AI retrieval and suggestions obey permissions and cannot bypass human approval for sensitive writes.

## 11. Relationship to UI-00 and next step

After review and merge approval, use PR #140 as the canonical current-state audit and its screen/action/API evidence. Until then, treat it as an open candidate, not as mainline documentation. Use this addendum for the latest owner-directed target requirements. Reconcile PR #98's useful blueprint content only after correcting its pre-cutover `/admin-v2/` assumptions and stale baseline. PR #91 remains historical source material for the original product direction.

Next UI step: produce one reviewed UI-01 Information Architecture that combines the verified current-state map with this target tree. Do not create routes or implement a visual redesign before the UI-01 navigation and role-workspace decisions are approved.

**This addendum changes no code, schema, migrations, CI, secrets, deployment configuration or production data.**
