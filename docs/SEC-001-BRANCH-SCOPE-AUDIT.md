# SEC-001 — Branch-Scope Audit

**Date:** 2026-12-05  
**Current baseline:** `main @ 87c1a5980f48a5b7839c4e4ce8216a2c5ebe7867`  
**Architecture:** one gym organization, multiple branches; no tenant_id and no RLS. Branch isolation is enforced in NestJS services and tested at the API boundary.

## 1. Executive result

The controller/service audit covered the current operational endpoints for attendance, authentication, cash sessions, payments, invoices, payment allocations, health, imports, member app, members, leads, branches, staff, reports, audit logs, plans and subscriptions.

Four concrete branch-scope disclosure/write gaps were fixed across the prior work and this follow-up:

1. **Plan listing:** when `GET /plans` omitted `branchId`, branch-scoped staff previously received branch-specific plans from every branch. It now returns global plans plus plans for branches in the caller's scope. Explicit `branchId` is still checked.
2. **Staff listing:** `GET /staff` previously filtered users by an in-scope assignment but returned every assignment for those users, exposing other-branch role/assignment details. Nested assignments are now filtered to the caller's branch scope.
3. **Payment collection:** `POST /payments` previously checked the payment branch but did not check the member's home branch. A branch-scoped cashier could post a payment for a member outside their scope if they knew the member UUID. The service now returns 404 unless the member's home branch is in scope.
4. **Member statement:** `GET /members/:id/statement` previously checked only the member's home branch, then returned all receivable journal lines from every branch. It now returns only journal lines whose journal-entry branch is in the caller's scope; OWNER retains consolidated all-branch visibility. Each row includes `branchId` so the scope is explicit.

## 2. Merged changes and verification

