# P0 Negative-Test Implementation Proposal — Authorization and Resource Isolation

**Document ID:** SEC-API-TEST-P0-004  
**Status:** Proposed test-only work; awaiting separate owner authorization  
**Baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Design source:** [API-NEGATIVE-TEST-COVERAGE-MATRIX.md](./API-NEGATIVE-TEST-COVERAGE-MATRIX.md)  
**Scope source:** [API-BRANCH-SCOPE-RECONCILIATION.md](./API-BRANCH-SCOPE-RECONCILIATION.md)

## 1. Purpose and authorization boundary

Convert the highest-risk P0 gaps from the 168-operation negative-test matrix into a small, reviewable test-only implementation plan.

This document is **not authorization to change test code or application code**. No tests, lint, typecheck, OpenAPI generation or CI workflow were run while preparing it. Implementation, test execution, PR creation and CI execution require separate explicit owner approval.

**Permitted proposal scope:** additions to existing E2E test files, or one narrowly justified domain E2E file if no suitable suite exists. No controller, guard, service, DTO, permission, frontend, schema, migration or OpenAPI generator changes are proposed in this work.

## 2. Source-level protections already observed

The current implementation contains meaningful checks; the proposed tests are intended to prove those checks at runtime, not to imply that they are missing:

- **Roles:** `RolesController` has class-level `role.manage` with organization scope. `test/roles.e2e-spec.ts` already covers OWNER-only access, protected OWNER/KIOSK roles, permission-level rules and custom-role lifecycle.
- **Payroll:** `PayrollService` checks branch scope for period list/get/calculate and disbursement; it prevents self-payment and self-review/approval. `test/staff-payroll.e2e-spec.ts` covers role denial, org-level settings, workflow separation and invalid states.
- **Expenses:** `ExpensesService` checks branch and permission on resource IDs, prevents a requester deciding their own expense, and restricts withdrawal to the requester. `test/expenses.e2e-spec.ts` covers wrong-role and wrong-branch list/create denials and lifecycle behavior.
- **Purchases:** the controller requires `purchase.read` + `expense.read` + `expense.record` for payment; the service checks the persisted purchase branch. Existing E2E proves cross-branch list/detail denial and successful payment, but not the full denied payment bundle.
- **Inventory:** `InventoryService` asserts access to the branch of the query or persisted product ID. Existing tests cover stock branch isolation and hide cost from a receptionist, but direct product-cost endpoints need explicit negative proof.
- **Stock transfers:** the service validates source and destination branches independently. Existing `test/purchasing.e2e-spec.ts` already covers source-side creation, destination receipt, unrelated-third-branch hiding/denial and state transitions; avoid duplicating those assertions without identifying a missing route.
- **Service-use reversal:** the service checks the persisted branch and rejects a second reversal. Existing `test/services.e2e-spec.ts` covers missing permission, successful manager reversal, reason validation and duplicate reversal; wrong-branch direct-ID denial was not located.
- **Trainer-session reversal:** the service checks the persisted branch and uses a unique reversal key. Existing `test/trainer-sessions.e2e-spec.ts` covers unauthorized roles, valid manager reversal, reason validation and duplicate reversal; wrong-branch direct-ID reversal was not located.
- **POS manager recovery:** the manager route is `POST /pos/sales/attempts/resolve`, requires `pos.cancel` at branch scope, and the service checks the supplied branch against the persisted attempt. The dedicated `test/pos-sale-attempts.e2e-spec.ts` already proves denial without `pos.cancel`, denial to a manager from another branch, `422` for a supplied-branch/attempt mismatch, and successful same-branch manager recovery of another cashier's attempt, including sold/unsold idempotency invariants. This route is therefore excluded from new P0 test work; retain the existing suite as regression coverage.

## 3. Ordered implementation proposals

### Proposal A — Role, payroll, expense and purchase-payment authorization

Candidate existing files:
- `test/roles.e2e-spec.ts`
- `test/staff-payroll.e2e-spec.ts`
- `test/expenses.e2e-spec.ts`
- `test/purchasing.e2e-spec.ts`

