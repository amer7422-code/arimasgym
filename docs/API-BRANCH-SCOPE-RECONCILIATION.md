# API Branch-Scope Reconciliation — Remaining 168 Staff Operations

**Document ID:** SEC-API-SCOPE-002  
**Status:** Source-reviewed classification; negative-test coverage remains partial  
**Review baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Branch handoff:** `docs/harness-engineering-governance`  
**Canonical route inventory:** `docs/API-CONTRACT-CATALOG.md`  
**Related 43-route crosswalk:** `docs/API-UI-AUTHORIZATION-TRACEABILITY.md`

## 1. Purpose and scope

This document reconciles the staff-authenticated OpenAPI operations that do not carry an `x-branch-scope` extension, excluding the 43 permission-empty operations already classified in the API Contract Catalog §1.1.

The current OpenAPI artifact contains 407 staff-authenticated operations:
- 208 have `x-branch-scope` metadata.
- 199 do not have that extension.
- 31 of the 43 previously classified permission-empty operations are part of those 199.
- The remaining queue is therefore **168 operations**.
- All 168 remaining operations have a non-empty `x-required-permissions` array. This is a documentation/scope-description gap, not a missing permission-code declaration.

The route inventory remains owned by `API-CONTRACT-CATALOG.md`. This document owns the scope-reconciliation result for the remaining 168-operation subset; it does not redefine permissions or duplicate the full API catalog.

## 2. Scope vocabulary used in this review

| Runtime scope | Meaning |
|---|---|
| **Branch** | The permission is evaluated in a named or resource-derived branch. The branch must be in the caller's effective branch scope. Direct resource IDs are rechecked by the service. |
| **Organization** | The permission is organization-level. It governs organization-wide settings or resources and is not a branch-local grant. |
| **Mixed** | A resource may be organization-wide or branch-owned. The controller guard and service distinguish the resource type; some global-resource operations are additionally OWNER-only. |
| **Branch + resource rule** | Branch access alone is insufficient: ownership, assignment, source/destination branch, record state or an additional permission is checked in the service. |

An absent `x-branch-scope` extension is **not** evidence that the runtime has no branch boundary. In the reviewed controllers, the 168 operations are represented by method-level or controller-level `@RequirePermission` declarations. The service layer adds resource-specific checks in the families called out below.

## 3. Controller and service scope classification

Counts below are operations, not screens. Route paths and methods are listed compactly to make the reconciliation auditable without copying the entire API inventory.

