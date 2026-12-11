# SEC-001 — Branch-Scope Audit

**Original audit date:** 2026-12-05  
**Original audit baseline:** `main @ e2c699f6fb5435e2e207f6eb5d2832ac50ad8b5d`  
**Latest security supplement:** `main @ 327a9e3290843458a27e431969d8ffdc08c9a29a` (2026-12-11; field-level privacy changes on maintenance branch)  
**Architecture:** one gym organization, multiple branches; no tenant_id and no RLS. Branch isolation is enforced in NestJS services and tested at the API boundary.

## 1. Executive result

The controller/service audit covered the current operational endpoints for attendance, authentication, cash sessions, payments, invoices, payment allocations, health, imports, member app, members, leads, branches, staff, reports, audit logs, plans and subscriptions.

Six concrete branch-scope disclosure/write gaps have now been fixed across the prior work and this follow-up:

1. **Plan listing:** when `GET /plans` omitted `branchId`, branch-scoped staff previously received branch-specific plans from every branch. It now returns global plans plus plans for branches in the caller's scope. Explicit `branchId` is still checked.
2. **Staff listing:** `GET /staff` previously filtered users by an in-scope assignment but returned every assignment for those users, exposing other-branch role/assignment details. Nested assignments are now filtered to the caller's branch scope.
3. **Payment collection:** `POST /payments` previously checked the payment branch but did not check the member's home branch. A branch-scoped cashier could post a payment for a member outside their scope if they knew the member UUID. The service now returns 404 unless the member's home branch is in scope.
4. **Member statement:** `GET /members/:id/statement` previously checked only the member's home branch, then returned all receivable journal lines from every branch. It now returns only journal lines whose journal-entry branch is in the caller's scope; OWNER retains consolidated all-branch visibility. Each row includes `branchId` so the scope is explicit.
5. **Cross-branch attendance disclosure:** a receptionist or kiosk could evaluate a member from another home branch, as required for shared-branch access, but denied decisions and the check-in history exposed that member's name, number and balance. Denied cross-branch decisions now retain the access result/reason while hiding member identity, balance and subscription details in both the immediate response and history. Allowed cross-branch access still returns the operational identity needed at the door.
6. **Debtor report ledger scope:** the debtor report filtered members by home branch but aggregated receivable journal lines from every branch. A manager could therefore see a member's balance movements posted in a branch outside the manager's scope. The query now filters both the member home branch and journal-entry branch to the caller's visible branches; OWNER retains all-branch results.
## 2. Merged changes and verification

