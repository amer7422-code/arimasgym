# Admin Action Catalog — Current Dashboard

**Baseline:** `main @ 327a9e3290843458a27e431969d8ffdc08c9a29a` (re-audited 2026-12-11)  
**Companion:** `docs/DASHBOARD-SCREEN-MAP.md`  
**Rule:** the Backend remains authoritative. The browser may validate for usability but cannot grant permission, decide branch access, or calculate financial truth.

| Action ID | Screen / control | Permission | API operation | Input / validation | Confirmation / result | Status |
|---|---|---|---|---|---|---|
| AUTH-001 | Staff login | Public login endpoint | `POST /auth/staff/login` | login + password | Session token; errors displayed | Implemented |
| AUTH-002 | Change own password | Authenticated staff | `POST /auth/password` | current + new password | Success returns to authenticated session | Implemented |
| AUTH-003 | Logout | Authenticated staff | `POST /auth/logout` | refresh token | Local session clears even if network fails | Implemented |
| REC-001 | Load today's check-ins | `checkin.record` | `GET /check-ins?branchId=...` | selected branch | Refresh list | Implemented |
| REC-002 | Check in by member number / QR | `checkin.record` | `POST /check-ins` | branchId + memberNo or QR token | Show ALLOWED/DENIED response | Implemented |
| MEM-001 | Search members | `member.read` | `GET /members?branchId=&page=&pageSize=&q=` | selected branch, query, page | Server pagination; explicit empty state | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-002 | Create member | `member.write` | `POST /members` | name, phone, selected home branch | Server-generated member number; duplicate phone shows server conflict without false success | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-003 | Open member profile | `member.read` | `GET /members/:id` | member ID from result | Operational profile and subscriptions; financial fields only when `invoice.read` is held in the relevant branch | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-004 | Edit member | `member.write` | `PATCH /members/:id` | editable profile fields; server validates | Refresh profile from API | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-005 | Transfer member | `member.write` | `POST /members/:id/transfer` | target branch in caller's visible branch list | Explicit confirmation; refresh profile | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-006 | View member statement | `member.read` + `invoice.read` | `GET /members/:id/statement` | member ID | Statement rows show debit, credit, running balance and explicit currency per row; consolidated cross-branch policy is recorded in SEC-001 | React Members workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-007 | Sell subscription | `subscription.sell`; additionally `discount.apply` when the requested price is below the branch list price | `POST /subscriptions` | member, branch, plan, optional approved price/start date | Idempotency key; refresh profile; backend validates discount authority | React subscription lifecycle workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-008 | Freeze / unfreeze subscription | `subscription.freeze` | `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze` | subscription ID | Server state refresh | React subscription lifecycle workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-009 | Cancel subscription | `subscription.cancel` | `POST /subscriptions/:id/cancel` | reason prompted and length-checked | Credit note / ledger handled by backend; refresh profile | React subscription lifecycle workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| MEM-010 | Collect payment from profile | `payment.collect` | `POST /payments` | member, branch, amount, method, optional reference | Idempotency key; show receipt number | React payment workflow is present in canonical `/admin/`; legacy console removed by PR #119 |
| LEAD-001 | List leads / due follow-ups | `lead.manage` | `GET /leads?branchId=&due=` | selected branch + due filter | Server pagination, due filter, loading/error/empty states | React UI-06 is present in the current canonical `/admin/` console. |
| LEAD-002 | Create lead | `lead.manage` | `POST /leads` | name, phone, source, next follow-up | Validated form, server response, refresh list | React UI-06 is present in the current canonical `/admin/` console. |
| LEAD-003 | Record follow-up | `lead.manage` | `POST /leads/:id/follow-ups` | required follow-up note | Inline form, server response, refresh list | React UI-06 is present in the current canonical `/admin/` console. |
| LEAD-004 | Convert lead to member | `lead.manage` + `member.write` | `POST /leads/:id/convert` | lead ID | Permission-gated action; show server-generated member number | React UI-06 is present in the current canonical `/admin/` console. |
| LEAD-005 | Mark lead lost | `lead.manage` | `PATCH /leads/:id` | status=LOST | Server response and refreshed status | React UI-06 is present in the current canonical `/admin/` console. |
| CASH-001 | Open cash session | `cash.session` | `POST /cash-sessions/open` | branch + opening float | Refresh session state | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-002 | Close cash session | `cash.session` | `POST /cash-sessions/:id/close` | counted cash + note | Display server-calculated expected cash/difference | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-003 | List today's payments | `payment.collect` | `GET /payments?branchId=&from=&to=` | selected branch + date range | List refresh | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-004 | Refund payment | `payment.refund` | `POST /payments/:id/refund` | amount + reason prompt | Idempotency key; server enforces refundable amount | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-005 | View payment details and active allocations | `payment.collect` | `GET /payments/:id` | payment ID | Show receipt, refunds, active allocations and server-calculated unallocated balance with currency | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-006 | Allocate unallocated payment credit to an invoice | `payment.allocate` + `invoice.read` | `GET /invoices?memberId=...`, `POST /payments/:id/allocations` | Select an open invoice for the same member and currency | Idempotency key; backend revalidates branch, member, currency and outstanding amount | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-007 | Reverse an active payment allocation | `payment.allocate` | `POST /payment-allocations/:id/reverse` | allocation ID | Confirmation; idempotency key; refresh payment detail and unallocated balance | React UI-07 is present in the current canonical `/admin/` console. |
| CASH-008 | Review cash-session history and close reconciliation | `cash.session` | `GET /cash-sessions?branchId=&page=&pageSize=` | Selected branch | Server-paginated session history; opening float, expected cash, counted cash, difference and open/closed status; read-only | React UI-07 is present in the current canonical `/admin/` console. |
| INV-001 | List invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=` | selected branch | Server pagination; previous/next navigation and empty state | React invoice workflow is present in canonical `/admin/` |
| INV-002 | View invoice detail | `invoice.read` | `GET /invoices/:id` | invoice ID | Lines, totals, allocations, credit notes | React invoice workflow is present in canonical `/admin/` |
| INV-003 | Print issued invoice | `invoice.read` | `GET /invoices/:id` (existing detail contract) | Open invoice detail then select print | Browser print layout includes immutable source values and currency; no API mutation or new financial record | React invoice workflow is present in canonical `/admin/` |
| AUD-UI-001 | Browse audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Selected branch, optional entity and entity ID | Read-only list, server pagination, inspect safe JSON payload; no edit/delete/export action | React UI-09 is present in the current canonical `/admin/` console. |
| REP-001 | Load summary | `report.view` + `invoice.read` | `GET /reports/summary?from=&to=&branchId=` | date range + selected branch | Server KPIs | React UI-10 is present in the current canonical `/admin/` console. |
| REP-002 | Load expiring subscriptions | `report.view` + `member.read` | `GET /reports/expiring?days=7&branchId=` | selected branch | Server rows | React UI-10 is present in the current canonical `/admin/` console. |
| REP-003 | Load debtors | `report.view` + `member.read` + `invoice.read` | `GET /reports/debtors?branchId=` | selected branch | Currency-aware rows | React UI-10 is present in the current canonical `/admin/` console. |
| REP-004 | View trial balance | `report.view` + `invoice.read` | `GET /reports/trial-balance?branchId=` | selected branch | Per-account debit/credit totals, branch totals and balanced status | React UI-10 is present in the current canonical `/admin/` console. |
| ORG-001A | List branches | Authenticated staff with branch scope (no `branch.manage` route guard) | `GET /branches?includeInactive=true` | Optional includeInactive filter | Server returns only branches in the caller's scope | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-001B | Create / edit branch | `branch.manage` | `POST /branches`, `PATCH /branches/:id` | Branch code/name/currency/timezone on create; name/address/phone/status on update | Owner-only create/edit and confirmation before deactivation; backend validates immutable currency/timezone | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-002A | Read branch schedule | Authenticated staff with branch scope (no `branch.manage` route guard) | `GET /branches/:id/schedule` | Branch ID in caller's visible scope | Read-only schedule response | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-002B | Change branch hours / closures | `branch.manage` | `PUT /branches/:id/hours`, `POST /branches/:id/closures`, `DELETE /branches/:id/closures/:closureId` | Weekly intervals and closure date ranges/reasons | Server validates intervals, branch scope and closure range | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-003A | List plans | Authenticated staff (no `plan.manage` route guard on GET) | `GET /plans?includeInactive=true` | Optional includeInactive filter and branch context | Server returns plans available to the caller's branch context | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-003B | Create / edit plans | `plan.manage` | `POST /plans`, `PATCH /plans/:id` | Duration, sessions, access scope, currency, price, freeze limit, active state | Owner/global plan scope and branch manager restrictions are enforced by server and UI | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-004 | Branch-specific plan pricing | `plan.manage` | `PUT /plans/:id/branch-prices/:branchId`, `DELETE /plans/:id/branch-prices/:branchId` | Price in target branch currency; empty override removes override | Server validates plan/branch scope and currency | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-005 | Staff profiles and accounts | `staff.manage` | `GET /staff`, `POST /staff`, `PATCH /staff/:id` | Name, phone, email, temporary password | Minimum password policy and backend grantability checks | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-006 | Staff roles and branch assignments | `staff.manage` | `PUT /staff/:id/assignments` | Multiple role/branch assignments | Replace-all confirmation; UI role choices respect owner/manager grant limits; backend authoritative | React UI-12 is present in the current canonical `/admin/` console. |
| ORG-007 | Staff activation and password reset | `staff.manage` | `POST /staff/:id/enable`, `POST /staff/:id/disable`, `POST /staff/:id/password` | Status action or temporary password (12+ chars) | Confirmation, session revocation, mandatory first-login password change; cannot disable/reset self | React UI-12 is present in the current canonical `/admin/` console. |
| IMP-001 | Validate member CSV | `import.run` | `POST /imports/members` with `dryRun=true` | Branch ID + CSV content | Server checks every row; display row/field errors and summary; no writes on failed validation | React UI-11 is present in the current canonical `/admin/` console. |
| IMP-002 | Commit validated member CSV | `import.run` | `POST /imports/members` with `dryRun=false` | Exact same CSV content and branch as successful preview | Commit enabled only while content exactly matches successful preview; server revalidates atomically; after ambiguous error inspect member list before retry | React UI-11 is present in the current canonical `/admin/` console. |

## Permission interpretation

The permission column records the backend route guard for the operation shown. Where one row contains several operations, do not assume they share one permission unless the row explicitly says so. In particular, branch and plan list/schedule reads are available to authenticated staff subject to branch scope, while the corresponding administrative writes require their management permission. Subscription sale has an additional service-level `discount.apply` check when the requested price is below the branch list price. Backend authorization and scope checks remain authoritative; UI visibility is not authorization.

## Migration status

- UI-04 Reception: merged and deployed in PR #96.
- UI-05 Members/subscription/payment workflows: React workspace is present in canonical `/admin/`; the legacy console was removed by PR #119.
- UI-06 Leads: React workspace is present in the canonical `/admin/` console.
- UI-07 Cash & payments: React workspace is present in the canonical `/admin/` console.
- UI-08 Invoices: React workspace is present in canonical `/admin/`. Invoice issuance and credit-note issuance remain unavailable without approved backend write contracts.
- UI-09 Audit log: React workspace is present in the canonical `/admin/` console.
- UI-10 Reports: React workspace is present in the canonical `/admin/` console.
- UI-11 Member import: React workspace is present in the canonical `/admin/` console.
- UI-12 Administration: React workspace is present in canonical `/admin/`.
- The legacy console was removed by PR #119 after owner authorization. The current canonical React route is `/admin/`; `/admin-v2/` redirects to it.

## List pagination

The member list already uses server pagination. Leads, payments, invoices, check-ins, cash sessions and audit logs use the shared `{items,total,page,pageSize}` contract with a maximum page size of 100. The Dashboard provides previous/next navigation for the interactive list screens, including the branch-scoped audit log viewer.

## Global interaction rules

1. A control is implemented only if it triggers the listed API operation and renders the server response.
2. Mutating operations use a busy state; payment/subscription/import operations use idempotency where supported.
3. Sensitive operations require explicit confirmation or reason capture (member transfer, subscription cancellation, refund).
4. A denied permission or out-of-scope resource must display the server error; hiding a button is not authorization.
5. Empty, loading, validation, network, unauthorized and server-error states must be added to the browser suite as each screen is completed.
6. Payment detail, manual allocation and allocation reversal are implemented. The audit log viewer is read-only and uses the backend's existing `audit.read` permission and branch filter. Invoice printing uses the existing immutable invoice read API; manual invoice issue and credit-note issue remain unimplemented because their backend write contracts are absent. The trial-balance UI uses the existing branch-scoped report API. Branch edit and activate/deactivate controls are implemented; backend remains authoritative for active-branch validation.


## Cross-branch stale-response protection

- Branch-scoped list/detail requests in members, leads, cash, invoices, audit, reports and administration use request-version and active-branch checks before applying responses.
- Payment details and member statements also ignore late responses after a different record or branch is selected.
- Member CSV validation state is invalidated on branch change; an old dry-run result cannot authorize a commit under a different branch.
- Browser regression tests deliberately delay the previous branch response for leads, invoices and reports, then verify that the newly selected branch remains visible.
- Verification history: full UI-12 CI run **611 passed** on its feature branch, including **64 Playwright browser tests**. Current mainline and subsequent UI changes are validated by their own PR CI runs; see the current-state audit.


## Role and permission regression

- Playwright verifies workspace navigation against the backend permission sets for all six fixed staff roles: OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER and KIOSK.
- A branch-manager regression verifies the Administration workspace exposes only Staff & access, does not request branch or plan administration data, and offers only RECEPTIONIST, TRAINER and KIOSK as grantable roles.
- A lead-conversion permission regression verifies that `lead.manage` permits follow-ups but conversion remains hidden without `member.write`.
- These are UI visibility/grantability checks; every API operation remains independently authorized by the backend.
- Verification: full stacked CI run **611 passed**; dashboard browser suite **64/64 passed**.


## Financial field privacy

Member list responses omit phone numbers. Individual profiles may return phone. Member balance requires `member.read` + `invoice.read` in the home branch; subscription prices/currencies require both permissions in the member home and subscription sold-at branches; plan prices/currencies require `invoice.read` in the relevant branch. The account statement requires both `member.read` and `invoice.read` and is limited to the combined permission scope.
