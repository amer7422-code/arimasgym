# Dashboard Screen Map — Current Admin Console

**Baseline:** `main @ 1e44a71a8d3834a47b0936624598af1516b08289`  
**Legacy runtime:** `admin/index.html` + `admin/app.js` (plain browser JavaScript), retained as fallback.  
**Target runtime:** React + TypeScript + Vite + Tailwind is implemented in parallel at `/admin-v2/`; operational migration is incremental and tracked by the UI-04 through UI-09 PR sequence.

| Screen ID | Screen | Permission | API contracts | Real actions | Status |
|---|---|---|---|---|---|
| ADM-LOGIN | Staff login | Public login route; authenticated staff audience | `POST /auth/staff/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` | Sign in, refresh session, logout (local logout completes even if network is down) | Implemented |
| ADM-RECEPTION | Reception / check-in | `checkin.record` | `GET /check-ins?branchId=...`, `POST /check-ins` | Scan/type member number or QR, record access decision, refresh today's list | Implemented |
| ADM-MEMBERS | Members | `member.read`; edit/transfer require `member.write` | `GET /members?branchId=&page=&pageSize=&q=`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer`, `GET /members/:id/statement` | Branch-scoped search, server pagination, create, view, edit, transfer with confirmation, currency-labelled statement, sell subscription, collect payment | Implemented for current API surface |
| ADM-LEADS | Leads | `lead.manage`; conversion also requires `member.write` | `GET /leads?branchId=`, `POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/follow-ups`, `POST /leads/:id/convert` | Create, follow up, update status, convert to member | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| ADM-CASH | Cash & payments | `payment.collect`, `payment.refund`, `payment.allocate`, `cash.session` | `GET/POST /cash-sessions`, `POST /cash-sessions/:id/close`, `GET/POST /payments`, `GET /payments/:id`, `POST /payments/:id/refund`, `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | Open/close cash session, review paginated session history and close reconciliation, inspect receipt and active allocations, allocate same-member/same-currency credit, reverse an allocation, refund payment | React UI-07 implemented on `feat/ui-07-cash-workspace-2026-12-08` and proposed in Draft PR #109; legacy tab remains active |
| ADM-INVOICES | Invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=`, `GET /invoices/:id` | List and inspect issued invoices; print an immutable invoice copy with member, branch, line, discount, tax, total and currency details | React UI-08 in Draft PR #110; CI pending. Legacy remains active. Issue and credit-note issue remain unavailable because approved backend write contracts do not exist |
| ADM-AUDIT | Audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Branch-scoped read-only audit history, entity/entity ID filters, pagination and safe JSON detail viewer | React UI-09 in Draft PR #111; CI pending. Legacy remains active |
| ADM-REPORTS | Reports | `report.view` | `GET /reports/summary?from=&to=&branchId=`, `GET /reports/expiring?days=&branchId=`, `GET /reports/debtors?branchId=`, `GET /reports/trial-balance?branchId=` | View selected-branch KPIs, expiring subscriptions, debtors and per-account trial balance; summary revenue and collections are displayed by currency and never combined across unlike currencies | React UI-10 in Draft PR #112; CI pending. Legacy remains active |
| ADM-ADMIN | Administration | `staff.manage`, `plan.manage`, `branch.manage` by action | `GET /branches`, `POST /branches`, `PATCH /branches/:id`, `GET/PUT /branches/:id/hours`, `GET/POST/DELETE /branches/:id/closures`, `GET /plans`, `POST /plans`, `PATCH /plans/:id`, `PUT/DELETE /plans/:id/branch-prices/:branchId`, `GET/POST/PATCH /staff`, staff assignment/status/password routes | Manage branches, weekly schedules and closures, plans and per-branch prices, staff profiles, multiple role/branch assignments, activation, temporary password resets | React UI-12 in Draft PR #114; CI pending. Legacy remains active |

## React migration status\n\n- UI-12 Administration: React branches, schedules/closures, plans, per-branch prices, staff profiles, assignments, status and temporary password workflows are proposed in Draft PR #114. Legacy administration tab remains active.\n\n\n- UI-11 Member import: React CSV upload/paste, dry-run preview, row errors and commit gated on the exact validated content are proposed in Draft PR #113. Legacy import tab remains active.\n\n\n- UI-10 Reports: React date-range reports, currency-separated revenue/collections/debtors, expiring subscriptions and currency-specific trial balance are proposed in Draft PR #112. Legacy reports tab remains active.\n\n\n- UI-09 Audit log: React read-only viewer and filter workflow are proposed in Draft PR #111. Legacy audit tab remains active until review and retirement gates pass.\n\n\n- UI-08 Invoices: React list, detail and immutable print workflow are implemented on `feat/ui-08-invoices-workspace-2026-12-08`; browser regression and full CI are pending. Legacy invoices tab remains active.\n\n\n- UI-07 Cash & payments: React implementation and browser regression are proposed in Draft PR #109. Do not retire the legacy cash tab until PR review, full CI, permission/branch regression, and explicit approval.\n- Invoices, audit, reports, import and administration remain legacy-only screens pending separate React migrations.\n\n## Pagination contract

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

Browser tests are currently smoke/critical-flow coverage, not exhaustive acceptance for every role, screen, validation state, or viewport. PR #43 added explicit empty states and a browser regression across reception, members, leads and payments. Current main includes accessible retryable initial-load errors; PR #72 adds a Playwright regression verifying a 403 load failure can be retried across reception, members, leads, payments, invoices, audit, reports and administration.

## Known gaps

- The legacy `/admin/` runtime remains plain JavaScript. The new React/Vite/Tailwind `/admin-v2/` runtime is being migrated module-by-module; do not cut over routes until all legacy actions have parity and retirement gates pass.
- Manual invoice issue and credit-note issue remain unavailable because no approved backend write contracts exist. Invoice printing from the immutable invoice detail API is implemented in main; server-generated PDF and date filters remain missing.
- Payment detail displays active allocations and unallocated balance, with allocation/reversal actions; a separate cash-session allocation reconciliation view remains missing.
- Branch edit/activate/deactivate controls are implemented; automated browser coverage verifies details, active filtering and reactivation. Multi-assignment staff editing is implemented and covered by Playwright.
- The trial-balance screen reads the existing branch-scoped report API; the audit-log screen is read-only with backend-enforced branch scope.
- Member app and staff app are not implemented as Flutter applications.
- Scheduling/classes, personal training, POS, inventory/procurement, HR/payroll and device management are not present.
- Per-form validation, offline and responsive viewport coverage still need systematic verification; initial screen-load errors now expose an accessible retry action. Empty states are explicit for reception, members, leads, payments, invoices, cash-session history, audit logs and trial balance.

