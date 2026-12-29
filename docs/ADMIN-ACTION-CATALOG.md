# Admin Action Catalog — Current Dashboard

> **Freshness notice — 29 December 2026:** The action rows below retain a historical baseline and contain old PR/CI status text; those labels are not current implementation, merge or deployment evidence. The current staff UI source is `frontend/` and its route inventory is in [DASHBOARD-SCREEN-MAP](./DASHBOARD-SCREEN-MAP.md) on `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. Current API contracts are in [openapi.json](./openapi.json); permission enforcement is in `src/common/permissions.ts`, `src/auth/*` and owning services. A complete action-by-action refresh remains open; do not use this table alone to approve a release or permission change.

**Historical action baseline:** `main @ 1e44a71a8d3834a47b0936624598af1516b08289`  
**Companion:** `docs/DASHBOARD-SCREEN-MAP.md`  
**Rule:** the Backend remains authoritative. The browser may validate for usability but cannot grant permission, decide branch access, or calculate financial truth.

| Action ID | Screen / control | Permission | API operation | Input / validation | Confirmation / result | Status |
|---|---|---|---|---|---|---|
| AUTH-001 | Staff login | Public login endpoint | `POST /auth/staff/login` | login + password | Session token; errors displayed | Implemented |
| AUTH-002 | Change own password | Authenticated staff | `POST /auth/password` | current + new password | Success returns to authenticated session | Implemented |
| AUTH-003 | Logout | Authenticated staff | `POST /auth/logout` | refresh token | Local session clears even if network fails | Implemented |
| REC-001 | Load today's check-ins | `checkin.history.read` | `GET /check-ins?branchId=...` | selected branch | Refresh list | Implemented |
| REC-002 | Check in by member number / QR | `checkin.record` | `POST /check-ins` | branchId + memberNo or QR token | Show ALLOWED/DENIED response | Implemented |
| MEM-001 | Search members | `member.read` | `GET /members?branchId=&page=&pageSize=&q=` | selected branch, query, page | Server pagination; explicit empty state | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-002 | Create member | `member.write` | `POST /members` | name, phone, selected home branch | Server-generated member number; duplicate phone shows server conflict without false success | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-003 | Open member profile | `member.read` | `GET /members/:id` | member ID from result | Profile, subscriptions, balance | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-004 | Edit member | `member.write` | `PATCH /members/:id` | editable profile fields; server validates | Refresh profile from API | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-005 | Transfer member | `member.write` | `POST /members/:id/transfer` | target branch in caller's visible branch list | Explicit confirmation; refresh profile | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-006 | View member statement | `member.read` | `GET /members/:id/statement` | member ID | Statement rows show debit, credit, running balance and explicit currency per row; consolidated cross-branch policy is recorded in SEC-001 | React UI-05A merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-007 | Sell subscription | `subscription.sell` | `POST /subscriptions` | member, branch, plan, optional approved price/start date | Idempotency key; refresh profile | React UI-05B merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-008 | Freeze / unfreeze subscription | `subscription.freeze` | `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze` | subscription ID | Server state refresh | React UI-05B merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-009 | Cancel subscription | `subscription.cancel` | `POST /subscriptions/:id/cancel` | reason prompted and length-checked | Credit note / ledger handled by backend; refresh profile | React UI-05B merged; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| MEM-010 | Collect payment from profile | `payment.collect` | `POST /payments` | member, branch, amount, method, optional reference | Idempotency key; show receipt number | React UI-05C merged and deployed; legacy Members tab remains active in main; retirement is proposed in Draft PR #107 |
| LEAD-001 | List leads / due follow-ups | `lead.manage` | `GET /leads?branchId=&due=` | selected branch + due filter | Server pagination, due filter, loading/error/empty states | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| LEAD-002 | Create lead | `lead.manage` | `POST /leads` | name, phone, source, next follow-up | Validated form, server response, refresh list | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| LEAD-003 | Record follow-up | `lead.manage` | `POST /leads/:id/follow-ups` | required follow-up note | Inline form, server response, refresh list | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| LEAD-004 | Convert lead to member | `lead.manage` + `member.write` | `POST /leads/:id/convert` | lead ID | Permission-gated action; show server-generated member number | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| LEAD-005 | Mark lead lost | `lead.manage` | `PATCH /leads/:id` | status=LOST | Server response and refreshed status | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active |
| CASH-001 | Open cash session | `cash.session` | `POST /cash-sessions/open` | branch + opening float | Refresh session state | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-002 | Close cash session | `cash.session` | `POST /cash-sessions/:id/close` | counted cash + note | Display server-calculated expected cash/difference | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-003 | List today's payments | `payment.collect` | `GET /payments?branchId=&from=&to=` | selected branch + date range | List refresh | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-004 | Refund payment | `payment.refund` | `POST /payments/:id/refund` | amount + reason prompt | Idempotency key; server enforces refundable amount | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-005 | View payment details and active allocations | `payment.collect` | `GET /payments/:id` | payment ID | Show receipt, refunds, active allocations and server-calculated unallocated balance with currency | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-006 | Allocate unallocated payment credit to an invoice | `payment.allocate` + `invoice.read` | `GET /invoices?memberId=...`, `POST /payments/:id/allocations` | Select an open invoice for the same member and currency | Idempotency key; backend revalidates branch, member, currency and outstanding amount | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-007 | Reverse an active payment allocation | `payment.allocate` | `POST /payment-allocations/:id/reverse` | allocation ID | Confirmation; idempotency key; refresh payment detail and unallocated balance | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| CASH-008 | Review cash-session history and close reconciliation | `cash.session` | `GET /cash-sessions?branchId=&page=&pageSize=` | Selected branch | Server-paginated session history; opening float, expected cash, counted cash, difference and open/closed status; read-only | React UI-07 in Draft PR #109; CI run 544 passed. Legacy remains active |
| INV-001 | List invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=` | selected branch | Server pagination; previous/next navigation and empty state | React UI-08 in Draft PR #110; CI run 561 passed. Legacy remains active |
| INV-002 | View invoice detail | `invoice.read` | `GET /invoices/:id` | invoice ID | Lines, totals, allocations, credit notes | React UI-08 in Draft PR #110; CI run 561 passed. Legacy remains active |
| INV-003 | Print issued invoice | `invoice.read` | `GET /invoices/:id` (existing detail contract) | Open invoice detail then select print | Browser print layout includes immutable source values and currency; no API mutation or new financial record | React UI-08 in Draft PR #110; CI run 561 passed. Legacy remains active |
| AUD-UI-001 | Browse audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Selected branch, optional entity and entity ID | Read-only list, server pagination, inspect safe JSON payload; no edit/delete/export action | React UI-09 in Draft PR #111; CI run 563 passed. Legacy remains active |
| REP-001 | Load summary | `report.view` | `GET /reports/summary?from=&to=&branchId=` | date range + selected branch | Server KPIs | React UI-10 in Draft PR #112; CI run 571 passed. Legacy remains active |
| REP-002 | Load expiring subscriptions | `report.view` | `GET /reports/expiring?days=7&branchId=` | selected branch | Server rows | React UI-10 in Draft PR #112; CI run 571 passed. Legacy remains active |
| REP-003 | Load debtors | `report.view` | `GET /reports/debtors?branchId=` | selected branch | Currency-aware rows | React UI-10 in Draft PR #112; CI run 571 passed. Legacy remains active |
| REP-004 | View trial balance | `report.view` | `GET /reports/trial-balance?branchId=` | selected branch | Per-account debit/credit totals, branch totals and balanced status | React UI-10 in Draft PR #112; CI run 571 passed. Legacy remains active |

| ORG-001 | Branch administration | `branch.manage` | `GET /branches?includeInactive=true`, `POST /branches`, `PATCH /branches/:id` | Branch code/name/currency/timezone on create; name/address/phone/status on update | Owner-only create/edit and confirmation before deactivation; backend validates immutable currency/timezone | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| ORG-002 | Branch hours and closures | `branch.manage` | `GET /branches/:id/schedule`, `PUT /branches/:id/hours`, `POST /branches/:id/closures`, `DELETE /branches/:id/closures/:closureId` | Weekly intervals and closure date ranges/reasons | Server validates intervals, branch scope and closure range | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| ORG-003 | Plan administration | `plan.manage` | `GET /plans?includeInactive=true`, `POST /plans`, `PATCH /plans/:id` | Duration, sessions, access scope, currency, price, freeze limit, active state | Owner/global plan scope and branch manager restrictions are enforced by server and UI | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| ORG-004 | Branch-specific plan pricing | `plan.manage` | `PUT /plans/:id/branch-prices/:branchId`, `DELETE /plans/:id/branch-prices/:branchId` | Price in target branch currency; empty override removes override | Server validates plan/branch scope and currency | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| ORG-005 | Staff profiles and accounts | `staff.manage` for other accounts; `staff.self.update` for own profile | `GET /staff`, `POST /staff`, `PATCH /staff/:id` (another account only), `PATCH /staff/me` (current account only) | Name, phone and email; temporary password is a separate admin operation | Self-service cannot change roles, assignments, status or password; backend grantability and scope checks remain authoritative | React UI-12; HR-01 route split and regression coverage |
| ORG-006 | Staff roles and branch assignments | `staff.manage` | `PUT /staff/:id/assignments` | Multiple role/branch assignments | Replace-all confirmation; UI role choices respect owner/manager grant limits; backend authoritative | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |
| ORG-007 | Staff activation and password reset | `staff.manage` | `POST /staff/:id/enable`, `POST /staff/:id/disable`, `POST /staff/:id/password` | Status action or temporary password (12+ chars) | Confirmation, session revocation, mandatory first-login password change; cannot disable/reset self | React UI-12 in Draft PR #114; CI run 611 passed. Legacy remains active |

| IMP-001 | Validate member CSV | `import.run` | `POST /imports/members` with `dryRun=true` | Branch ID + CSV content | Server checks every row; display row/field errors and summary; no writes on failed validation | React UI-11 in Draft PR #113; CI run 572 passed. Legacy remains active |
| IMP-002 | Commit validated member CSV | `import.run` | `POST /imports/members` with `dryRun=false` | Exact same CSV content and branch as successful preview | Commit enabled only while content exactly matches successful preview; server revalidates atomically; after ambiguous error inspect member list before retry | React UI-11 in Draft PR #113; CI run 572 passed. Legacy remains active |

## Migration status

- UI-04 Reception: merged and deployed in PR #96.
- UI-05 Members/subscription/payment workflows: React workspace merged in PRs #100 and #103. Retirement of the legacy Members tab remains Draft PR #107; legacy tab is still active in production.
- UI-06 Leads: Draft PR #108; CI run 518 passed. Legacy tab remains active.
- UI-07 Cash & payments: Draft PR #109; CI run 544 passed. Legacy tab remains active.
- UI-08 Invoices: Draft PR #110; CI run 561 passed. Legacy tab remains active. Issuance and credit-note issuance remain unavailable without approved backend write contracts.
- UI-09 Audit log: Draft PR #111; CI run 563 passed. Legacy tab remains active.
- UI-10 Reports: Draft PR #112; CI run 571 passed. Legacy tab remains active.
- UI-11 Member import: Draft PR #113; CI run 572 passed. Legacy tab remains active.
- UI-12 Administration: Draft PR #114; CI run 611 passed. Legacy tab remains active.
- No legacy tab has been removed from production. All migration PRs remain Draft until reviewed, CI/browser regression passes, and retirement is explicitly approved.

## List pagination

The member list already uses server pagination. Leads, payments, invoices, check-ins, cash sessions and audit logs use the shared `{items,total,page,pageSize}` contract with a maximum page size of 100. The Dashboard provides previous/next navigation for the interactive list screens, including the branch-scoped audit log viewer.

## Global interaction rules

1. A control is implemented only if it triggers the listed API operation and renders the server response.
2. Mutating operations use a busy state; payment/subscription/import operations use idempotency where supported.
3. Sensitive operations require explicit confirmation or reason capture (member transfer, subscription cancellation, refund).
4. A denied permission or out-of-scope resource must display the server error; hiding a button is not authorization.
5. Empty, loading, validation, network, unauthorized and server-error states must be added to the browser suite as each screen is completed.
6. Payment detail, manual allocation and allocation reversal were merged in PR #37. The audit log viewer is read-only and uses the backend's existing `audit.read` permission and branch filter. Invoice printing is implemented in main using the existing immutable invoice read API; manual invoice issue and credit-note issue remain unimplemented because their backend contracts are absent. The trial-balance UI is added in the current PR using the existing branch-scoped report API. Branch edit and activate/deactivate controls are now implemented and covered by a browser flow; backend remains authoritative for active-branch validation.


## Cross-branch stale-response protection

- Branch-scoped list/detail requests in members, leads, cash, invoices, audit, reports and administration use request-version and active-branch checks before applying responses.
- Payment details and member statements also ignore late responses after a different record or branch is selected.
- Member CSV validation state is invalidated on branch change; an old dry-run result cannot authorize a commit under a different branch.
- Browser regression tests deliberately delay the previous branch response for leads, invoices and reports, then verify that the newly selected branch remains visible.
- Verification: full CI run **611 passed** on the current UI-12 branch head, including **64 Playwright browser tests**.


## Role and permission regression

- Playwright verifies workspace navigation against the backend permission sets for all six fixed staff roles: OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER and KIOSK.
- A branch-manager regression verifies the Administration workspace exposes only Staff & access, does not request branch or plan administration data, and offers only RECEPTIONIST, TRAINER and KIOSK as grantable roles.
- A lead-conversion permission regression verifies that `lead.manage` permits follow-ups but conversion remains hidden without `member.write`.
- These are UI visibility/grantability checks; every API operation remains independently authorized by the backend.
- Verification: full stacked CI run **611 passed**; dashboard browser suite **64/64 passed**.