| PR | Change | Result |
|---|---|---|
| [#16](https://github.com/amer7422-code/arimasgym/pull/16) | Default plan listing scope + staff assignment field scope | Merged as `dd64d2080fd9ccafe958cc5027fb2ab4604634c6` |
| [#17](https://github.com/amer7422-code/arimasgym/pull/17) | Payment collection member-home-branch scope | Merged as `1fa85bbaec4fa7958de1e3fbd179348d8414ffa0` |
| [#22](https://github.com/amer7422-code/arimasgym/pull/22) | Statement ledger lines filtered to visible branches; subscription/payment currency and invoice linkage validation | Merged as `dc8fd24c8e07c46f965fc1b67384d4b72be9b2ce`; CI run `47518077880` succeeded |
| [#25](https://github.com/amer7422-code/arimasgym/pull/25) | Exact controller route access policy, fixed role matrix and branch-scope helper invariants | Merged as `d13354ec41ce4086e4e53e14f1935019ec57d5e8`; CI run `47604369589` succeeded |
| [#26](https://github.com/amer7422-code/arimasgym/pull/26) | Cross-branch subscription read and cash-session list/close IDOR regressions | Merged as `3c1bfe09991e0fce95e338938c0f48c3b0700c76`; CI run `47604623638` succeeded |
| [#28](https://github.com/amer7422-code/arimasgym/pull/28) | Suppress denied cross-branch attendance details in response/history and restrict debtor balances to visible journal branches | Merged as `e335fb113a4a97a05b890b4f3017c8127ab5efe8`; CI run `47606321627` succeeded |

PRs #16, #17, #22, #25, #26 and #28 passed the full CI workflow: Prisma validation, empty PostgreSQL 16 migration, schema/migration diff, single-gym tenant-column guard, lint, typecheck, build, unit tests and E2E tests.

### Regression coverage added

- Branch manager does not see staff assignments in branches outside their scope.
- Branch manager's unfiltered plan list does not include another branch's private plans; owner still sees all.
- A receptionist in branch 2 cannot collect payment for a member whose home branch is branch 1; request returns 404.
- A receptionist cannot read a subscription or list/close a cash session belonging to another branch; resource reads return 404 and branch-filtered lists omit the resource (PR #26).
- A denied cross-branch check-in reveals only the decision/reason; member identity, balance and subscription details are suppressed in both response and history (PR #28).
- Debtor balances are aggregated only from journal entries posted in visible branches as well as members whose home branch is visible; regression test proves a branch manager cannot see the member's USD balance posted in an out-of-scope branch (PR #28).

## 3. Endpoint scope disposition

| Domain / endpoints | Current enforcement | Audit disposition |
|---|---|---|
| `POST/GET /check-ins` | `assertBranch` on branch; kiosk/reception permission; denied cross-branch responses/history suppress member details | Scoped; allowed cross-branch identity is limited to door operations. |
| `GET/POST /cash-sessions`, close | permission + branch assertion or resource `canAccessBranch` | Scoped. |
| `GET/POST /payments`, detail, allocation, refund | permission + payment/member/subscription/invoice branch checks; linked subscription currency and invoice relationship are validated before writes | Scoped after PR #17 and this follow-up. |
| `GET /invoices`, detail, allocation reversal | invoice/payment branch checks and query-scope filtering | Scoped. |
| `GET /members`, detail, statement; create/update/transfer | home-branch scope; explicit target-branch assertion on create/transfer; statement ledger lines additionally filtered by journal-entry branch | Scoped. Owner sees consolidated entries; branch staff see only their branch-scope entries. |
| `GET/POST/PATCH /leads`, follow-up, conversion | lead branch checked; conversion delegates to member creation, which asserts target home branch | Scoped. |
| `GET /branches`; branch create/update | list filtered to scope; branch mutation permission is owner-only | Scoped. |
| `GET/POST/PATCH /staff`, assignments, password reset, enable/disable | list and nested assignments filtered; mutations use `loadManageable` and `checkGrantable` | Scoped after PR #16. |
| `GET/POST/PATCH /plans` | list filtered to global + allowed branch plans; plan mutation permission is owner-only | Scoped after PR #16. |
| `GET/POST/freeze/unfreeze/cancel /subscriptions` | sell checks member home branch and sale branch; resource actions check member home branch | Scoped. |
| `GET /reports/*`, `GET /audit-logs` | `scopedBranchIds`, branch filters and explicit `assertBranch`; debtor report now filters both member home branch and journal-entry branch | Scoped after follow-up. |
| `POST /imports/members` | import permission + `assertBranch` | Scoped. |
| `/member/*` | member token audience; memberId comes from authenticated member token, not request body | Own-member scope. |
| `/auth/*`, `/health/*` | staff/member auth separation; health routes intentionally public | Not branch-scoped by design. |

## 4. Policy decisions resolved by this follow-up

1. **Consolidated member statement:** OWNER may view the full member receivable ledger across all branches. Staff with limited branch scope see only journal lines whose journal-entry branch is within their scope. The member's home branch must also be within scope. Running balances are recalculated over the visible rows, separately per currency. This avoids disclosing another branch's financial activity to a branch manager.
2. **Payment linked to subscription:** the linked subscription must belong to the selected member, its sold-at branch must be within the caller's branch scope, and its currency must match the collecting branch currency. If both `subscriptionId` and `invoiceId` are supplied, the invoice must belong to the same member, have the collecting currency, and contain a line for that subscription. A mismatch is rejected before journal/payment creation. Cross-branch collection in the same currency is allowed only when the caller is authorized for the member home branch, collecting branch and subscription sold-at branch; no foreign-exchange conversion is implied.
3. **Cross-branch attendance:** kiosks/reception in an authorized branch can evaluate a member from another home branch to decide whether their subscription permits entry. For a denied cross-branch decision, return the decision/reason only; suppress member identity, balance and subscription details in both response and history. For an allowed decision, return only the identity and subscription fields needed for door operations; do not turn this into unrestricted member search.
4. **No RLS:** database row-level security is not present. Every new controller/service must continue to use the central scope helpers and negative E2E tests; do not add tenant_id or imply database-enforced branch isolation.

## 5. Acceptance result and continuing regression rule

The SEC-001 baseline audit is complete for the current controller inventory: each route has an explicit access classification, each domain family has a documented branch-scope disposition, and high-risk branch-owned resource families have negative E2E coverage. PR #25 merged `src/auth/permissions.spec.ts` and `docs/RBAC-PERMISSION-MATRIX.md`; exact route-to-access-policy mapping, exact role permissions and branch-scope helper invariants pass CI run `47604369589`. PR #26 merged cross-branch subscription and cash-session IDOR regressions; CI run `47604623638` passed. PR #28 merged denied cross-branch attendance response/history suppression and debtor journal-entry branch filtering; CI run `47606321627` passed.

This is not an exhaustive Cartesian test of every role × route × branch combination and does not imply PostgreSQL RLS. Every new or materially changed endpoint must update this audit, declare its route policy, apply branch scope in the service, and add negative E2E coverage for its resource family in the same PR. UI branch selectors remain informational; backend scope is authoritative.


## 6. Field-level financial privacy supplement — 2026-12-11

The earlier branch-scope audit verified resource and journal-entry visibility, but did not fully gate monetary fields inside member and subscription projections. The following additional protections are now required:

1. `GET /members` and member-creation list projections do not return phone numbers. Phone remains a server-side search key; the authorized individual profile may return the phone.
2. `GET /members/:id` always returns operational profile and subscription state. Member balance is included only when the caller has both `member.read` and `invoice.read` in the combined branch scope; its calculation is restricted to journal-entry branches in that same scope.
3. Each subscription summary in a member profile includes price/currency only when both `member.read` and `invoice.read` are held in the member's home branch and the subscription's `soldAtBranchId`. `GET /subscriptions/:id` applies the same rule to its financial fields while preserving operational status/date/access fields for member readers.
4. `GET /members/:id/statement` requires both `member.read` and `invoice.read`; the guard narrows the branch scope to branches where both are held, and the service limits ledger rows and running balances to that scope.
5. UI hiding is supplementary only. API response projection and route authorization are the security boundary.
6. Check-in decisions continue to use the member balance server-side, but the response includes balance/currency only when the staff member also holds `invoice.read` in the check-in branch. A KIOSK with `checkin.record` alone receives the access decision and required door identity, not the member's financial balance.
7. Payment collection/refund responses expose the payment record under their payment-specific permissions, but the member-wide aggregate balance is returned only when `invoice.read` is held in the payment branch.
8. Subscription sale, freeze, unfreeze and cancellation responses retain operational status/date/access fields for permitted operators, but omit price/listPrice/currency and member balance unless both `member.read` and `invoice.read` are held in the member's home branch and the subscription's sold-at branch.
9. Report summary and trial balance require `report.view` + `invoice.read`; debtors additionally requires `member.read`; expiring reports require `report.view` + `member.read`. The permission guard narrows branch scope to the intersection of those permissions.

**Open review dependency — PRs #146/#147/#149:** the proposed subscription register currently returns member phone and subscription price/currency under `member.read` alone. This is a merge blocker. The corrected contract must (a) omit phone from every bulk register row while allowing server-side phone search without echoing the value, and (b) make price/currency optional response fields, included only when the caller has both `member.read` and `invoice.read` in the member's home branch **and** the subscription's `soldAtBranchId`. The balance/price calculation and returned fields must not widen the caller's branch scope. The UI must tolerate absent financial fields. Add negative E2E assertions for a member reader without `invoice.read`, and positive assertions for an authorized reader whose combined permission scope includes both branches. Do not treat an open PR's draft contract as an approved exception to this policy.

Verification status: code and regression tests have been updated on the maintenance branch; no local build, tests, CI, merge or deployment has been run in this work session.
