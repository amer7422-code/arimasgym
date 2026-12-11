# RBAC Permission Matrix

**Version:** 1.2  
**Date:** 2026-12-11 (rechecked against current permissions implementation)  
**Source of truth:** `src/common/permissions.ts`, `src/auth/auth.guard.ts`, controller decorators and service-level branch-scope checks.  
**Model:** one organization with multiple branches. Roles are fixed in code; custom roles and tenant isolation are not implemented.

## 1. Role-to-permission matrix

| Permission | OWNER | BRANCH_MANAGER | RECEPTIONIST | ACCOUNTANT | TRAINER | KIOSK |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `branch.manage` | ✓ | — | — | — | — | — |
| `staff.manage` | ✓ | ✓ | — | — | — | — |
| `member.read` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `member.write` | ✓ | ✓ | ✓ | — | — | — |
| `lead.manage` | ✓ | ✓ | ✓ | — | — | — |
| `plan.manage` | ✓ | — | — | — | — | — |
| `subscription.sell` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.freeze` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.cancel` | ✓ | ✓ | — | — | — | — |
| `discount.apply` | ✓ | ✓ | — | — | — | — |
| `payment.collect` | ✓ | ✓ | ✓ | ✓ | — | — |
| `payment.refund` | ✓ | ✓ | — | ✓ | — | — |
| `invoice.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `invoice.issue` | ✓ | ✓ | — | ✓ | — | — |
| `credit_note.issue` | ✓ | ✓ | — | ✓ | — | — |
| `payment.allocate` | ✓ | ✓ | — | ✓ | — | — |
| `cash.session` | ✓ | ✓ | ✓ | ✓ | — | — |
| `checkin.record` | ✓ | ✓ | ✓ | — | — | ✓ |
| `report.view` | ✓ | ✓ | — | ✓ | — | — |
| `import.run` | ✓ | ✓ | — | — | — | — |
| `audit.read` | ✓ | ✓ | — | ✓ | — | — |

`OWNER` receives every permission in every branch. **Permissions are held per branch** (owner decision 2026-12-07): a role assigned in one branch grants its permissions in that branch only. A branch-null assignment grants its role's permissions in every branch. A user who is `BRANCH_MANAGER` in KRT1 and `RECEPTIONIST` in OMD1 can refund, apply discounts, view reports and manage staff in KRT1 only, and has receptionist permissions in OMD1.

## 2. Controller operation policy

The global `AuthGuard` requires a valid staff token for all routes unless explicitly marked public or member-audience. Class-level permissions apply to every route in that controller unless a method declares its own permission set.

| API group / operation | Required permission or audience |
|---|---|
| `GET /health`, `GET /health/live`, `GET /health/ready` | Public health probes |
| `POST /auth/staff/login`, `POST /auth/refresh`, `POST /auth/logout` | Public; throttled where configured |
| `POST /auth/password`, `GET /auth/me` | Staff authentication; no additional permission code |
| `POST /member/auth/otp/*`, `POST /member/auth/refresh`, `POST /member/auth/logout` | Public member-auth endpoints |
| `GET /member/me`, `GET /member/me/qr`, `GET /member/me/visits` | Member audience; identity comes from the member token |
| `GET /branches` | Staff authentication; branch-filtered response |
| `POST /branches`, `PATCH /branches/:id` | `branch.manage` |
| `PUT /branches/:id/hours`, `POST /branches/:id/closures`, `DELETE /branches/:id/closures/:closureId` (F-52) | `branch.manage` + branch in scope |
| `GET /branches/:id/schedule` (F-52) | any staff with the branch in scope |
| All `/staff/*` operations | `staff.manage` |
| `GET /plans` | Staff authentication; global + visible-branch plans only; financial price fields require `invoice.read` in the selected branch |
| `POST /plans`, `PATCH /plans/:id` | `plan.manage` |
| `PUT/DELETE /plans/:id/branch-prices/:branchId` (F-53) | `plan.manage` + branch in scope |
| `POST /subscriptions` | `subscription.sell`; additionally `discount.apply` when the requested price is below the branch's list price (checked in `SubscriptionsService`) |
| `GET /subscriptions/:id` | `member.read`; price/listPrice/currency are omitted unless `invoice.read` is also held in the subscription sold-at branch |
| `POST /subscriptions/:id/freeze`, `unfreeze` | `subscription.freeze` |
| `POST /subscriptions/:id/cancel` | `subscription.cancel` |
| `GET /members`, `GET /members/:id` | `member.read`; financial fields are included only with `invoice.read` in the applicable branch scope |
| `GET /members/:id/statement` | `member.read` + `invoice.read` |
| `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer` | `member.write` |
| All `/leads/*` operations except conversion | `lead.manage` |
| `POST /leads/:id/convert` | `lead.manage` and `member.write` |
| All `/cash-sessions/*` operations | `cash.session` |
| `POST /payments`, `GET /payments`, `GET /payments/:id` | `payment.collect` |
| `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | `payment.allocate` |
| `POST /payments/:id/refund` | `payment.refund` |
| All `/invoices/*` reads | `invoice.read` |
| All `/check-ins/*` operations | `checkin.record`; balance/currency are returned only with `invoice.read` in the check-in branch (access decision still evaluates balance server-side) |
| `GET /reports/summary`, `GET /reports/trial-balance` | `report.view` + `invoice.read` in the requested branch scope |
| `GET /reports/debtors` | `report.view` + `member.read` + `invoice.read` in the requested branch scope |
| `GET /reports/expiring` | `report.view` + `member.read` in the requested branch scope |
| `GET /audit-logs` | `audit.read` |
| `POST /imports/members` | `import.run` |
| `GET /outbox/dead-letters`, `POST /outbox/dead-letters/:eventId/replay` | `branch.manage` (OWNER only); listing omits event payloads, replay requires a controlled reason code and creates an audit row |

The executable route-metadata test verifies that every registered controller handler is classified as public, member-audience, staff-auth-only (explicit allowlist), or permission-protected. A newly added handler cannot silently inherit an undocumented access policy.

`invoice.issue` and `credit_note.issue` remain registered in the role permission sets, but there are no standalone staff API routes protected by either code in this release. Subscription sales create their invoice within the `subscription.sell` workflow; subscription cancellation creates its credit note within the `subscription.cancel` workflow. Do not expose standalone invoice/credit-note issue actions or infer that those permission codes currently authorize an endpoint.

## 3. Branch-scope policy

1. A staff user with an `OWNER` assignment or a branch-null assignment has all-branch base scope. Otherwise the base scope is the union of assigned branch IDs.
2. The global guard first requires every route permission to be held in at least one assignment, then narrows the request's branch scope to the branches where **all** route permissions are held (`narrowScopeToPermissions` in `src/auth/staff-scope.ts`). If no branch qualifies, the request is refused with 403. Every existing scope helper (`assertBranch`, `branchFilter`, `canAccessBranch`, `scopedBranchIds`) then works on the narrowed scope. A permission checked inside a service for a specific branch uses `hasPermission(staff, permission, branchId)` (for example `discount.apply` for the sale branch).
3. `GET /auth/me` returns `branchPermissions` (one entry per branch, `branchId: null` for every-branch grants); the staff console shows tabs and actions for the selected branch from it.
3. Named-branch writes use `assertBranch`; branch-owned list queries use `branchFilter` or a domain-specific equivalent before count/pagination.
4. Resource reads and mutations must verify the resource's branch and all linked resources (member home branch, subscription sold-at branch, invoice/payment branch) before exposing data or writing.
5. A manager's nested staff assignments are filtered to visible branches. Unfiltered plan lists include global plans and plans for visible branches only.
6. Member statements require both `member.read` and `invoice.read`; they include only ledger rows whose journal-entry branch is within the caller's combined permission scope. OWNER retains consolidated visibility. Running balances are recomputed over visible rows and separately per currency. Member list responses omit phone; individual profiles may return phone. Member balances, subscription prices/currencies (including member-profile summaries and sale, freeze, unfreeze and cancellation responses) are omitted unless both `member.read` and `invoice.read` cover the member home branch and subscription sold-at branch; plan prices/currencies are omitted unless the relevant `invoice.read` branch scope is held. Payment collection/refund responses omit the member aggregate balance unless `invoice.read` is held in the payment branch. Financial reports require `invoice.read`; reports exposing member phone/contact data additionally require `member.read`.
7. Payment collection checks the selected collecting branch, member home branch, linked subscription branch, currency equality and optional invoice/member/subscription relationship before financial writes. No FX conversion is inferred.
8. Attendance may evaluate an out-of-home-branch member for an access decision only through the authorized check-in workflow; the response remains minimal and does not authorize general cross-branch profile access. The backend still evaluates balance to decide access, but only callers with `invoice.read` in the check-in branch receive the balance/currency in the response.
9. Member routes use the member JWT audience and derive member identity from the token. A caller-supplied member ID is not accepted as identity.
10. There is no PostgreSQL RLS in this release. Do not claim database-enforced branch isolation or add `tenant_id` to the operational core.

## 4. Verification and change control

- `test/permissions.spec.ts` locks the role matrix and ensures every registered controller route has an explicit access classification.
- `src/auth/staff-scope.spec.ts` and `test/permissions-per-branch.e2e-spec.ts` lock per-branch permission narrowing (reports, staff management, discounts, audit logs, `/auth/me`).
- `test/operations.e2e-spec.ts` and `test/auth.e2e-spec.ts` provide negative cross-branch, IDOR, role and token-audience coverage for concrete data workflows.
- Every new route must update this matrix, controller metadata tests, OpenAPI and the relevant branch-scope E2E case in the same change.
- This matrix documents current code; it does not create custom-role support or substitute for service-level branch checks.