| Area / operation family | Count | Declared runtime scope | Source-derived enforcement and relevant evidence |
|---|---:|---|---|
| Dashboard customization settings — `GET/PUT/DELETE /dashboard-customization/settings` | 3 | Branch permission; stricter OWNER service gate | Controller requires `staff.manage` at branch scope. `DashboardCustomizationService` separately rejects non-OWNER callers for managing access settings. This stricter service gate is part of the effective contract. Dedicated negative E2E for these exact settings routes was not confirmed. |
| POS manager recovery — `POST /pos/sales/attempts/resolve` | 1 | Branch + resource rule | Controller requires `pos.cancel` in branch scope. `PosService.resolveAttempt` checks branch access and verifies the referenced attempt/sale belongs to the supplied branch; manager mode is distinct from cashier-own recovery. `test/pos.e2e-spec.ts` covers POS branch and permission boundaries, but a dedicated cross-cashier assertion for this manager recovery route was not confirmed. |
| Plans — `POST /plans/{id}/archive`, `POST /plans/{id}/unarchive`, `PUT /plans/{id}/services` | 3 | Mixed; OWNER/resource-dependent restrictions | Controller uses `plan.manage` with mixed scope. Archive/unarchive have an additional OWNER-only service restriction. Setting included services distinguishes branch-owned plans from organization-wide plans; organization-wide plan management is OWNER-only, while branch-owned plans require branch access. Evidence: `src/subscriptions/subscriptions.service.ts`, `src/services/services.service.ts`, `test/services.e2e-spec.ts`. |
| Plan types — `GET/POST /plan-types`, `PATCH /plan-types/{id}` | 3 | Mixed declaration; permission-gated read + OWNER-only writes | Controller uses `plan.manage` with mixed scope. The list service checks `plan.manage`; create and update additionally call the OWNER-only `assertOwner` guard. A dedicated negative E2E for every plan-type operation was not located in this pass. |
| Roles and permission administration — `/roles`, `/roles/permissions`, `/roles/permissions/history`, `/roles/{role}/permissions`, `/roles/{role}/permissions/reset`, `/roles/{id}/clone`, `/roles/{id}` | 9 | Organization | `RolesController` applies class-level `role.manage` with organization scope. `RolesService` protects organization-level permission changes, serializes RBAC writes, records history and audit. Evidence: `test/roles.e2e-spec.ts` covers non-OWNER denial and organization/branch permission settings. |
| HR contracts — `/hr/contracts` and version/history/submit/approve/terminate operations | 9 | Organization + contract/field rules | All contract routes require organization-level contract permissions. The service separately controls compensation visibility/change, immutable approved versions and self-approval prevention. Evidence: `src/hr/contracts.service.ts`; a dedicated contract E2E suite was not located in the reviewed test inventory. |
| HR employees, employment periods, placements and teams — `/hr/employees`, `/hr/employment-periods`, `/hr/placements`, `/hr/teams` | 14 | Branch + resource rule | Employee and employment operations require branch-scoped HR permissions; closing an employment period checks access to every placement in that period. Team operations are checked against the team's branch. Evidence: `src/hr/employees.service.ts`, `src/hr/teams.service.ts`, `test/staff-wizard-teams.e2e-spec.ts`, `test/staff-screens.e2e-spec.ts`. |
| HR shift templates and shift plans — `/hr/shift-templates`, `/hr/shifts` | 10 | Branch | `hr.shifts.read/manage` are branch-scoped. The service validates branch scope for plans, assignments, rotations, settings and direct template IDs. Evidence: `src/hr/shifts.service.ts`, `test/staff-shifts-attendance.e2e-spec.ts`. |
| HR attendance management — daily, scan, events, corrections list/approve/reject under `/hr/attendance` | 6 | Branch | `hr.attendance.read/scan/record/correct` are branch-scoped. Direct correction decisions are checked in the target branch; self-service exceptions were classified separately in the 43-route crosswalk. Evidence: `test/staff-shifts-attendance.e2e-spec.ts`. |
| HR leave administration — leave-type create/update and leave list/balances/allowances/approve/reject | 7 | Organization + branch | Leave-type create/update and allowances use organization-level `hr.leaves.manage`; leave request listing/balances/decisions use branch-level permissions. The own-request routes are in the earlier 43-route crosswalk. Evidence: `test/staff-leaves.e2e-spec.ts`. |
| HR payroll — settings update and payroll-period operations | 11 | Organization + branch + financial state | Payroll settings update and period approval are organization-level; period read/calculate/line/review/return/disburse actions are branch-scoped. Service enforces period/branch relationship and payroll state transitions. Evidence: `test/staff-payroll.e2e-spec.ts`. |
| HR screens, employee file and reports — `PUT /hr/screen-settings`, `/hr/employees/{id}/file`, `/hr/reports/*` | 6 | Organization + branch | Screen settings mutation is organization-level. Employee file and headcount/attendance/leaves/payroll-cost reports require branch scope; report settings and employee access are rechecked by service. Evidence: `src/hr/staff-screens.service.ts`, `test/staff-screens.e2e-spec.ts`. |
| Member photos, service balances, trainer sessions, service bookings and points — `/members/{id}/photo`, `/members/{id}/service-balances`, `/members/{id}/trainer-sessions`, `/members/{id}/service-bookings`, `/members/{id}/points` | 9 | Branch + member resource | Member photo access uses `member.read/write` in branch scope. Service balances/trainer records/bookings and points are checked against the member's home branch; points redeem/adjust additionally require their specific permission in that branch. Evidence: `src/members/points.service.ts`, `src/attendance/trainer-sessions.service.ts`, `src/services/bookings.service.ts`. A complete member-photo/points negative E2E set was not confirmed in this pass. |
| Leads — board/calendar/funnel/sources, invite allowance/card and invite-override request actions | 10 | Branch + request ownership | `LeadsController` applies class-level `lead.manage` in branch scope. Invite allowance adds `member.read`; override approve/reject uses `lead.invite.override`; request decisions check branch visibility and prohibit self-decision. Evidence: `src/members/leads.service.ts`, `src/members/lead-views.service.ts`, `test/lead-views.e2e-spec.ts`. |
| Notification settings — `GET/PUT /notifications/settings` | 2 | Organization | Both routes require organization-level `role.manage`. The inbox/read routes are in the earlier 43-route crosswalk. `test/notifications.e2e-spec.ts` covers notification reader/branch filtering; a dedicated denial assertion for settings was not confirmed. |
| Staff role preview and staff photos — `GET /staff/role-access`, `PUT /staff/me/photo`, `GET/PUT/DELETE /staff/{userId}/photo` | 5 | Branch + self/resource rule | Controller permissions are branch-scoped. Role preview checks the requested branch; own-photo update is limited to the authenticated user; other-user photo actions require staff permissions and branch visibility. Evidence: `src/org/org.service.ts`, `test/staff-wizard-teams.e2e-spec.ts`. |
| Service settings update — `PUT /service-settings` | 1 | Organization | Requires organization-level `service.settings.manage`. The read route was part of the earlier 43-route crosswalk. Evidence: `src/services/services.controller.ts`, `test/services.e2e-spec.ts`. |
| Service categories — `GET/POST/PATCH /service-categories` | 3 | Branch read + organization-level write enforcement | Reads require `service.read` in branch scope. Create/update carry a mixed `service.manage` controller declaration, but the service explicitly calls `assertOrganizationLevel(actor, 'service.manage')` because categories are shared organization-wide. Evidence: `src/services/services.service.ts`, `test/services.e2e-spec.ts`. |
| Services and specialists — `/services`, `/services/summary`, `/services/{id}`, branch-price routes and specialist routes | 10 | Branch + mixed + OWNER-only global price rule | Reads use branch-scoped `service.read`; create/update use mixed `service.manage`. Global services/branch prices are additionally OWNER-only; branch-owned services require branch access. Specialist listing is branch-scoped; global specialist configuration is owner-only. Evidence: `src/services/services.service.ts`, `src/services/bookings.service.ts`, `test/services.e2e-spec.ts`, `test/service-bookings.e2e-spec.ts`. |
| Subscription rules and service sale/use — `GET /subscriptions/{freeze,transfer,change}-rules`, `POST /subscriptions/{id}/service-uses`, `POST /subscriptions/{id}/freeze-days` | 5 | Branch + subscription resource | Rule reads and service sale/use operations use their respective branch permissions. Service-use and freeze-day operations resolve the subscription/member branch and validate the requested action there. Evidence: `src/subscriptions/subscriptions.service.ts`, `src/services/service-sales.service.ts`, `src/services/service-uses.service.ts`, `test/service-links.e2e-spec.ts`. |
| Service-use reversal — `POST /service-uses/{id}/reverse` | 1 | Branch + resource | Requires `service.reverse` in the service-use branch; service verifies the underlying use and subscription relationship. Evidence: `src/services/service-uses.service.ts`, `test/services.e2e-spec.ts`. |
| Trainer-session reversal — `POST /trainer-sessions/{id}/reverse` | 1 | Branch + resource | Requires `service.reverse` in the trainer-session branch; service checks branch and linked session/member. Evidence: `src/attendance/trainer-sessions.service.ts`. A dedicated negative E2E for reversal was not confirmed. |
| Service bookings — create/report/availability/confirm/payments under `/service-bookings` | 5 | Branch + booking/member resource | Each route has branch-scoped booking/report permissions. The service validates branch, booking state, member visibility and payment/refund rules; booking-specific routes are not interchangeable with the self-service member booking API. Evidence: `src/services/bookings.service.ts`, `test/service-bookings.e2e-spec.ts`. |
| Entry settings — `GET/PUT /entry-settings` | 2 | Mixed permission + explicit branch assertion | Controller uses `membership.policy.manage` with mixed scope; `EntrySettingsService` calls `assertBranch` on the requested branch for both read and write. Evidence: `test/entry-settings.e2e-spec.ts` verifies users without permission and users outside the branch receive 403. |
| Expenses — options/settings/categories/accounts and expense lifecycle routes | 13 | Organization configuration + branch financial records | Settings, category creation/update and account catalogue use organization-level configuration permission. Options/categories/list/create/approve/reject/withdraw/reverse are branch-scoped; the service rechecks row branch, permission, requester ownership and separation of duties. Evidence: `src/finance/expenses.service.ts`, `test/expenses.e2e-spec.ts` covers role and cross-branch denial plus decision restrictions. |
| Inventory — stock/profit/counts/product cost read/write | 5 | Branch + product resource | All routes require branch-scoped stock permissions. Service asserts branch on query branch and direct product IDs; cost visibility and adjustment are separately permission-gated. Evidence: `src/catalog/inventory.service.ts`, `test/catalog.e2e-spec.ts`, `test/purchasing.e2e-spec.ts`. |
| Suppliers — list/create/update under `/suppliers` | 3 | Branch | `purchase.read` and `supplier.manage` are checked in branch scope. Evidence: `src/purchasing/purchasing.controller.ts`, `test/purchasing.e2e-spec.ts`. |
| Purchases — list/create/get/payments/cancel under `/purchases` | 5 | Branch + purchase/payment resource | Purchase operations are branch-scoped. Payment additionally requires the purchase/expense read and record permission bundle; service resolves the purchase branch and prevents cross-branch access. Evidence: `src/purchasing/purchases.service.ts`, `test/purchasing.e2e-spec.ts`. |
| Stock transfers — branches/list/create/get/receive/cancel under `/stock-transfers` | 6 | Branch + source/destination resource | `stock.transfer` is checked for the relevant branch. Transfer list/detail/receive/cancel validate access to the source or destination branch as appropriate; receiving is authorized against the destination branch and cancellation against an authorized side. Evidence: `src/purchasing/transfers.service.ts`, `test/purchasing.e2e-spec.ts`. |

