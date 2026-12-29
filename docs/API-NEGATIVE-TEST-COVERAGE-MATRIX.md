# API Negative-Test Coverage Matrix — 168 Staff Operations

**Document ID:** SEC-API-TEST-MATRIX-003  
**Status:** Test design proposal; not executed  
**Baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Scope source:** `docs/API-BRANCH-SCOPE-RECONCILIATION.md`  
**Route inventory:** `docs/API-CONTRACT-CATALOG.md`

## 1. Purpose and boundary

This matrix converts the source-level scope classification of the remaining 168 staff operations into a minimum negative-test plan. It is a design artifact only: no test code was changed and no tests were run.

The 168 operations are grouped into 29 controller/behavior families. Each family lists the minimum denial and isolation assertions that should exist. This is intentionally not a Cartesian product of every role × every branch × every resource; tests should target distinct authorization boundaries and use representative fixtures that prove the guard and service checks independently.

The full method/path inventory remains in the API Contract Catalog and the 168-operation scope grouping remains in API Branch-Scope Reconciliation. This matrix owns negative-test scenarios, evidence status and priority.

## 2. Required test dimensions

| Dimension | Minimum negative assertion |
|---|---|
| Role / permission | A role without the required permission receives 403; a permission at the wrong level (branch vs organization) does not satisfy the required level. |
| Branch scope | A staff member cannot query or mutate a branch outside their effective assignment scope. |
| Resource ownership | A direct resource ID from another branch or another employee/member is hidden or denied; caller-supplied branch IDs cannot override the resource's persisted branch. |
| Self vs other user | Self-service routes remain limited to the authenticated user; managing another user requires the specific permission. |
| Workflow state | A valid permission does not bypass an invalid state transition, duplicate decision, closed period, reversed item or already-consumed resource. |
| Separation of duties | Requesters cannot approve/reject their own requests; two-step approvals use distinct approvers where the domain requires it. |
| Organization vs mixed scope | Branch-only permission does not authorize organization-wide settings; OWNER-only global resources remain OWNER-only even when a generic permission is present. |
| Source/destination branch | Cross-branch transfers separately validate the sending and receiving side; a branch's access to one side does not imply access to the other. |
| Idempotency / replay | Repeated requests do not create duplicate financial, stock, attendance or approval effects; idempotency keys remain bound to the correct actor/resource/branch. |

## 3. Family-level negative-test matrix

Priority:
- **P0:** financial, stock, payroll, role-administration or cross-branch integrity boundary.
- **P1:** core operational authorization, resource ownership or HR/member workflows.
- **P2:** configuration/read-only boundaries with lower direct transaction impact.