| ID | Domain / route | Missing negative assertion to add or explicitly verify | Expected denial / invariant |
|---|---|---|---|
| P0-A01 | Roles — `/roles/**` | Create a branch manager with `role.manage` granted only at branch level; assert organization-scoped role reads and mutations remain denied, including `GET /roles`, `GET /roles/permissions`, `GET /roles/permissions/history`, `PUT /roles/:role/permissions`, `POST /roles/:role/permissions/reset`, `POST /roles`, `POST /roles/:id/clone`, `PATCH /roles/:id` and `DELETE /roles/:id`. Retain OWNER and allowed control cases. | 403 for branch-only grant; protected OWNER/KIOSK invariants unchanged. |
| P0-A02 | Payroll — `GET /hr/payroll/periods` | Branch-A payroll reader requests branch B. | 403; no period data returned. |
| P0-A03 | Payroll — `GET /hr/payroll/periods/{id}` | Branch-A reader requests a period ID persisted in branch B. | 404 (resource hiding); no cross-branch period/slip data. |
| P0-A04 | Payroll — `POST /hr/payroll/periods/{id}/slips/{slipId}/pay` | Branch-A disburser attempts to pay a slip in branch B; also attempt a slip ID belonging to a different period. | 404; no cash movement, payment, journal entry or status change. |
| P0-A05 | Payroll — same pay route | A staff member who is the employee on the payslip has disbursement permission but attempts to pay their own slip. | 403; no payment or journal side effect. |
| P0-A06 | Payroll — `POST /hr/payroll/periods/{id}/approve` | Grant `hr.payroll.approve` at branch level only and verify it cannot satisfy the organization-level approval requirement. | 403; period remains in its prior state and no accrual journal is posted. |
| P0-A07 | Expenses — `POST /expenses/{id}/approve` and `/reject` | The requester, despite holding the relevant decision permission, attempts to approve or reject their own pending expense. | 403; expense remains pending; no journal entry or notification side effect. |
| P0-A08 | Expenses — `POST /expenses/{id}/withdraw` | A different same-branch user with broad expense visibility attempts to withdraw a pending expense they did not record. | 403; original requester and pending state remain unchanged. |
| P0-A09 | Expenses — approve/reject/withdraw/reverse by direct ID | A user scoped to branch B attempts an action against an expense persisted in branch A. Include reverse specifically. | 404 or the established denial status; no journal, cash-session, expense-state or audit mutation. |
| P0-A10 | Purchases — `POST /purchases/{id}/payments` | A branch-B manager attempts to pay a branch-A purchase by direct ID. | 404; no purchase payment or linked expense. |
| P0-A11 | Purchases — payment permission bundle | A branch-A user has `purchase.read` but lacks `expense.read` or `expense.record`; attempt payment with each missing permission separately. | 403; no expense, journal, cash or purchase-balance side effect. |

**Notes:**
- The current expense reversal test's text `reason: 'wrong branch'` is a reason string, not a branch-scope test. It must not be counted as P0-A09 evidence.
- The current payroll E2E suite does not contain a dedicated cross-branch period/payment denial. Service-level checks are present, but runtime proof is still required.
- Purchase payment currently has a positive workflow and amount/state tests; a negative permission-bundle test is still needed.

### Proposal B — Inventory, stock transfers, service reversal and POS recovery

Candidate existing files:
- `test/purchasing.e2e-spec.ts`
- `test/catalog.e2e-spec.ts`
- `test/inventory.e2e-spec.ts`
- `test/services.e2e-spec.ts`
- `test/pos-sale-attempts.e2e-spec.ts` (evidence-only; no additional test proposed)
- `test/service-links.e2e-spec.ts`, `test/trainer-sessions.e2e-spec.ts`