**Count check:** the 29 family rows above sum to 168 operations. The full method/path inventory remains in the OpenAPI artifact and API Contract Catalog; this table is the scope classification, not a replacement route list.

## 4. Cross-cutting findings and documentation corrections

1. **The 168 operations are not permission-empty.** All 168 carry at least one `x-required-permissions` code in the reviewed OpenAPI artifact. Their controller-level or method-level permission declarations were matched to the relevant controller family. The missing extension must not be described as missing authorization.
2. **Scope is not always identical to the permission decorator's declared level.** The dashboard-customization, package archive/type and global service-price paths have stricter OWNER-only service checks. The effective scope description must document the stricter runtime rule, not merely repeat `scope: 'branch'` or `scope: 'mixed'`.
3. **Mixed scope needs an explicit resource rule.** For plans and services, organization-wide records are owner-controlled while branch-owned records are branch-scoped. A generic “mixed” label alone is insufficient for clients or reviewers.
4. **HR contracts and payroll are not uniformly branch-scoped.** Contracts and selected approval/settings actions are organization-level; employee placement, attendance, shift, report and payroll-period actions are branch-level. Compensation visibility has additional permission gates.
5. **Finance, expenses, purchasing and inventory require resource-derived branch checks.** A route permission does not replace validating the branch stored on the expense, purchase, product, stock transfer or related record.
6. **Do not mechanically add a branch ID to every route.** Organization-level and resource-derived routes may not need a caller-supplied `branchId`; their scope description should say how the service derives or enforces scope.
7. **No authorization behavior was changed.** No controller decorator, guard, service, frontend call, OpenAPI artifact, permission code, test, database object or production setting was modified in this pass.

