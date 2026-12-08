# Admin Action Catalog — Current Dashboard

**Baseline:** `main @ 1e44a71a8d3834a47b0936624598af1516b08289`  
**Companion:** `docs/DASHBOARD-SCREEN-MAP.md`  
**Rule:** the Backend remains authoritative. The browser may validate for usability but cannot grant permission, decide branch access, or calculate financial truth.

| Action ID | Screen / control | Permission | API operation | Input / validation | Confirmation / result | Status |
|---|---|---|---|---|---|---|
| AUTH-001 | Staff login | Public login endpoint | `POST /auth/staff/login` | login + password | Session token; errors displayed | Implemented |
| AUTH-002 | Change own password | Authenticated staff | `POST /auth/password` | current + new password | Success returns to authenticated session | Implemented |
| AUTH-003 | Logout | Authenticated staff | `POST /auth/logout` | refresh token | Local session clears even if network fails | Implemented |
| REC-001 | Load today's check-ins | `checkin.record` | `GET /check-ins?branchId=...` | selected branch | Refresh list | Implemented |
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
| LEAD-001 | List leads / due follow-ups | `lead.manage` | `GET /leads?branchId=&due=` | selected branch + due filter | Server pagination, due filter, loading/error/empty states | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active. |
| LEAD-002 | Create lead | `lead.manage` | `POST /leads` | name, phone, source, next follow-up | Validated form, server response, refresh list | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active. |
| LEAD-003 | Record follow-up | `lead.manage` | `POST /leads/:id/follow-ups` | required follow-up note | Inline form, server response, refresh list | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active. |
| LEAD-004 | Convert lead to member | `lead.manage` + `member.write` | `POST /leads/:id/convert` | lead ID | Permission-gated action; show server-generated member number | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active. |
| LEAD-005 | Mark lead lost | `lead.manage` | `PATCH /leads/:id` | status=LOST | Server response and refreshed status | React UI-06 in Draft PR #108; CI run 518 passed. Legacy remains active. |
| CASH-001 | Open cash session | `cash.session` | `POST /cash-sessions/open` | branch + opening float | Refresh session state | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-002 | Close cash session | `cash.session` | `POST /cash-sessions/:id/close` | counted cash + note | Display server-calculated expected cash/difference | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-003 | List today's payments | `payment.collect` | `GET /payments?branchId=&from=&to=` | selected branch + date range | List refresh | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-004 | Refund payment | `payment.refund` | `POST /payments/:id/refund` | amount + reason prompt | Idempotency key; server enforces refundable amount | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-005 | View payment details and active allocations | `payment.collect` | `GET /payments/:id` | payment ID | Show receipt, refunds, active allocations and server-calculated unallocated balance with currency | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-006 | Allocate unallocated payment credit to an invoice | `payment.allocate` + `invoice.read` | `GET /invoices?memberId=...`, `POST /payments/:id/allocations` | Select an open invoice for the same member and currency | Idempotency key; backend revalidates branch, member, currency and outstanding amount | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-007 | Reverse an active payment allocation | `payment.allocate` | `POST /payment-allocations/:id/reverse` | allocation ID | Confirmation; idempotency key; refresh payment detail and unallocated balance | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| CASH-008 | Review cash-session history and close reconciliation | `cash.session` | `GET /cash-sessions?branchId=&page=&pageSize=` | Selected branch | Server-paginated session history; opening float, expected cash, counted cash, difference and open/closed status; read-only | React UI-07 in Draft PR #109; legacy remains active in `/admin/` |
| INV-001 | List invoices | `invoice.read` | `GET /invoices?branchId=&page=&pageSize=` | selected branch | Server pagination; previous/next navigation and empty state | React UI-08 in Draft PR #110; CI pending. Legacy remains active |
| INV-002 | View invoice detail | `invoice.read` | `GET /invoices/:id` | invoice ID | Lines, totals, allocations, credit notes | React UI-08 in Draft PR #110; CI pending. Legacy remains active |
| INV-003 | Print issued invoice | `invoice.read` | `GET /invoices/:id` (existing detail contract) | Open invoice detail then select print | Browser print layout includes immutable source values and currency; no API mutation or new financial record | React UI-08 in Draft PR #110; CI pending. Legacy remains active |
| AUD-UI-001 | Browse audit log | `audit.read` | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Selected branch, optional entity and entity ID | Read-only list, server pagination, inspect safe JSON payload; no edit/delete/export action | React UI-09 in Draft PR #111; CI pending. Legacy remains active |
| REP-001 | Load summary | `report.view` | `GET /reports/summary?from=&to=&branchId=` | date range + selected branch | Server KPIs | React UI-10 in Draft PR #112; CI pending. Legacy remains active |
| REP-002 | Load expiring subscriptions | `report.view` | `GET /reports/expiring?days=7&branchId=` | selected branch | Server rows | React UI-10 in Draft PR #112; CI pending. Legacy remains active |
| REP-003 | Load debtors | `report.view` | `GET /reports/debtors?branchId=` | selected branch | Currency-aware rows | React UI-10 in Draft PR #112; CI pending. Legacy remains active |
| REP-004 | View trial balance | `report.view` | `GET /reports/trial-balance?branchId=` | selected branch | Per-account debit/credit totals, branch totals and balanced status | React UI-10 in Draft PR #112; CI pending. Legacy remains active |
| IMP-001 | Dry-run member import | `import.run` | `POST /imports/members` | branch + CSV + dryRun=true | Display preview/errors | React UI-11 in Draft PR #113; CI pending. Legacy remains active |
| IMP-002 | Commit member import | `import.run` | `POST /imports/members` | branch + CSV + dryRun=false | Server result; no client-side success assumption | React UI-11 in Draft PR #113; CI pending. Legacy remains active |
| ADM-001 | List branches | Branch-scoped | `GET /branches?includeInactive=true` | authenticated staff scope | Visible branches only | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-002 | Create branch | `branch.manage` (owner only) | `POST /branches` | code, name, timezone, currency | Refresh administration | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-012 | Edit branch details and activation | `branch.manage` (owner only) | `PATCH /branches/:id` | name, address, phone, isActive; currency/timezone remain immutable | Explicit confirmation before deactivation; refresh branch selector and administration | Implemented in main by PR #34 || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-003 | List plans | Authenticated staff; branch scoped | `GET /plans?includeInactive=true` | branch scope | Global + visible-branch plans | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-004 | Create plan | `plan.manage` (owner only) | `POST /plans` | name, duration, price, access, optional branch | Refresh administration | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-005 | Toggle plan active state | `plan.manage` | `PATCH /plans/:id` | isActive | Refresh administration | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-006 | List staff | `staff.manage` | `GET /staff` | branch scope | Nested assignments limited to caller's branches | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-007 | Create staff | `staff.manage` | `POST /staff` | name, phone, password, role, branch | Server validates grantable role/scope | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-008 | Edit staff profile | `staff.manage` | `PATCH /staff/:id` | name, phone, email | Refresh admin list | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-009 | Change staff assignments | `staff.manage` | `PUT /staff/:id/assignments` | one or more role/branch pairs; duplicate pairs rejected client-side and all scope/grantability revalidated server-side | Explicit confirmation; refresh staff list | Implemented — multi-assignment editor| React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-010 | Enable / disable staff | `staff.manage` | `POST /staff/:id/enable`, `POST /staff/:id/disable` | staff ID | Refresh admin list | Implemented || React UI-12 in Draft PR #114; CI pending. Legacy remains active |
| ADM-011 | Reset staff password | `staff.manage` | `POST /staff/:id/password` | new temporary password | Must-change flag, session-version increment and refresh-session revocation; staff can only access `/auth/me` and `/auth/password` until changed | Implemented| React UI-12 in Draft PR #114; CI pending. Legacy remains active |

## Migration status

- UI-06 Leads: React implementation in Draft PR #108; CI run 518 passed. Legacy tab remains active.
- UI-07 Cash & payments: React implementation in Draft PR #109; latest full CI is pending after correcting the allocation-reversal test mock. Legacy tab remains active.
- UI-08 Invoices: React list, detail and immutable print workflow in Draft PR #110; latest CI pending. Invoice issuance and credit-note issuance remain unavailable because no approved backend write contracts exist.
- UI-09 Audit log: React read-only list, entity filters, pagination and safe payload inspection in Draft PR #111; latest CI pending. Legacy tab remains active.
- UI-10 Reports: React date-range, currency-separated revenue/collections/debtors, expiring subscriptions and per-currency trial balance in Draft PR #112; latest CI pending.
- UI-11 Member import: React CSV upload/paste, dry-run, row errors and exact-content commit gate in Draft PR #113; latest CI pending.
- UI-12 Administration: React branches, schedules/closures, plans, branch prices, staff profiles, assignments, status and temporary-password workflows in Draft PR #114; latest CI pending.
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