| ID | Domain / route | Missing negative assertion to add or explicitly verify | Expected denial / invariant |
|---|---|---|---|
| P0-B01 | Inventory — `GET /inventory/products/{id}/cost` | Branch-B manager with cost-read permission requests a product ID persisted in branch A. | 403 or established hidden-resource response; no cost value disclosed. |
| P0-B02 | Inventory — `PUT /inventory/products/{id}/cost` | Branch-B actor attempts to change branch-A product cost; test separately a caller missing `stock.cost.read` and a caller missing `stock.adjust`. | Denied; cost, stock movements, audit and valuation remain unchanged. |
| P0-B03 | Inventory — `POST /inventory/counts` | Count payload names a product from another branch while the count branch is accessible. | Reject the foreign product; no movement or stock mutation for any line. Assert the current API's exact validation status. |
| P0-B04 | Stock transfers — list/receive/cancel | Review existing assertions before adding anything. Add only any uncovered source-branch vs destination-branch list/detail/receive/cancel boundary; retain the existing third-branch denial and allowed destination receive. | Source/destination authorization remains independent; unrelated third branch cannot read or mutate. |
| P0-B05 | Service-use reversal — `POST /service-uses/{id}/reverse` | Branch-B manager with `service.reverse` attempts a branch-A use ID. Retain the existing duplicate-reversal assertion. | Wrong branch hidden/denied; duplicate reversal returns conflict; service balance changes once only. |
| P0-B06 | Trainer-session reversal — `POST /trainer-sessions/{id}/reverse` | Extend `test/trainer-sessions.e2e-spec.ts` with wrong-branch direct-ID reversal and a session whose linked member/subscription does not match the requested branch; existing cases already cover missing permission, valid reversal and duplicate reversal. | 403/404/409 according to case; entitlement/session consumption restored at most once. |

**Existing coverage to preserve:** stock-transfer E2E already includes a source manager creating a transfer, a destination manager receiving it, a source manager being denied receipt, and an unrelated third branch being denied read/cancel. The dedicated POS manager-recovery suite already covers permission denial, branch denial, attempt/branch mismatch, cross-cashier resolution and sold/unsold replay. Do not add redundant tests for these exact cases unless the route-to-case review reveals a missing operation or fixture weakness.

## 4. Proposed delivery order and review gates

The two proposals are **independent, test-only changes**, not stacked implementation instructions:

1. **Proposal A first:** role administration, payroll branch/resource isolation, expense separation of duties and purchase-payment permission bundle.
2. **Proposal B second:** inventory direct-ID/cost boundaries, any genuinely missing transfer case and service reversals. POS manager recovery is already covered and is excluded from new test scope.

For each proposal:
- One executor may add the tests and perform the authorized self-review; request a second reviewer for financial/stock changes because they are high risk.
- Keep changes limited to existing E2E suites unless a new suite is justified by the current harness.
- Add one allowed control case beside each denial.
- Verify denied requests leave relevant database and financial/stock side effects unchanged.
- Run only the explicitly approved targeted test commands and CI workflows; report exact commit SHA, command, environment and result.
- No application authorization code change is bundled with these test-only proposals. If a test reveals a genuine runtime defect, stop and submit a separate implementation decision.

## 5. Acceptance criteria

A proposal is ready for implementation approval only when:
- Every test has an exact route, actor role/custom role, branch assignment and persisted resource branch/owner.
- The assertion distinguishes missing permission from wrong scope and direct-resource isolation.
- The expected HTTP status matches the existing route contract (403, 404, 409, 422 or validation status as appropriate).
- The denied action is followed by assertions proving no unintended mutation, ledger, cash, stock, audit or notification effect.
- An allowed control case proves the fixture is not simply blocking all access.
- The test file and exact scenario are linked back to the 29-family matrix.

## 6. Explicitly not authorized

This proposal does not authorize:
- editing or executing tests;
- editing application code, decorators, guards, services or permission definitions;
- changing OpenAPI generation or adding `x-branch-scope` metadata;
- creating branches or PRs;
- merging, deploying, migrating or changing production/database settings.

**Next owner decision:** approve Proposal A or Proposal B for test-only implementation, or request revisions. Until then, both remain design artifacts.