| # | Family / operations | Count | Minimum negative cases to add or verify | Existing evidence located | Priority / gap |
|---:|---|---:|---|---|---|
| 1 | Dashboard customization settings | 3 | Non-OWNER with branch `staff.manage` is still denied by the OWNER service gate; caller cannot alter another role/user outside the intended setting scope; verify OWNER succeeds. | Controller/service source inspected; no dedicated E2E located. | P1 — add focused E2E for stricter service gate. |
| 2 | POS manager recovery | 1 | Preserve the manager/cashier boundary, supplied-branch validation, cross-cashier resolution and replay safety. | `test/pos-sale-attempts.e2e-spec.ts` explicitly covers missing `pos.cancel`, manager from another branch, mismatched attempt/branch (`422`), authorized manager resolving another cashier's attempt, and sold/unsold replay invariants. | P0 — existing dedicated E2E coverage located; no new test proposed unless the route contract changes. |
| 3 | Plans archive/unarchive and plan-service inclusion | 3 | Non-OWNER cannot archive/unarchive; branch manager cannot edit a plan in another branch; non-OWNER cannot manage organization-wide plan inclusions; a plan cannot include a service from another branch or a branch service in a global plan. | `test/services.e2e-spec.ts`, `test/plan-branch-prices.e2e-spec.ts`. | P1 — add explicit archive/unarchive OWNER denial if absent. |
| 4 | Plan types | 3 | User without `plan.manage` cannot list; user with permission but not OWNER cannot create/update; OWNER can perform writes; inactive/unknown type cannot be used where prohibited. | Service source inspected; no dedicated plan-type E2E located. | P2 — create dedicated tests. |
| 5 | Roles and permission administration | 9 | Branch-only `role.manage` does not satisfy organization-level access; non-OWNER denied; OWNER role cannot be altered; prevent deletion while holders remain; preserve history/audit on reset/clone/update. | `test/roles.e2e-spec.ts` covers non-OWNER denial, branch/organization settings and protected OWNER role. | P0 — verify every mutation route has a negative assertion. |
| 6 | HR contracts | 9 | Branch-only contract permission denied; missing contract permission denied; requester cannot approve own submitted version; compensation fields hidden without `hr.compensation.read`; compensation mutation denied without `hr.compensation.manage`; invalid version state rejected. | `test/employee-contracts.e2e-spec.ts` covers branch-only denial, insufficient create permission, compensation redaction, self-approval denial and contract lifecycle/state rules. | P1 — map every contract version/history/terminate route to an explicit negative case; suite exists, so do not create a duplicate harness. |
| 7 | HR employees, employment periods, placements and teams | 14 | Direct employee/placement/team ID from another branch denied; closing a period denied if caller lacks access to any placement in it; cross-branch team membership denied; cannot silently change another branch's primary placement. | `test/hr-employees.e2e-spec.ts` covers outside-branch employee hiding, create/placement branch denial and cross-branch period close; `test/employment-history.e2e-spec.ts` covers placement history invariants; `test/staff-wizard-teams.e2e-spec.ts` covers cross-branch team denial; `test/staff-screens.e2e-spec.ts` covers file/transfer boundaries. | P0 — exact mutation-route coverage and team-member direct-ID denial still need route-to-case mapping. |
| 8 | HR shift templates and shift plans | 10 | Wrong-branch template read/update/delete denied; assignment/rotation/clear/settings cannot target an inaccessible branch; staff without `hr.shifts.manage` cannot mutate. | `test/staff-shifts-attendance.e2e-spec.ts`. | P1 — verify each write route family, not just template creation. |
| 9 | HR attendance management | 6 | Scan/event write to another branch denied; wrong permission denied; correction for another employee requires the appropriate permission; requester cannot approve own correction; correction ID from another branch denied. | `test/staff-shifts-attendance.e2e-spec.ts`. | P1 — verify direct-ID approve/reject branch cases. |
| 10 | HR leave administration | 7 | Branch-only `hr.leaves.manage` cannot mutate organization leave types/allowances; branch request list/decision cannot cross branches; employee cannot approve own request; requester may withdraw only their own pending request; approved leave cannot be self-cancelled. | `test/staff-leaves.e2e-spec.ts`. | P1 — verify allowance and leave-type organization-level denials. |
| 11 | HR payroll | 11 | Branch-only `hr.payroll.approve` cannot approve organization-level payroll; wrong-branch period/slip denied; calculate/review/disburse require their distinct permission bundles; cannot pay/review/approve invalid period states; another employee's payslip is not returned by self route. | `test/staff-payroll.e2e-spec.ts` covers role denial, organization-level settings, calculator/reviewer separation, approval/disbursement permissions, invalid states and own-payslip behavior. The inspected suite does **not** contain a dedicated cross-branch negative assertion for period reads or payments; service-level branch checks exist in `payroll.service.ts`. | P0 — add wrong-branch period and direct slip-ID denial cases; preserve approval vs disbursement level split. |
| 12 | HR screens, employee file and reports | 6 | Branch-level role cannot mutate organization screen settings; employee file and report IDs/branch parameters outside scope denied; disabled report/workspace setting blocks the corresponding data; payroll-cost report needs both report and payroll read. | `test/staff-screens.e2e-spec.ts`. | P1 — ensure each report family has a denial assertion. |
| 13 | Member photos, service balances, trainer sessions, service bookings and points | 9 | Member home branch outside scope denied even with a caller-supplied branch; photo read/write/remove require distinct permissions; points redeem/adjust require their own permission; trainer/session and booking data cannot leak across member branch or assigned specialist. | Service-booking/service-link E2E plus `src/members/points.spec.ts` source/unit evidence; photo/points negative E2E not confirmed. | P1 — add member-photo and points E2E boundaries. |
| 14 | Leads and invite override requests | 10 | Wrong-branch board/calendar/funnel/source and direct lead ID denied; invite allowance needs both `lead.manage` and `member.read`; override decision needs `lead.invite.override`; requester cannot approve/reject own override; withdraw restricted to requester. | `test/lead-views.e2e-spec.ts`. | P1 — add explicit self-decision and invite-card cross-branch cases if absent. |
| 15 | Notification settings | 2 | Branch-only `role.manage` cannot read/update organization settings; missing permission denied; invalid limits/switch combinations rejected. | `test/notification-settings.e2e-spec.ts` explicitly denies branch-manager GET and PUT of `/notifications/settings`; `test/notifications.e2e-spec.ts` separately covers inbox filtering/reader isolation. | P2 — verify validation/invalid-combination coverage for every setting; the org-scope denial suite already exists. |
| 16 | Staff role preview and photos | 5 | Role preview for inaccessible branch denied; own-photo route cannot target another user; other-user photo read/write/delete requires the correct permission and target branch scope. | `test/staff-wizard-teams.e2e-spec.ts` includes role preview and photo scenarios. | P1 — ensure own-photo cross-user tampering is explicitly asserted. |
| 17 | Service settings update | 1 | Branch-only `service.settings.manage` cannot update organization settings; missing permission denied; read-only settings route behavior remains distinct. | `test/services.e2e-spec.ts` includes denial to a branch manager. | P2 — verify invalid/disabled setting combinations separately. |
| 18 | Service categories | 3 | Branch `service.manage` alone cannot create/update organization-wide categories; read requires `service.read` in an accessible branch; inactive/unknown category handling is consistent. | `test/services.e2e-spec.ts`. | P1 — assert the org-level write gate explicitly. |
| 19 | Services and specialists | 10 | Branch-owned service from another branch hidden/denied; non-OWNER cannot manage global service or branch prices; specialist candidates and assignments cannot cross branch; wrong permission denied for read vs write. | `test/services.e2e-spec.ts`, `test/service-bookings.e2e-spec.ts`. | P1 — add direct specialist-ID cross-branch assertion if absent. |
| 20 | Subscription rules, service sale and service use | 5 | Subscription's member/home branch outside scope denied; missing `service.sell`/`service.redeem` denied; frozen/expired subscription or service unavailable at that branch cannot be used; repeated use cannot decrement twice. | `test/service-links.e2e-spec.ts`, `test/subscription-actions.e2e-spec.ts`. | P0 — protect entitlement and idempotency boundaries. |
| 21 | Service-use reversal | 1 | Missing `service.reverse`; wrong branch direct ID; already reversed use cannot reverse twice; reason and audit state are preserved. | `test/services.e2e-spec.ts` covers permission denial, a successful manager reversal, reason validation and duplicate reversal (`409`). A wrong-branch direct-ID reversal assertion was not located. | P0 — add wrong-branch direct-ID denial and verify balance/audit state is unchanged; duplicate coverage already exists. |
| 22 | Trainer-session reversal | 1 | Missing `service.reverse`; wrong branch/session/member ID denied; a session cannot be reversed twice; reverse cannot restore an unrelated package/session balance. | `test/trainer-sessions.e2e-spec.ts` covers unauthorized receptionist/trainer reversal, reason validation, valid manager reversal and duplicate reversal (`409`). A wrong-branch direct-ID reversal assertion was not located. | P0 — extend the existing E2E with wrong-branch direct-ID denial and unchanged entitlement/session state; do not create a duplicate suite. |
| 23 | Service bookings | 5 | Missing booking/report permission; booking from another branch denied; specialist own-booking access cannot expose another specialist's booking; invalid state transitions denied; paid cancellation requires refund permission. | `test/service-bookings.e2e-spec.ts`. | P0 — verify report, availability and payment routes individually. |
| 24 | Entry settings | 2 | Missing `membership.policy.manage`; branch permission at the wrong branch denied; direct branch ID cannot bypass `assertBranch`. | `test/entry-settings.e2e-spec.ts` explicitly covers missing permission and out-of-scope branch. | P1 — existing evidence is strong; preserve both read/write cases. |
| 25 | Expenses | 13 | Wrong-branch list/read/write/decision and direct expense-ID access denied; requester cannot approve/reject own expense; only requester withdraws pending expense; reverse requires `expense.reverse` and approved state; organization settings/category/account routes reject branch-only grants. | `test/expenses.e2e-spec.ts` proves wrong-role and wrong-branch list/create denials, org-level settings/category denials, role denial for approve/withdraw, and valid approval/rejection/withdrawal/reversal state transitions. It does **not** prove requester self-approval denial, non-requester withdrawal denial, or a wrong-branch direct-ID reversal. The manager's `reason: 'wrong branch'` string in the reversal test is not a branch fixture; that 403 is not counted as cross-branch evidence. | P0 — add self-approve/reject, non-requester withdraw, and other-branch direct-ID read/decision/reverse cases; assert ledger/cash/audit state unchanged. |
| 26 | Inventory | 5 | Product ID from another branch denied; stock read does not imply cost read; cost read does not imply stock adjustment; adjustment/count cannot create negative stock or mutate another branch. | `test/inventory.e2e-spec.ts` covers wrong-branch product IDs for opening/adjustment and branch-scoped low-stock access; `test/purchasing.e2e-spec.ts` proves branch stock read denial and hides cost from a receptionist; `test/catalog.e2e-spec.ts` proves catalog product/category branch isolation. Dedicated negative assertions for direct `/inventory/products/{id}/cost` GET/PUT and cross-branch count product IDs were not confirmed. | P0 — add direct product-cost ID isolation and separate stock.cost.read vs stock.adjust cases; assert no stock movement/audit mutation after denial. |
| 27 | Suppliers | 3 | Missing `purchase.read`/`supplier.manage`; supplier record from another branch cannot be edited; supplier list remains branch-scoped. | `test/purchasing.e2e-spec.ts`. | P1 — retain direct-ID update denial. |
| 28 | Purchases | 5 | Wrong-branch purchase ID denied; create requires purchase.read + purchase.record; payment requires purchase.read + expense.read + expense.record; cancellation requires purchase.cancel; invalid purchase state cannot be paid/cancelled. | `test/purchasing.e2e-spec.ts` proves wrong-branch list/direct purchase read denial, create role/branch denial, cancellation role denial, successful payment and amount/state constraints. A denied payment attempt for missing one of the permission-bundle codes or from another branch was not located. | P0 — add purchase-payment wrong-role/wrong-branch and permission-bundle tests; verify no expense, payable, ledger or purchase balance side effects. |
| 29 | Stock transfers | 6 | Source branch permission required to create; destination branch permission required to receive; unrelated branch cannot read/receive/cancel; caller's access to one side does not imply access to the other; duplicate receive/cancel is rejected. | `test/purchasing.e2e-spec.ts`. | P0 — source/destination authorization and inventory integrity. |