| PR | Change | Result |
|---|---|---|
| [#16](https://github.com/amer7422-code/arimasgym/pull/16) | Default plan listing scope + staff assignment field scope | Merged as `dd64d2080fd9ccafe958cc5027fb2ab4604634c6` |
| [#17](https://github.com/amer7422-code/arimasgym/pull/17) | Payment collection member-home-branch scope | Merged as `1fa85bbaec4fa7958de1e3fbd179348d8414ffa0` |
| [#22](https://github.com/amer7422-code/arimasgym/pull/22) | Statement ledger lines filtered to visible branches; subscription/payment currency and invoice linkage validation | Merged as `dc8fd24c8e07c46f965fc1b67384d4b72be9b2ce`; CI run `47518077880` succeeded |
| [#25](https://github.com/amer7422-code/arimasgym/pull/25) | Exact controller route access policy, fixed role matrix and branch-scope helper invariants | Merged as `47514fc46b3fc9a1cc3e476b2ce1159b65c1a554` (squashed with #27); CI run `47605708538` succeeded |
| [#26](https://github.com/amer7422-code/arimasgym/pull/26) | Cross-branch subscription read and cash-session list/close IDOR regressions | Merged as `3c1bfe09991e0fce95e338938c0f48c3b0700c76`; CI run `47604623638` succeeded |

PRs #16, #17, #22, #25 and #26 passed the full CI workflow: Prisma validation, empty PostgreSQL 16 migration, schema/migration diff, single-gym tenant-column guard, lint, typecheck, build, unit tests and E2E tests.

### Regression coverage added

- Branch manager does not see staff assignments in branches outside their scope.
- Branch manager's unfiltered plan list does not include another branch's private plans; owner still sees all.
- A receptionist in branch 2 cannot collect payment for a member whose home branch is branch 1; request returns 404.
- A receptionist cannot read a subscription or list/close a cash session belonging to another branch; resource reads return 404 and branch-filtered lists omit the resource (PR #26).

## 3. Endpoint scope disposition

| Domain / endpoints | Current enforcement | Audit disposition |
|---|---|---|
| `POST/GET /check-ins` | `assertBranch` on branch; kiosk/reception permission | Scoped. Cross-branch member evaluation is an intentional access-control workflow; data returned to kiosk should remain minimal. |
| `GET/POST /cash-sessions`, close | permission + branch assertion or resource `canAccessBranch` | Scoped. |
| `GET/POST /payments`, detail, allocation, refund | permission + payment/member/subscription/invoice branch checks; linked subscription currency and invoice relationship are validated before writes | Scoped after PR #17 and this follow-up. |
| `GET /invoices`, detail, allocation reversal | invoice/payment branch checks and query-scope filtering | Scoped. |
| `GET /members`, detail, statement; create/update/transfer | home-branch scope; explicit target-branch assertion on create/transfer; statement ledger lines additionally filtered by journal-entry branch | Scoped. Owner sees consolidated entries; branch staff see only their branch-scope entries. |
| `GET/POST/PATCH /leads`, follow-up, conversion | lead branch checked; conversion delegates to member creation, which asserts target home branch | Scoped. |
| `GET /branches`; branch create/update | list filtered to scope; branch mutation permission is owner-only | Scoped. |
| `GET/POST/PATCH /staff`, assignments, password reset, enable/disable | list and nested assignments filtered; mutations use `loadManageable` and `checkGrantable` | Scoped after PR #16. |
| `GET/POST/PATCH /plans` | list filtered to global + allowed branch plans; plan mutation permission is owner-only | Scoped after PR #16. |
| `GET/POST/freeze/unfreeze/cancel /subscriptions` | sell checks member home branch and sale branch; resource actions check member home branch | Scoped. |
| `GET /reports/*`, `GET /audit-logs` | `scopedBranchIds`, branch filters and explicit `assertBranch` | Scoped. |
| `POST /imports/members` | import permission + `assertBranch` | Scoped. |
| `/member/*` | member token audience; memberId comes from authenticated member token, not request body | Own-member scope. |
| `/auth/*`, `/health/*` | staff/member auth separation; health routes intentionally public | Not branch-scoped by design. |

## 4. Policy decisions resolved by this follow-up

1. **Consolidated member statement:** OWNER may view the full member receivable ledger across all branches. Staff with limited branch scope see only journal lines whose journal-entry branch is within their scope. The member's home branch must also be within scope. Running balances are recalculated over the visible rows, separately per currency. This avoids disclosing another branch's financial activity to a branch manager.
2. **Payment linked to subscription:** the linked subscription must belong to the selected member, its sold-at branch must be within the caller's branch scope, and its currency must match the collecting branch currency. If both `subscriptionId` and `invoiceId` are supplied, the invoice must belong to the same member, have the collecting currency, and contain a line for that subscription. A mismatch is rejected before journal/payment creation. Cross-branch collection in the same currency is allowed only when the caller is authorized for the member home branch, collecting branch and subscription sold-at branch; no foreign-exchange conversion is implied.
3. **Cross-branch attendance:** kiosks/reception in an authorized branch can evaluate a member from another home branch to decide whether their subscription permits entry. Keep the response limited to the information needed for access decisions; do not turn this into unrestricted member search.
4. **No RLS:** database row-level security is not present. Every new controller/service must continue to use the central scope helpers and negative E2E tests; do not add tenant_id or imply database-enforced branch isolation.

## 5. Remaining acceptance work

- Review every new endpoint against this table before merge.
- PR #25 merged `src/auth/permissions.spec.ts` and `docs/RBAC-PERMISSION-MATRIX.md`; exact route-to-access-policy mapping, exact role permissions and branch-scope helper invariants pass CI run `47604369589`.
- PR #26 merged negative resource-IDOR E2E cases for cross-branch subscription and cash-session reads/mutations; CI run `47604623638` passed.
- Current controller route inventory is classified and high-risk branch-owned resource families have negative E2E coverage. Remaining route × role × branch cases should be added as new endpoints or workflows are introduced; this is continuing regression work, not evidence of PostgreSQL RLS or exhaustive Cartesian coverage.
- Keep UI branch selectors informational only; backend scope remains authoritative.