## 5. Test evidence and remaining proof gaps

Relevant negative/branch evidence located:
- `test/roles.e2e-spec.ts` — OWNER-only role administration and organization/branch permission settings.
- `test/staff-shifts-attendance.e2e-spec.ts`, `test/staff-wizard-teams.e2e-spec.ts`, `test/staff-screens.e2e-spec.ts`, `test/staff-leaves.e2e-spec.ts`, `test/staff-payroll.e2e-spec.ts` — HR branch, role, self and organization-level boundaries.
- `test/lead-views.e2e-spec.ts` — branch-scoped lead access and import permission.
- `test/expenses.e2e-spec.ts` — branch/permission denials, expense decision and reversal boundaries.
- `test/purchasing.e2e-spec.ts` — supplier/purchase/transfer/inventory cross-branch boundaries.
- `test/catalog.e2e-spec.ts` — branch-local catalog and product permissions.
- `test/entry-settings.e2e-spec.ts` — permission and out-of-scope branch denials.
- `test/services.e2e-spec.ts`, `test/service-bookings.e2e-spec.ts`, `test/service-links.e2e-spec.ts`, `test/plan-branch-prices.e2e-spec.ts` — service, plan and booking branch/OWNER rules.
- `test/notifications.e2e-spec.ts` — notification filtering and reader isolation.

These are **located test files and inspected assertions**, not a claim that every one of the 168 operations has a dedicated negative test. Dedicated negative assertions were not confirmed for every dashboard customization, plan-type, notification-settings, member-photo/points, trainer-session reversal and HR-contract operation. The next test-design pass must map each route family to the minimum relevant negative cases: wrong role, wrong branch, wrong resource owner, cross-user read/write, invalid state transition, self-approval and source/destination branch as applicable.

No test, lint, typecheck, OpenAPI generation or CI workflow was run. Test evidence was inspected from source only.

## 6. Completion boundary and next safe action

- **Completed:** source-level controller scope classification for all 168 remaining operations; grouping into branch, organization and mixed/resource-derived families; selected service-level checks inspected for owner-only exceptions, direct-resource scope, HR placements, expense/purchase/product records, booking ownership and stock-transfer source/destination rules; relevant negative-test suites located.
- **Still open:** exhaustive per-operation service call-chain proof for every handler; exact route × role × branch × resource negative-test matrix; test execution; automated generation/validation of `x-branch-scope` descriptions; review of the 43-route subset's negative-test gaps.
- **Next safe action:** create the 168-operation negative-test coverage matrix, prioritize finance/expenses/purchasing/inventory and HR payroll/placements, then prepare a separate proposal for the OpenAPI scope-metadata generation/annotation gap. Any runtime or test-code change requires separate owner approval.

