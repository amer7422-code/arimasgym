# P0 Authorization Negative-Test Implementation Proposal

**Document ID:** SEC-API-TEST-IMPLEMENTATION-PLAN-001  
**Status:** Proposed — documentation only; implementation not authorized  
**Baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Coverage design:** [API Negative-Test Coverage Matrix](./API-NEGATIVE-TEST-COVERAGE-MATRIX.md)  
**Runtime scope evidence:** [API Branch-Scope Reconciliation](./API-BRANCH-SCOPE-RECONCILIATION.md)

## 1. Purpose

Convert the P0 gaps identified in the 29-family / 168-operation negative-test matrix into a small, ordered, test-only implementation proposal.

The goal is to prove that authorization denials are correct at controller and service/resource boundaries and that rejected actions leave no business side effects. This proposal does not request changes to runtime authorization, business behavior, OpenAPI metadata, database schema or production configuration.

## 2. Non-negotiable boundaries

- **No application/runtime code changes** in this test wave.
- Add tests only to existing domain E2E suites where possible; do not introduce a parallel test harness.
- Do not change permission codes, role defaults, decorators, guards, service logic, DTOs, API contracts or fixtures beyond what is necessary to express the test.
- A failing test that reveals a suspected runtime defect must be reported separately. Do not “fix” the implementation in the same test-only change.
- No tests, lint, typecheck or CI are to be run until the owner separately authorizes execution. A commit/push that could trigger CI also requires the relevant explicit approval.
- No PR, merge, main update, deploy, migration or database/production setting change is included.
- Use deterministic isolated fixtures and the existing test database setup.

## 3. Ordered implementation packets

### P0-A — Role administration and organization-level permission boundaries

- **Existing suites:** `test/roles.e2e-spec.ts`; `test/permissions-per-branch.e2e-spec.ts`.
- **Existing evidence:** the roles suite checks non-OWNER denial, organization-versus-branch permission settings, protected OWNER role, custom role restrictions, role-holder deletion behavior and RBAC lock rechecks.
- **Proposed additions:**
  1. Ensure GET/POST roles, permission catalog/history, PUT role permissions, reset, clone, PATCH and DELETE each have a named negative case or a documented shared guard test.
  2. Explicitly prove a branch-only `role.manage` grant cannot read or mutate organization-level role administration.
  3. Prove branch-scoped role permission settings cannot escalate access in another branch.
  4. Assert denied mutations leave role assignments and permission history unchanged (apart from the intended security audit record).
- **Acceptance:** OWNER success control; non-OWNER denial; branch-versus-organization mismatch denial; protected OWNER role; no partial permission write.

### P0-B — Payroll period, approval and disbursement boundaries

- **Existing suite:** `test/staff-payroll.e2e-spec.ts`.
- **Existing evidence:** denial assertions exist for payroll period read, payroll settings update, review, approve and payslip pay; the suite also verifies review/approval separation and ledger postings.
- **Proposed additions:**
  1. Direct period ID from another branch is denied on GET, line add/remove, review, return, approve, pay-all and payslip pay.
  2. Verify distinct permission bundles for calculate, review, approve and disburse; do not infer one permission from another.
  3. Verify organization-level settings/approval cannot be satisfied by a branch-only permission.
  4. After each denied write, assert payroll period state and ledger/cash-drawer balances are unchanged.
  5. Verify repeated or out-of-order pay requests cannot pay a slip twice.
- **Acceptance:** correct role/branch succeeds; wrong role and wrong branch fail; no duplicate payment or ledger entry.

### P0-C — Expense lifecycle, organization settings and separation of duties

- **Existing suite:** `test/expenses.e2e-spec.ts`.
- **Existing evidence:** wrong-role and wrong-branch list/create denials; organization settings/category denial; role denial for approve/withdraw; approval/rejection/withdrawal/reversal state transitions.
- **Proposed additions:**
  1. Cover GET options/settings/categories/accounts and PUT settings with intended organization-versus-branch scope.
  2. Cover direct expense ID from another branch for GET/approve/reject/withdraw/reverse.
  3. Prove only the requester may withdraw a pending expense and requester cannot approve/reject it.
  4. Prove reverse requires the correct permission and approved state, and duplicate reverse is denied.
  5. Assert denied actions do not change expense state, journal/ledger balances, cash drawer or approval history.
- **Acceptance:** explicit role, branch, requester and approver fixtures; exact 403/404 semantics; unchanged financial state after denial.

### P0-D — Purchase permission bundles and payment/cancellation

- **Existing suite:** `test/purchasing.e2e-spec.ts`.
- **Existing evidence:** supplier permission denial; wrong-branch purchase creation/read; purchase cancellation denial; payment workflow and stock/cost effects.
- **Proposed additions:**
  1. Verify purchase create requires both `purchase.read` and `purchase.record`.
  2. Verify payment requires the complete `purchase.read` + `expense.read` + `expense.record` bundle; removing any one permission denies the action.
  3. Verify cancellation requires `purchase.cancel` and a valid purchase state.
  4. Verify a direct purchase ID from another branch is hidden/denied on detail, payment and cancellation.
  5. Assert denied payment/cancel leaves supplier payable, purchase status, stock quantities, cost layers and cash/ledger entries unchanged.
- **Acceptance:** one allowed control per permission bundle; one denial per missing permission; no partial financial or inventory effect.

### P0-E — Inventory cost confidentiality and direct product scope

