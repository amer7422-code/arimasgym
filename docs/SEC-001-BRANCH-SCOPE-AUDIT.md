# SEC-001 — Branch-Scope Audit

**Date:** 2026-12-05  
**Baseline after fixes:** `main @ 1fa85bbaec4fa7958de1e3fbd179348d8414ffa0`  
**Architecture:** one gym organization, multiple branches; no tenant_id and no RLS. Branch isolation is enforced in NestJS services and tested at the API boundary.

## 1. Executive result

The controller/service audit covered the current operational endpoints for attendance, authentication, cash sessions, payments, invoices, payment allocations, health, imports, member app, members, leads, branches, staff, reports, audit logs, plans and subscriptions.

Three concrete branch-scope disclosure/write gaps were fixed and merged:

1. **Plan listing:** when `GET /plans` omitted `branchId`, branch-scoped staff previously received branch-specific plans from every branch. It now returns global plans plus plans for branches in the caller's scope. Explicit `branchId` is still checked.
2. **Staff listing:** `GET /staff` previously filtered users by an in-scope assignment but returned every assignment for those users, exposing other-branch role/assignment details. Nested assignments are now filtered to the caller's branch scope.
3. **Payment collection:** `POST /payments` previously checked the payment branch but did not check the member's home branch. A branch-scoped cashier could post a payment for a member outside their scope if they knew the member UUID. The service now returns 404 unless the member's home branch is in scope.

## 2. Merged changes and verification

| PR | Change | Result |
|---|---|---|
| [#16](https://github.com/amer7422-code/arimasgym/pull/16) | Default plan listing scope + staff assignment field scope | Merged as `dd64d2080fd9ccafe958cc5027fb2ab4604634c6` |
| [#17](https://github.com/amer7422-code/arimasgym/pull/17) | Payment collection member-home-branch scope | Merged as `1fa85bbaec4fa7958de1e3fbd179348d8414ffa0` |

Both PRs passed the full CI workflow: Prisma validation, empty PostgreSQL 16 migration, schema/migration diff, single-gym tenant-column guard, lint, typecheck, build, unit tests and E2E tests.

### Regression coverage added

- Branch manager does not see staff assignments in branches outside their scope.
- Branch manager's unfiltered plan list does not include another branch's private plans; owner still sees all.
- A receptionist in branch 2 cannot collect payment for a member whose home branch is branch 1; request returns 404.

## 3. Endpoint scope disposition

| Domain / endpoints | Current enforcement | Audit disposition |
|---|---|---|
| `POST/GET /check-ins` | `assertBranch` on branch; kiosk/reception permission | Scoped. Cross-branch member evaluation is an intentional access-control workflow; data returned to kiosk should remain minimal. |
| `GET/POST /cash-sessions`, close | permission + branch assertion or resource `canAccessBranch` | Scoped. |
| `GET/POST /payments`, detail, allocation, refund | permission + payment branch checks; collection now also checks member home branch | Scoped after PR #17. |
| `GET /invoices`, detail, allocation reversal | invoice/payment branch checks and query-scope filtering | Scoped. |
| `GET /members`, detail, statement; create/update/transfer | home-branch scope; explicit target-branch assertion on create/transfer | Scoped under the home-branch member-ownership model. |
| `GET/POST/PATCH /leads`, follow-up, conversion | lead branch checked; conversion delegates to member creation, which asserts target home branch | Scoped. |
| `GET /branches`; branch create/update | list filtered to scope; branch mutation permission is owner-only | Scoped. |
| `GET/POST/PATCH /staff`, assignments, password reset, enable/disable | list and nested assignments filtered; mutations use `loadManageable` and `checkGrantable` | Scoped after PR #16. |
| `GET/POST/PATCH /plans` | list filtered to global + allowed branch plans; plan mutation permission is owner-only | Scoped after PR #16. |
| `GET/POST/freeze/unfreeze/cancel /subscriptions` | sell checks member home branch and sale branch; resource actions check member home branch | Scoped. |
| `GET /reports/*`, `GET /audit-logs` | `scopedBranchIds`, branch filters and explicit `assertBranch` | Scoped. |
| `POST /imports/members` | import permission + `assertBranch` | Scoped. |
| `/member/*` | member token audience; memberId comes from authenticated member token, not request body | Own-member scope. |
| `/auth/*`, `/health/*` | staff/member auth separation; health routes intentionally public | Not branch-scoped by design. |

## 4. Explicit policy decisions still required

These are not silently changed by SEC-001:

1. **Consolidated member statement:** `MembersService.statement` checks that the caller can access the member's home branch, then returns that member's receivable ledger lines across branches, grouped by currency. This matches the current centralized member-account model, but the product owner must explicitly confirm that a home-branch manager may see the member's consolidated cross-branch financial history.
2. **Cross-branch attendance:** kiosks/reception in an authorized branch can evaluate a member from another home branch to decide whether their subscription permits entry. Keep the response limited to the information needed for access decisions; do not turn this into unrestricted member search.
3. **Payment linked to subscription:** collection now validates member home-branch scope and payment branch scope. The optional `subscriptionId` currently verifies that the subscription belongs to the member, but does not explicitly require the subscription's sold branch/currency to match the collecting branch. Add a separate FIN-INV decision/test so cross-branch collection cannot silently create credit in one currency while leaving an invoice outstanding in another.
4. **No RLS:** database row-level security is not present. Every new controller/service must continue to use the central scope helpers and negative E2E tests; do not add tenant_id or imply database-enforced branch isolation.

## 5. Remaining acceptance work

- Review every new endpoint against this table before merge.
- Add an API-level branch-scope matrix test as routes expand.
- Resolve the consolidated statement and cross-branch payment/subscription policy before implementing cross-branch finance workflows.
- Keep UI branch selectors informational only; backend scope remains authoritative.
