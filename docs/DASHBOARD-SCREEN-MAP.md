# Dashboard Screen Map — Current Admin Console

> **Freshness and runtime correction — 29 December 2026:** The current employee UI source on the audited main baseline `6fa1b61cb8116399e3fdd94e74e4875ab7a89cec` is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4); build output is served from `admin-v2/` at `/admin/`. `admin/` plain-JavaScript references describe the legacy console/fallback, not the current source of truth. The screen/action rows and old PR references below are historical until individually reconciled with current frontend routes, API contracts, permissions and browser tests. A screen being listed does not prove production availability.


**Baseline:** `main @ 1e44a71a8d3834a47b0936624598af1516b08289`  
**Historical runtime snapshot:** the older baseline used `admin/index.html` + `admin/app.js` (plain browser JavaScript); do not treat this as the current UI source or assume it remains an active fallback.  
**Current source/runtime on the audited baseline:** React + TypeScript + Vite + Tailwind CSS v4 source is in `frontend/`; its build output is `admin-v2/`, served at `/admin/`. Production availability requires separate deployment evidence.  
**MEM-PKG-04 feature-branch extension:** PR #173 adds an OWNER-only Membership Policies workspace at `#/system/membership-policies`; this is not yet part of `main`.

| Screen ID | Screen | Permission | API contracts | Real actions | Status |
|---|---|---|---|---|---|
| ADM-LOGIN | Staff login | Public login route; authenticated staff audience | `POST /auth/staff/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` | Sign in, refresh session, logout (local logout completes even if network is down) | Implemented |
| ADM-RECEPTION | Reception / check-in | `checkin.record` for recording; `checkin.history.read` for history | `GET /check-ins?branchId=...`, `POST /check-ins` | Scan/type member number or QR, record access decision, refresh today's list | Implemented |
| ADM-MEMBERS | Members | `member.read`; edit/transfer require `member.write` | `GET /members?branchId=&page=&pageSize=&q=`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer`, `GET /members/:id/statement` | Branch-scoped search, server pagination, create, view, edit, transfer with confirmation, currency-labelled statement, sell subscription, collect payment | React workflows merged in PRs #100 and #103; legacy Members tab retirement remains Draft PR #107. Production legacy tab remains active |
| ADM-LEADS | Leads | `lead.manage`; conversion also requires `member.write` | `GET /leads?branchId=`, `POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/follow-ups`, `POST /leads/:id/convert` | Create, follow up, update status, convert to member | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| ADM-CASH | Cash & payments | `payment.collect`, `payment.refund`, `payment.allocate`, `cash.session` | `GET/POST /cash-sessions`, `POST /cash-sessions/:id/close`, `GET/POST /payments`, `GET /payments/:id`, `POST /payments/:id/refund`, `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | Open/close cash session, review paginated session history and close reconciliation, inspect receipt and active allocations, allocate same-member/same-currency credit, reverse an allocation, refund payment | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| ADM-INVOICES | Invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=`, `GET /invoices/:id` | List and inspect issued invoices; print an immutable invoice copy with member, branch, line, discount, tax, total and currency details | React UI-08 in Draft PR #110; CI run 561 passed. Legacy remains active; invoice issue/credit-note issue remain unavailable without backend write contracts |
| ADM-AUDIT | Audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Branch-scoped read-only audit history, entity/entity ID filters, pagination and safe JSON detail viewer | React UI-09 in Draft PR #111; CI run 563 passed. Legacy remains active |
| ADM-REPORTS | Reports | `report.view` | `GET /reports/summary?from=&to=&branchId=`, `GET /reports/expiring?days=7&branchId=`, `GET /reports/debtors?branchId=`, `GET /reports/trial-balance?branchId=` | Date-range summary, expiring subscriptions, debtors and per-currency trial balance; financial values remain separated by currency | React UI-10 in Draft PR #112; CI run 571 passed. Legacy remains active |
| ADM-IMPORT | Member import | `import.run` | `POST /imports/members` | CSV upload/paste, branch ID and dry-run flag; exact-content successful dry-run required before commit; server revalidates atomically | React UI-11 in Draft PR #113; CI run 572 passed. Legacy remains active |
| ADM-ADMIN | Administration | `branch.manage`, `plan.manage`, `staff.manage` by action | Branch, schedule/closure, plan/branch-price and staff management APIs | Branch create/edit, hours/closures, plans/prices, staff profiles/assignments/status/password; owner/manager authority and confirmations enforced by server | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| SEC-RBAC-ROLES | Roles & permissions (`#/system/roles`) | `role.manage` for all branches (OWNER by default) | `GET /roles/permissions`, `PUT /roles/{role}/permissions`, `POST /roles/{role}/permissions/reset`, `POST /roles`, `POST /roles/{id}/clone`, `DELETE /roles/{id}` | Pick a role; every permission is shown in its group with its Arabic name and explanation and where its value comes from; switch permissions on or off for the organization or one branch (branch level only for BRANCH permissions) with a required reason; reset; create, clone and delete custom roles. OWNER and KIOSK are read-only | SEC-RBAC-01 step 2, stacked on PR #190. Assigning custom roles to staff is a later step |
| MEM-POLICY | Membership policies | `membership.policy.manage` (OWNER-only) | `GET/POST /membership-policies`, `GET /membership-policies/{id}`, `GET/POST /membership-policies/{id}/versions` | List/filter policies, create organization-wide or branch-scoped DRAFT, inspect current version and immutable history, compare a prior version against the current one, and create the next immutable draft version | React workspace in MEM-PKG-04 PR #173; CI run 49108904495 passed on feature branch. No approvals, activation or policy evaluation |
| PKG-LIST | Packages › Package list (`#/plans`) and Add package (`#/plans/new`) | `plan.manage`; edit, toggle and branch prices: OWNER, or the package's own branch | `GET /plans?branchId=&includeInactive=true`, `POST /plans`, `PATCH /plans/{id}`, `PUT/DELETE /plans/{id}/branch-prices/{branchId}` | «الباقات» Bento workspace: header with «إنشاء باقة» and «طباعة قائمة الأسعار» (active packages at the branch sale price, printable window); statistics (total, active, inactive, average branch sale price); search by name or price, status and ownership filters; package cards with sale price (and base price when different), duration, sessions, freeze limit, access scope, active switch (`PATCH isActive`), preview, edit, duplicate. Create/edit form in cards (details, features & limits, price & duration with 30/90/180/365 shortcuts); edit shows the new-subscriptions-only notice; duration, sessions, access and currency are fixed after creation; branch prices in the edit view (OWNER, organization-wide packages) | Implemented (PKG phase 1; replaces UI-MEM-02 «خطط الاشتراك والأسعار») |
| STORE-PRODUCTS | Store › Products (`#/store/products`) | `product.read`; add `product.create`; edit, images and barcodes `product.update`; delete/restore `product.delete` | `/catalog/products*`, `GET /catalog/units`, `GET /catalog/categories` | Welcome card «إدارة المنتجات», add product, open categories, search by name/code/barcode, category filter, preview, edit (details, price, units, visibility, images, barcodes), delete (archive) and restore ; stock badge per product, low-stock count and stock filter (`stock.read`), stock section in the product dialog: opening balance, add/remove with reason, low-stock level (`stock.adjust`), movement history | Implemented (APP-007 phases 1–2) |
| STORE-POS | Store › Point of sale (`#/store/pos`), also a home quick action | `pos.sell` + `product.read`; discount `pos.discount`; member search `member.read` | `POST /pos/sales`, `GET /catalog/products`, `GET /catalog/categories`, `GET /members` | Card «نقطة البيع», product search by name/code, a scanned barcode goes straight into the cart, category filter, product cards with stock badge (out of stock disabled), cart with quantity steppers, walk-in or member customer, whole-sale discount (amount or %), payment method (cash needs an open cash session), reference, live totals, «إتمام البيع» with one Idempotency-Key per cart, confirmation with invoice and receipt numbers; «قائمة نقطة البيع» side menu (held orders, and Orders / Products / Cash only when the user may open them, branch drawer state with `cash.session`, low-stock count with `stock.read`, the user's name); «تعليق الطلب» and «الطلبات المعلقة» (held carts shared across authorized devices in the same branch, resumed at current prices; `GET /catalog/products/{id}`) | Implemented (APP-007 phase 3; menu and held orders: POS update phase A) |
| STORE-ORDERS | Store › Orders (`#/store/orders`) | `order.read`; cancel `pos.cancel` | `GET /pos/sales`, `GET /pos/sales/{id}`, `POST /pos/sales/{id}/cancel` | Card «إدارة الطلبات», search by invoice/receipt/member, status and date filters, list (customer or «زبون عابر», cashier, payment, total, status), order dialog with lines, discount and payment; whole-sale cancellation with reason showing credit note and refund receipt | Implemented (APP-007 phase 3) |
| STORE-CATEGORIES | Store › Categories (`#/store/categories`) | `product.read`; add/edit/delete `category.manage` | `/catalog/categories*` | Card «إدارة الفئات», add section, search, nested list with edit and delete (archive when empty) | Implemented (APP-007 slice 1) |

## Current main route inventory — source-verified

**Source:** `frontend/src/App.tsx` blob `1a5477282d71be290f1cb0a0d3be4bafb0336d47` on main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec. The application declares 47 static section routes plus two dynamic route patterns: member profile and employee file. This is a route/component inventory, not proof that every role can see every route or that production serves this exact build. Permission visibility is computed in the application; the backend remains authoritative.

| Section key | Current route | React component | Source file |
|---|---|---|---|
| `home` | `#/` | `DashboardPage` | `frontend/src/features/dashboard/DashboardPage.tsx` |
| `reception` | `#/reception` | `ReceptionPage` | `frontend/src/features/reception/ReceptionPage.tsx` |
| `members` | `#/members` | `MembersPage` | `frontend/src/features/members/MembersPage.tsx` |
| `memberCreate` | `#/members/new` | `AddMemberPage` | `frontend/src/features/members/AddMemberPage.tsx` |
| `followUps` | `#/club/follow-ups` | `FollowUpsPage` | `frontend/src/features/members/FollowUpsPage.tsx` |
| `expiring` | `#/club/expiring` | `ExpiringSubscriptionsPage` | `frontend/src/features/members/ExpiringSubscriptionsPage.tsx` |
| `subscriptionSettings` | `#/plans/subscription-settings` | `SubscriptionSettingsPage` | `frontend/src/features/packages/SubscriptionSettingsPage.tsx` |
| `subscriptions` | `#/subscriptions` | `SubscriptionsRegisterPage` | `frontend/src/features/subscriptions/SubscriptionsRegisterPage.tsx` |
| `plans` | `#/plans` | `PackagesPage` | `frontend/src/features/packages/PackagesPage.tsx` |
| `packageCreate` | `#/plans/new` | `PackagesPage (create state)` | `frontend/src/features/packages/PackagesPage.tsx` |
| `leads` | `#/leads` | `LeadsPage` | `frontend/src/features/leads/LeadsPage.tsx` |
| `cash` | `#/finance/cash` | `CashPage` | `frontend/src/features/cash/CashPage.tsx` |
| `expenses` | `#/finance/expenses` | `ExpensesPage` | `frontend/src/features/expenses/ExpensesPage.tsx` |
| `invoices` | `#/finance/invoices` | `InvoicesPage` | `frontend/src/features/invoices/InvoicesPage.tsx` |
| `audit` | `#/system/audit` | `AuditPage` | `frontend/src/features/audit/AuditPage.tsx` |
| `approvals` | `#/system/approvals` | `ApprovalsPage` | `frontend/src/features/approvals/ApprovalsPage.tsx` |
| `reports` | `#/reports` | `ReportsPage` | `frontend/src/features/reports/ReportsPage.tsx` |
| `reportLists` | `#/reports/lists` | `ReportListsPage` | `frontend/src/features/reports/ReportListsPage.tsx` |
| `attendanceAnalytics` | `#/attendance/analytics` | `AttendanceAnalyticsPage` | `frontend/src/features/attendance/AttendanceAnalyticsPage.tsx` |
| `import` | `#/club/import` | `ImportPage` | `frontend/src/features/imports/ImportPage.tsx` |
| `administration` | `#/system/administration` | `SettingsPage` | `frontend/src/features/settings/SettingsPage.tsx` |
| `staffUsers` | `#/system/users` | `StaffDirectoryPage` | `frontend/src/features/staff/StaffDirectoryPage.tsx` |
| `staffCreate` | `#/system/users/new` | `StaffCreatePage` | `frontend/src/features/staff/StaffCreatePage.tsx` |
| `roles` | `#/system/roles` | `RolesPage` | `frontend/src/features/roles/RolesPage.tsx` |
| `policies` | `#/system/membership-policies` | `MembershipPoliciesPage` | `frontend/src/features/membership-policies/MembershipPoliciesPage.tsx` |
| `products` | `#/store/products` | `ProductsPage` | `frontend/src/features/store/ProductsPage.tsx` |
| `categories` | `#/store/categories` | `CategoriesPage` | `frontend/src/features/store/CategoriesPage.tsx` |
| `pos` | `#/store/pos` | `PosPage` | `frontend/src/features/store/PosPage.tsx` |
| `orders` | `#/store/orders` | `OrdersPage` | `frontend/src/features/store/OrdersPage.tsx` |
| `inventory` | `#/store/inventory` | `InventoryPage` | `frontend/src/features/inventory/InventoryPage.tsx` |
| `whatsappTemplates` | `#/marketing/whatsapp/templates` | `WhatsappTemplatesPage` | `frontend/src/features/whatsapp/WhatsappTemplatesPage.tsx` |
| `whatsappSettings` | `#/marketing/whatsapp/settings` | `WhatsappSettingsPage` | `frontend/src/features/whatsapp/WhatsappSettingsPage.tsx` |
| `whatsappAccounts` | `#/marketing/whatsapp/accounts` | `WhatsappAccountsPage` | `frontend/src/features/whatsapp/WhatsappAccountsPage.tsx` |
| `whatsappMessages` | `#/marketing/whatsapp/messages` | `WhatsappMessagesPage` | `frontend/src/features/whatsapp/WhatsappMessagesPage.tsx` |
| `whatsappAutomations` | `#/marketing/whatsapp/automations` | `WhatsappAutomationsPage` | `frontend/src/features/whatsapp/WhatsappAutomationsPage.tsx` |
| `shiftTemplates` | `#/hr/shifts` | `ShiftTemplatesPage` | `frontend/src/features/hr/ShiftTemplatesPage.tsx` |
| `shiftPlanner` | `#/hr/shifts/planner` | `ShiftPlannerPage` | `frontend/src/features/hr/ShiftPlannerPage.tsx` |
| `shiftRotation` | `#/hr/shifts/rotation` | `ShiftRotationPage` | `frontend/src/features/hr/ShiftRotationPage.tsx` |
| `staffAttendance` | `#/hr/attendance` | `AttendancePage` | `frontend/src/features/hr/AttendancePage.tsx` |
| `myAttendance` | `#/hr/attendance/me` | `MyAttendancePage` | `frontend/src/features/hr/MyAttendancePage.tsx` |
| `staffLeaves` | `#/hr/leaves` | `LeavesPage` | `frontend/src/features/hr/LeavesPage.tsx` |
| `payroll` | `#/hr/payroll` | `PayrollPage` | `frontend/src/features/hr/PayrollPage.tsx` |
| `employeeFile` | `#/hr/employees/{employeeId}` | `EmployeeFilePage` | `frontend/src/features/hr/EmployeeFilePage.tsx` |
| `staffReports` | `#/hr/reports` | `StaffReportsPage` | `frontend/src/features/hr/StaffReportsPage.tsx` |
| `trainers` | `#/hr/trainers` | `TrainersPage` | `frontend/src/features/trainers/TrainersPage.tsx` |
| `trainerWorkspace` | `#/hr/trainer` | `TrainerWorkspacePage` | `frontend/src/features/hr/TrainerWorkspacePage.tsx` |
| `services` | `#/services` | `ServicesPage` | `frontend/src/features/services/ServicesPage.tsx` |
| `serviceBookings` | `#/services/bookings` | `BookingsPage` | `frontend/src/features/services/BookingsPage.tsx` |
| Dynamic member profile | `#/members/{memberId}` | `MembersPage` (profile state) | `frontend/src/features/members/MembersPage.tsx` |

## Pagination contract

Members, leads, payments, invoices, check-ins, cash sessions and audit logs use server-side `page`/`pageSize` and return `items`, `total`, `page`, `pageSize`. Dashboard list screens now expose previous/next controls for reception, leads, payments and invoices; cash-session open lookup requests a single paginated row.

## Shared interaction contract

- API calls use the same-origin backend and the current authenticated access token.
- Server responses, not optimistic client assumptions, determine success.
- Mutating buttons use a busy/disabled state to prevent double submission.
- Branch selector drives branch-scoped screens; backend branch scope remains authoritative.
- Member search and report queries explicitly carry the selected branch.
- Member transfer requires confirmation.
- Logout clears the local session even if the logout request cannot reach the server.
- Invoice documents are read-only and immutable; corrections are represented by credit notes in the backend.

## UI verification

The CI workflow runs:
1. `node --check admin/app.js`
2. Playwright Chromium tests for member edit/transfer, invoice list/detail/print and payment allocation/reversal.
3. Existing backend unit and E2E tests.

Browser tests are currently smoke/critical-flow coverage, not exhaustive acceptance for every role, screen, validation state, or viewport. The policy workspace also has a dedicated Vitest component test for permission-gated loading and registry/detail rendering. PR #43 added explicit empty states and a browser regression across reception, members, leads and payments. Current main includes accessible retryable initial-load errors; PR #72 adds a Playwright regression verifying a 403 load failure can be retried across reception, members, leads, payments, invoices, audit, reports and administration.

## Known gaps and release boundaries — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

- Native Flutter Member and Staff Apps are not present; the React staff web application is a separate current surface.
- Manual invoice issue and credit-note issue workflows remain unavailable through current UI/API write contracts; invoice list/detail/print are separate read workflows.
- Inventory asset recognition, purchase-receipt posting, COGS and count/transfer accounting remain incomplete under INV-01 even though catalog, stock, POS, purchasing and transfer workflows exist.
- Trainer commissions, staff advances, general class scheduling/waitlists, biometric/turnstile adapters and the fitness/nutrition feature branch are not established as delivered main capabilities.
- WhatsApp templates/accounts/consent/messages/automations and notification APIs exist; production provider health, supervised external delivery and delivery guarantees must be verified separately.
- Payroll-to-cash-session concurrency evidence, financial period REVIEW enforcement, branch-local payment date filtering, financial report definitions and member/debtor disclosure scope remain audit risks in MAIN-RECONCILIATION.
- Per-form validation, responsive viewport, offline behavior and exhaustive route × role × branch acceptance are not proven by route presence or the existing browser suite.
- Historical PR numbers and CI run references in earlier screen/action rows are not current delivery evidence. Re-check current PR, merge, CI, deployment and migration state independently.

## Cross-branch stale-response protection

Branch-scoped React workspaces invalidate pending reads when the active branch, selected record, or request version changes. Import dry-run state is cleared on branch change. Browser regressions cover delayed previous-branch responses for leads, invoices and reports. Latest full CI: **run 611 passed**, including 64/64 Playwright browser tests and role-based navigation checks for all six staff roles, branch-manager administration limits and lead conversion permission gating.