- **Existing suites:** `test/inventory.e2e-spec.ts`, `test/catalog.e2e-spec.ts`, `test/purchasing.e2e-spec.ts`.
- **Existing evidence:** stock adjustment/read permission denials, branch mismatch for product stock, cost visibility denial and product branch-integrity cases.
- **Proposed additions:**
  1. Prove `stock.read` does not imply `stock.cost.read`.
  2. Prove `stock.cost.read` does not imply `stock.adjust`.
  3. Deny cost GET/PUT using a product ID persisted in another branch, even if caller supplies an in-scope branch ID.
  4. Verify stock count and cost changes cannot mutate archived or cross-branch products.
  5. Assert denied actions leave cost snapshots, stock rows, movements and valuation unchanged.
- **Acceptance:** separate permission tests, persisted-branch fixture, no unauthorized cost disclosure or stock mutation.

### P0-F — Stock-transfer source/destination authorization

- **Existing suite:** `test/purchasing.e2e-spec.ts`.
- **Existing evidence:** cross-branch create denial, unrelated-branch transfer detail denial and destination receive workflow.
- **Proposed additions:**
  1. Prove source-branch authorization is required to create and cancel.
  2. Prove destination-branch authorization is required to receive.
  3. Prove access to source does not imply access to destination, and vice versa.
  4. Deny unrelated branch on list/detail/receive/cancel.
  5. Reject duplicate receive/cancel and wrong transfer-state transitions.
  6. Assert rejected operations do not change source stock, destination stock, transfer status or movement history.
- **Acceptance:** source-only, destination-only and unrelated-branch actors are separate fixtures; both valid source/destination control flows remain successful.

### P0-G — Service-use and trainer-session reversal

- **Existing suites:** `test/services.e2e-spec.ts`, `test/trainer-sessions.e2e-spec.ts`.
- **Existing evidence:** service-use reversal has a permission denial and successful manager reversal; trainer-session suite contains wrong-session and unauthorized reversal cases.
- **Proposed additions:**
  1. Wrong-branch direct service-use and trainer-session IDs are denied.
  2. A reversal cannot be repeated or performed after a conflicting state transition.
  3. A reversal affects only the linked subscription/member balance and never restores another package/session.
  4. Missing `service.reverse` is denied independently of general service management.
  5. Assert ledger/service balance/session state and audit history are consistent after denied and allowed actions.
- **Acceptance:** one valid reversal, one wrong-branch denial, one missing-permission denial and one duplicate/state denial for each reversal resource.

### P0-H — Subscription entitlement and service booking payment/refund boundaries

- **Existing suites:** `test/subscription-actions.e2e-spec.ts`, `test/service-links.e2e-spec.ts`, `test/service-bookings.e2e-spec.ts`.
- **Existing evidence:** freeze/transfer/change rules and permissions, service booking availability/create/cancel/payment, member/branch visibility and service-use flows are partially covered.
- **Proposed additions:**
  1. Deny subscription service-use/freeze-day actions against wrong-branch or unrelated member subscriptions.
  2. Verify service-use replay/idempotency cannot consume package balance twice.
  3. Deny booking report, availability, confirm and payment for roles missing their distinct permissions.
  4. Deny another branch's booking direct ID and another specialist's booking access.
  5. Verify paid cancellation/refund requires the appropriate manager permission and does not refund twice.
  6. Assert denied booking/entitlement actions leave invoice, payment, service balance and booking state unchanged.
- **Acceptance:** wrong role, wrong branch, wrong member/specialist, duplicate request and invalid-state cases are represented; valid control flow remains intact.

## 4. Suggested delivery order

| Packet | Domain | Existing test targets | Risk protected |
|---|---|---|---|
| A | Roles / RBAC | `roles.e2e-spec.ts`, `permissions-per-branch.e2e-spec.ts` | Organization privilege escalation |
| B | Payroll | `staff-payroll.e2e-spec.ts` | Unauthorized approval/disbursement |
| C | Expenses | `expenses.e2e-spec.ts` | Financial separation of duties and ledger integrity |
| D | Purchasing | `purchasing.e2e-spec.ts` | Purchase/payment permission bundle |
| E | Inventory | `inventory.e2e-spec.ts`, `catalog.e2e-spec.ts` | Cost confidentiality and stock integrity |
| F | Stock transfers | `purchasing.e2e-spec.ts` | Source/destination branch isolation |
| G | Service reversals | `services.e2e-spec.ts`, `trainer-sessions.e2e-spec.ts` | Entitlement/session integrity |
| H | Subscription/bookings | `subscription-actions.e2e-spec.ts`, `service-links.e2e-spec.ts`, `service-bookings.e2e-spec.ts` | Package balances, payment/refund integrity |

Keep each packet small and independently reviewable. Do not stack more than two test-only PRs at once if/when the owner later authorizes PR creation. Each packet must include its own test evidence and handoff entry.

## 5. Required evidence on completion

For every implemented test:
- Exact method/path or service operation under test.
- Named `describe/it` block.
- Actor role/custom role and effective branch assignment.
- Target resource persisted branch/owner and caller-supplied branch (if any).
- Expected status and reason (403 versus intentional 404).
- Before/after assertion for business state and relevant financial/stock side effects.
- Allowed control case.
- Test command, environment, resulting commit SHA and CI run ID — only after execution is authorized.

## 6. Decision and approval required

This document is a proposal only. It does **not** authorize:
- editing test files;
- running tests, lint, typecheck or CI;
- changing application authorization or business logic;
- creating a branch or PR;
- merging, deploying, migrating or changing production settings.

The next owner decision is whether to authorize **P0-A through P0-H as test-only implementation**, and separately whether to authorize test execution/CI. If a test exposes a runtime defect, stop at the failing evidence and request a separate implementation decision.