**Count check:** the 29 families above cover 168 operations. A family may need more than one test case; the operation count is not the number of test cases.

## 4. Execution order and acceptance rules

### P0 — protect money, stock and high-impact authorization first
1. Roles and organization-level permission administration.
2. HR payroll approval/disbursement and direct payslip/period IDs.
3. Expenses approval, withdrawal and reversal.
4. Purchase payment and cancellation permission bundles.
5. Inventory cost confidentiality and direct product-ID branch isolation.
6. Stock-transfer source/destination authorization.
7. Service-use/trainer-session reversal and booking payment/refund state.
8. Subscription entitlement use and idempotency.

### P1 — core branch and resource isolation
1. HR employees, placements, teams, shifts, attendance and leaves.
2. Member photos, points, service balances and trainer/session records.
3. Leads and invite override workflows.
4. Staff role preview and photo management.
5. Services, categories, specialists, plans and booking workflows.

### P2 — organization configuration and lower-risk read/configuration boundaries
1. Plan types.
2. Notification settings.
3. Service settings.
4. Dashboard customization settings (despite the lower transaction impact, preserve its OWNER-only service gate).

Acceptance criteria for a test case:
- It identifies the actor's role/custom role and branch assignment explicitly.
- It identifies the resource's persisted branch/owner independently of caller-supplied IDs.
- It asserts the exact denial status (normally 403; 404 where the service intentionally hides inaccessible resources).
- It verifies no mutation, ledger, stock, approval, audit or notification side effect occurred after denial.
- It includes an allowed control case proving that the test is checking the intended boundary rather than blocking the whole feature.
- It uses an isolated fixture and cleans up deterministically; financial and inventory tests verify transaction rollback/atomicity where applicable.

## 5. Existing evidence interpretation

The “existing evidence located” column means the named test file and relevant assertions were inspected. It does **not** mean every route in that family has an exact negative assertion, and no test was executed during this documentation pass.

The first implementation wave should add only the missing assertions in existing domain E2E suites where practical. Do not create parallel test harnesses or duplicate fixtures without a clear reason. Any implementation of tests or authorization changes requires separate owner approval.

## 6. Completion boundary

- **Completed:** 29-family negative-test design covering all 168 operations; priority order; minimum role/branch/resource/state/separation-of-duties/idempotency dimensions; existing test evidence and gaps recorded.
- **Still open:** exact mapping of each operation to a named test case/describe block; implementation of missing tests; execution and CI evidence; 43-route negative-test gap completion; OpenAPI `x-branch-scope` metadata generation/annotation.
- **Next safe action:** review [API-NEGATIVE-TEST-P0-IMPLEMENTATION-PROPOSAL.md](./API-NEGATIVE-TEST-P0-IMPLEMENTATION-PROPOSAL.md) and decide whether to authorize Proposal A or Proposal B in SEC-API-TEST-P0-004 as test-only implementation. No test code, authorization behavior, PR or merge is authorized by this design document.

