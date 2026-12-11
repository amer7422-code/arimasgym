# Dashboard Screen Map — Current Admin Console

**Baseline:** `main @ 327a9e3290843458a27e431969d8ffdc08c9a29a` (re-audited 2026-12-11)  
**Canonical runtime:** React + TypeScript + Vite + Tailwind at `/admin/` (PR #119 merged 2026-12-08); `/admin-v2/` is a compatibility redirect to `/admin/`. The legacy plain-JavaScript console was removed.  
**Migration status:** React feature workspaces are part of the current canonical `/admin/` console. The legacy fallback no longer exists as a parallel runtime.

| Screen ID | Screen | Permission | API contracts | Real actions | Status |
|---|---|---|---|---|---|
| ADM-LOGIN | Staff login | Public login route; authenticated staff audience | `POST /auth/staff/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` | Sign in, refresh session, logout (local logout completes even if network is down) | Implemented |
| ADM-RECEPTION | Reception / check-in | `checkin.record` | `GET /check-ins?branchId=...`, `POST /check-ins` | Scan/type member number or QR, record access decision, refresh today's list | Implemented |
| ADM-MEMBERS | Members | `member.read`; edit/transfer require `member.write`; statement and financial projections additionally require `invoice.read` in the applicable branch scope | `GET /members?branchId=&page=&pageSize=&q=`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer`, `GET /members/:id/statement` (requires `member.read` + `invoice.read`) | Branch-scoped search, server pagination, create, view, edit, transfer with confirmation, currency-labelled statement, sell subscription, collect payment | React Members workflow is present in the canonical `/admin/` console; the legacy console was removed by PR #119. |
| ADM-LEADS | Leads | `lead.manage`; conversion also requires `member.write` | `GET /leads?branchId=`, `POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/follow-ups`, `POST /leads/:id/convert` | Create, follow up, update status, convert to member | React UI-06 is present in the current canonical `/admin/` console. |
| ADM-CASH | Cash & payments | `payment.collect`, `payment.refund`, `payment.allocate`, `cash.session` | `GET/POST /cash-sessions`, `POST /cash-sessions/:id/close`, `GET/POST /payments`, `GET /payments/:id`, `POST /payments/:id/refund`, `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | Open/close cash session, review paginated session history and close reconciliation, inspect receipt and active allocations, allocate same-member/same-currency credit, reverse an allocation, refund payment | React UI-07 is present in the current canonical `/admin/` console. |
| ADM-INVOICES | Invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=`, `GET /invoices/:id` | List and inspect issued invoices; print an immutable invoice copy with member, branch, line, discount, tax, total and currency details | React UI-08 is present in the current canonical `/admin/` console; invoice issue/credit-note issue remain unavailable without backend write contracts. |
| ADM-AUDIT | Audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Branch-scoped read-only audit history, entity/entity ID filters, pagination and safe JSON detail viewer | React UI-09 is present in the current canonical `/admin/` console. |
| ADM-REPORTS | Reports | `report.view`; `invoice.read` for financial reports; `member.read` for member-contact rows | `GET /reports/summary?from=&to=&branchId=`, `GET /reports/expiring?days=7&branchId=`, `GET /reports/debtors?branchId=`, `GET /reports/trial-balance?branchId=` | Date-range summary, expiring subscriptions, debtors and per-currency trial balance; financial values remain separated by currency | React UI-10 is present in the current canonical `/admin/` console. |
| ADM-IMPORT | Member import | `import.run` | `POST /imports/members` | CSV upload/paste, branch ID and dry-run flag; exact-content successful dry-run required before commit; server revalidates atomically | React UI-11 is present in the current canonical `/admin/` console. |
| ADM-ADMIN | Administration | `branch.manage`, `plan.manage`, `staff.manage` by action | Branch, schedule/closure, plan/branch-price and staff management APIs | Branch create/edit, hours/closures, plans/prices, staff profiles/assignments/status/password; owner/manager authority and confirmations enforced by server | React UI-12 is present in the current canonical `/admin/` console. |
undefined

## React migration status

- UI-04 Reception: React workspace merged and deployed in PR #96.
- UI-05 Members, subscription lifecycle and payment collection: React workflows are present in the canonical `/admin/` console; the legacy console was removed by PR #119.
- UI-06 Leads: React workspace is present in the canonical `/admin/` console.
- UI-07 Cash & payments: React workspace is present in the canonical `/admin/` console.
- UI-08 Invoices: React workspace is present in the canonical `/admin/` console; invoice issuance and credit-note issuance are not exposed without approved backend write contracts.
- UI-09 Audit log: React workspace is present in the canonical `/admin/` console.
- UI-10 Reports: React workspace is present in the canonical `/admin/` console.
- UI-11 Member import: React workspace is present in the canonical `/admin/` console.
- UI-12 Administration: React workspace is present in the canonical `/admin/` console.
- The React migration and canonical `/admin/` cutover were completed through the previously merged UI release and PR #119. PR #141 subsequently delivered grouped navigation. PR #143 (shared UI primitives) is merged. PR #144 fixed subscription-action recovery after profile-refresh failures, and PR #170 records the shared working agreement. PR #142 (URL-addressable workspaces) remains open and is not treated as merged.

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
1. Frontend TypeScript typecheck, unit tests and production build.
2. Backend lint, typecheck, build, unit/integration and E2E tests.
3. Dashboard Playwright browser tests, including route/navigation and critical operational flows.

Browser tests are currently smoke/critical-flow coverage, not exhaustive acceptance for every role, screen, validation state, or viewport. PR #43 added explicit empty states and a browser regression across reception, members, leads and payments. Current main includes accessible retryable initial-load errors; PR #72 adds a Playwright regression verifying a 403 load failure can be retried across reception, members, leads, payments, invoices, audit, reports and administration.

## Known gaps

- `/admin/` is the canonical React console; `/admin-v2/` is a compatibility redirect. The legacy plain-JavaScript console was removed by PR #119.
- Manual invoice issue and credit-note issue remain unavailable because no approved backend write contracts exist. Invoice printing from the immutable invoice detail API is implemented in main; server-generated PDF and date filters remain missing.
- Payment detail displays active allocations and unallocated balance, with allocation/reversal actions; a separate cash-session allocation reconciliation view remains missing.
- Branch edit/activate/deactivate controls are implemented; automated browser coverage verifies details, active filtering and reactivation. Multi-assignment staff editing is implemented and covered by Playwright.
- The trial-balance screen reads the existing branch-scoped report API; the audit-log screen is read-only with backend-enforced branch scope.
- Member app and staff app are not implemented as Flutter applications.
- Scheduling/classes, personal training, POS, inventory/procurement, HR/payroll and device management are not present.
- Per-form validation, offline and responsive viewport coverage still need systematic verification; initial screen-load errors now expose an accessible retry action. Empty states are explicit for reception, members, leads, payments, invoices, cash-session history, audit logs and trial balance.



## Cross-branch stale-response protection

Branch-scoped React workspaces invalidate pending reads when the active branch, selected record, or request version changes. Import dry-run state is cleared on branch change. Browser regressions cover delayed previous-branch responses for leads, invoices and reports. Latest full CI: **run 611 passed**, including 64/64 Playwright browser tests and role-based navigation checks for all six staff roles, branch-manager administration limits and lead conversion permission gating.


## Financial field privacy

The member list omits phone numbers; phone remains a search key and is shown only in an authorized individual profile. A privacy-safe, read-only subscription-register workspace is implemented only on the maintenance branch as a candidate; it is not part of the current-main screen inventory or a released capability. Member balance and home-branch currency require `member.read` + `invoice.read` in the member home branch. Subscription prices/currencies in a member profile require both permissions in the member home branch and the subscription sold-at branch; plan prices/currencies require `invoice.read` in the relevant branch. The statement requires both `member.read` and `invoice.read`; UI hiding is not a substitute for API enforcement.
