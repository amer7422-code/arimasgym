# API Contract Catalog — Current Main

> **Freshness notice — 29 December 2026:** Current audited baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. The detailed endpoint descriptions below retain an earlier inspection baseline; the current OpenAPI coverage and exceptions are summarized in the addendum immediately below. Controller/auth/permission implementation remains authoritative, and CI run `#2601` does not prove production deployment.

## Current OpenAPI coverage snapshot — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

**Exact contract artifact:** `docs/openapi.json` blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`. The checked-in document contains **352 paths / 435 HTTP operations**, grouped as follows. This table is a count/index only; OpenAPI and the owning controller/DTO/guard remain the detailed contract sources.

| OpenAPI tag | Operations |
|---|---:|
| Access | 14 |
| Audit | 1 |
| Authentication | 5 |
| Catalog | 19 |
| CRM | 18 |
| Dashboard | 4 |
| Dashboard customization | 2 |
| Finance | 29 |
| Health | 3 |
| HR | 74 |
| Imports | 1 |
| Inventory | 10 |
| Member App | 13 |
| Members | 27 |
| Membership Policies | 9 |
| Organization | 32 |
| Outbox | 3 |
| Point of Sale | 11 |
| Purchasing | 14 |
| Reports | 13 |
| Roles | 9 |
| Services | 38 |
| Subscriptions | 57 |
| WhatsApp | 29 |
| **Total** | **435** |

**Response-schema audit of this exact OpenAPI artifact:** 420 success responses reference non-generic schemas; 10 operations intentionally return 204 with no body; five Financial Period operations still reference generic `SuccessPayload` (`GET/POST /finance/periods`, review, close and reopen). The previous blanket statement that no generic success placeholder remains is superseded. These five period operations are a schema-quality gap; do not invent response fields.

**Important:** the older route table in §2 is a retained source-inspection snapshot, not a complete 435-operation current route inventory. For exact current paths, operation IDs, DTO schemas, permissions and responses, use `docs/openapi.json` and verify against controller/auth implementation.


**Baseline used for source inspection:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**OpenAPI:** [`docs/openapi.json`](./openapi.json) — OpenAPI 3.1.0  
**Verification:** `npm run api:verify` compares every controller route, auth mode and permission decorator with the checked-in OpenAPI document. CI runs this check.  
**Scope:** operational API for one organization with multiple branches. No tenant API and no `tenant_id`.

## 1.1 Staff operations without explicit permission metadata — source-classified review

The exact OpenAPI artifact `docs/openapi.json` (blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`) contains 407 staff-authenticated operations; 43 have an empty `x-required-permissions` array. The 43 operations are **not automatically unprotected**.

The current `src/auth/permissions.spec.ts` explicitly classifies **41 of these 43** handlers as `kind: 'staff'`. The two exceptions are `GET /screen-layouts` and `PUT /screen-layouts/{screen}`: `ScreenLayoutsController` is absent from the test's `CONTROLLERS` array and its methods are absent from `EXPECTED_ROUTE_POLICY`. The test therefore does not discover or validate those two routes. Their separate `test/screen-layouts.e2e-spec.ts` does verify read behavior and organization-level write denial. For the 41 registered handlers, the `matches every registered controller route to its exact documented access policy` test checks that the expected access kind matches the controller's public/member/permission metadata and that no discovered route is missing from the policy map. This is useful route-metadata regression protection; **it does not by itself prove service-level authorization or resource ownership**. The classifications below therefore rely on the corresponding controller/service implementation, with dedicated E2E evidence listed where located.

| # | Method / path | Classification and actual enforcement | Test evidence located in this review |
|---:|---|---|---|
| 1 | `POST /auth/password` | Authenticated session action; `@AllowPasswordChange` permits only this limited route while `mustChangePassword` is set. | `src/auth/permissions.spec.ts`; `test/auth.e2e-spec.ts` |
| 2 | `GET /auth/me` | Authenticated caller's own staff/session context; no caller-selected user or branch resource. | `src/auth/permissions.spec.ts`; `test/auth.e2e-spec.ts`; per-branch coverage in `test/permissions-per-branch.e2e-spec.ts` |
| 3 | `GET /branches` | Read-only branch discovery; `OrgService.listBranches` filters to the caller's branch scope (or all branches for an all-branch assignment). | `src/org/org.service.ts`; branch/role E2E coverage in `test/operations.e2e-spec.ts` |
| 4 | `GET /plans` | Read-only package catalogue; `SubscriptionsService.listPlans` limits branch-owned plans to visible branches and includes organization-wide plans. | `src/subscriptions/subscriptions.service.ts`; route-policy test |
| 5 | `GET /dashboard-cards` | Read-only dashboard aggregate; branch is checked, then each card group is independently withheld unless its owning permission is held in that branch. | `src/reports/dashboard-look.service.ts`; route-policy test; no dedicated negative endpoint E2E confirmed here |
| 6 | `GET /branches/{id}/schedule` | Branch-scoped read; `BranchScheduleService.get` calls `assertBranch`. **Correction:** the OpenAPI scope note saying “Owner-only” is inaccurate; the controller and service say any staff member with that branch in scope may read it. | `test/branch-schedule.e2e-spec.ts` verifies reception read and out-of-scope denial |
| 7 | `GET /dashboard-customization/access` | Read-only effective preference for the authenticated user, resolved from that user's override or their role settings; no other user's settings are returned. | `src/dashboard-customization/dashboard-customization.service.ts`; route-policy test; dedicated negative E2E not confirmed here |
| 8 | `POST /pos/sales/attempts/{key}/resolve` | Authenticated cashier's own attempt only: controller fixes `cashierId` to `staff.userId`; service checks branch access and the caller-owned idempotency key. Intentionally does not require `pos.sell`, so an attempt can be resolved after sell permission is removed. | `src/pos/pos.controller.ts`, `src/pos/pos.service.ts`; route-policy test; dedicated negative E2E not confirmed here |
| 9 | `GET /counter-customization/{page}` | User-owned display preference; database lookup is keyed by the authenticated `userId` and page. | `src/dashboard-customization/counter-customization.service.ts`; `src/dashboard-customization/counter-customization.service.spec.ts` |
| 10 | `PUT /counter-customization` | User-owned preference write; only the caller's row is upserted, and non-owners must pass the existing customization access gate. | `src/dashboard-customization/counter-customization.service.ts`; unit tests cover access gate and cross-user overwrite prevention |
| 11 | `GET /settings/branding` | Organization-wide, read-only branding configuration for authenticated staff; the write route remains separately permission-gated. | Controller/source review and route-policy test; dedicated negative E2E not confirmed here |
| 12 | `GET /notifications` | Read-only inbox; each alert is computed only for branches and alert permissions currently available to the reader. Read receipts are keyed to the reader's user ID. | `test/notifications.e2e-spec.ts` verifies permission-filtered alerts and reader isolation |
| 13 | `POST /notifications/read` | Can mark only currently visible alert keys; read rows are written under the authenticated reader's user ID. | `test/notifications.e2e-spec.ts` verifies hidden keys are ignored and readers are isolated |
| 14 | `POST /notifications/read-all` | Marks only the alerts currently visible to the caller, not organization-wide or other-user alerts. | `test/notifications.e2e-spec.ts` |
| 15 | `GET /hr/attendance/me/code` | Self-service; resolves the caller's own employee profile and refuses kiosk-only accounts. | `test/staff-shifts-attendance.e2e-spec.ts` verifies employee access and kiosk denial |
| 16 | `GET /hr/attendance/me` | Self-service; attendance and shifts are queried for the caller's own employee profile. | `src/hr/staff-attendance.service.ts`; `test/staff-shifts-attendance.e2e-spec.ts` |
| 17 | `POST /hr/attendance/corrections` | Mixed self/manager action: own correction creates a pending request; another employee requires `hr.attendance.correct` (immediate decision) or `hr.attendance.record` (pending request), checked in the target branch. | `test/staff-shifts-attendance.e2e-spec.ts` verifies own-request, other-user denial and manager decision paths |
| 18 | `GET /hr/leave-types` | Read-only organization-wide leave-type catalogue; the same types are offered to staff in every branch. Create/update remain `hr.leaves.manage`-gated. | `test/staff-leaves.e2e-spec.ts` verifies staff read and owner-managed writes |
| 19 | `POST /hr/leaves` | Mixed self/manager action: own request is submitted for approval; creating for another employee requires `hr.leaves.approve` in the target branch. Employment placement at that branch is checked. | `test/staff-leaves.e2e-spec.ts` covers own request and role/branch denials |
| 20 | `GET /hr/leaves/me` | Self-service balances and requests from the caller's own employee profile; kiosk-only accounts are refused. | `test/staff-leaves.e2e-spec.ts` verifies kiosk denial and own-request flow |
| 21 | `POST /hr/leaves/{id}/cancel` | Own pending request may be withdrawn; cancelling an approved own leave is denied. Another person's request requires `hr.leaves.approve` in its branch. | `src/hr/leaves.service.ts`; `test/staff-leaves.e2e-spec.ts` |
| 22 | `GET /hr/payroll/settings` | Read-only organization settings (calculation switches and display policy); response contains no payroll amounts or employee payslips. Mutation is separately `hr.payroll.manage`-gated. | `src/hr/payroll.service.ts`; route-policy test; no dedicated negative E2E confirmed here |
| 23 | `GET /hr/payroll/me` | Self-service payslips only for the caller's employee profile and approved/closed periods, subject to the owner-controlled `staffSeePayslips` switch; kiosk-only accounts are refused. | `test/staff-payroll.e2e-spec.ts` verifies own payslip and owner visibility switch |
| 24 | `GET /hr/screen-settings` | Read-only organization screen switches; does not expose employee records or payroll values. Mutation requires organization-level `hr.screens.manage`. | `src/hr/staff-screens.service.ts`; route-policy test; dedicated negative E2E not confirmed here |
| 25 | `GET /hr/trainer/me` | Trainer self-workspace; service restricts the result to members attached to the caller as trainer and checks the trainer workspace switch/eligibility. | `src/hr/staff-screens.service.ts`; route-policy test; dedicated negative E2E not confirmed here |
| 26 | `GET /service-settings` | Read-only global feature switch and form layout; update remains organization-level `service.settings.manage`-gated. | `src/services/services.controller.ts`; `test/service-bookings.e2e-spec.ts` exercises the settings prerequisite, not a dedicated read-denial case |
| 27 | `GET /plans/{id}/services` | Read-only package inclusion list; organization-wide plans are visible to staff, while branch-owned plans are returned only to staff with that branch in scope. | `src/services/services.service.ts`; `test/service-links.e2e-spec.ts` |
| 28 | `POST /subscriptions/{id}/trainer-sessions` | Mixed operational action; branch scope is checked, then caller must hold `service.booking.complete` for the member's branch or be the subscription's own trainer with `service.booking.own`. Idempotent. | `src/attendance/trainer-sessions.service.ts`; route-policy test; dedicated negative E2E not confirmed here |
| 29 | `GET /service-bookings` | Branch-scoped list; requires `service.booking.read` for all bookings or `service.booking.own` and filters results to the caller's own specialist bookings. | `test/service-bookings.e2e-spec.ts` and `src/services/bookings.service.ts` |
| 30 | `GET /service-bookings/counts` | Same branch and read/own permission model as the list; specialist counts are restricted to their own bookings. | `src/services/bookings.service.ts`; service-bookings E2E setup and role cases |
| 31 | `GET /service-bookings/{id}` | Resource-level read; booking branch must be visible and caller must have read-all or be its assigned specialist with own permission. | `src/services/bookings.service.ts`; `test/service-bookings.e2e-spec.ts` |
| 32 | `POST /service-bookings/{id}/complete` | Branch-visible booking; requires `service.booking.complete` or `service.booking.own` when caller is the assigned specialist. | `test/service-bookings.e2e-spec.ts` and `src/services/bookings.service.ts` |
| 33 | `POST /service-bookings/{id}/cancel` | Branch-visible booking; unpaid cancellation requires `service.booking.manage`; once paid, cancellation/refund requires `service.booking.refund`. | `test/service-bookings.e2e-spec.ts` and `src/services/bookings.service.ts` |
| 34 | `GET /screen-layouts` | Read-only UI configuration catalogue; returns every screen layout with a per-screen `canManage) flag, not business records. | `test/screen-layouts.e2e-spec.ts` verifies staff reads and per-screen capability flags |
| 35 | `PUT /screen-layouts/{screen}` | Write is not open: service resolves the screen's configured permission and calls `assertOrganizationLevel); unknown screen is 404 and writes are audited. | `test/screen-layouts.e2e-spec.ts` verifies denial to roles without the relevant organization-level permission |
| 36 | `POST /subscriptions/transfer-requests/{requestId}/approve` | Decision permission is evaluated in the request's branch; first and final approval are separate, and the requester cannot approve their own request. | `src/subscriptions/transfer.service.ts`; `test/subscription-actions.e2e-spec.ts` |
| 37 | `POST /subscriptions/transfer-requests/{requestId}/reject` | Requires the relevant transfer approval permission in the request's branch; requester cannot reject own request. | `src/subscriptions/transfer.service.ts`; `test/subscription-actions.e2e-spec.ts` |
| 38 | `POST /subscriptions/transfer-requests/{requestId}/cancel` | Requester may withdraw own request; otherwise only a permitted final approver may close it. Request branch is checked. | `src/subscriptions/transfer.service.ts`; `test/subscription-actions.e2e-spec.ts` |
| 39 | `POST /subscriptions/cancel-requests/{requestId}/approve` | First/final cancellation approval permissions are checked in the request's branch; no self-approval and distinct approvers for the two steps. | `src/subscriptions/cancel-requests.service.ts); `test/subscription-actions.e2e-spec.ts` |
| 40 | `POST /subscriptions/cancel-requests/{requestId}/reject` | Requires cancellation approval permission in the request's branch; requester cannot reject own request. | `src/subscriptions/cancel-requests.service.ts); `test/subscription-actions.e2e-spec.ts` |
| 41 | `POST /subscriptions/cancel-requests/{requestId}/withdraw` | Requester may withdraw own request; otherwise the final approver must hold the relevant permission in the request's branch. | `src/subscriptions/cancel-requests.service.ts); `test/subscription-actions.e2e-spec.ts` |
| 42 | `GET /approvals` | Read-only aggregation; each item is included only for staff who may decide it or who submitted it, with permission checks scoped to the item's branch. Decisions still go through each domain's own protected route. | `src/approvals/approvals.service.ts); route-policy test; dedicated negative E2E not confirmed here |
| 43 | `GET /financial-reasons` | Read-only organization-wide suggested reason lists; no member, transaction, balance or financial record is returned. | `src/subscriptions/financial-reasons.controller.ts`; route-policy test; dedicated negative E2E not confirmed here |

**Classification outcome:** all 43 routes have an identified implementation rationale in this source review; no route was confirmed as an unprotected sensitive operation. This is not a blanket security certification. The route-policy metadata test covers 41/43; the two screen-layout operations have separate E2E coverage but are missing from the policy test's controller registry. Several routes rely on service-level checks, and dedicated negative E2E evidence was not located for every family.

**Test interpretation:** `src/auth/permissions.spec.ts` protects the declared controller metadata contract for its registered controller list, but does not enumerate the Nest application automatically. Its current list omits `ScreenLayoutsController`, so its expected-policy map covers only 41 of these 43 operations. The screen-layout E2E suite verifies runtime access behavior but does not close that metadata-registry omission. The domain E2E tests listed above protect selected runtime behavior. Neither route-policy metadata tests nor selected E2E cases substitute for negative tests across role × branch × resource ownership.

**Scope and test-registry corrections:** the `GET /branches/{id}/schedule` OpenAPI note must say “any authenticated staff member with the branch in scope”, not “Owner-only”. The implementation was not changed. Add `ScreenLayoutsController` and its two methods to the route-policy test registry in a separately approved code/test change; no test code was changed here. The 199/407 operations without `x-branch-scope` remain an OpenAPI metadata gap, but their source-level scope classification is now documented: 31 are covered in §1.1 and the other 168 in §1.2. Negative-test coverage and metadata generation remain separate follow-up items.

**Cross-layer UI/action/test mapping:** see [API-UI-AUTHORIZATION-TRACEABILITY.md](./API-UI-AUTHORIZATION-TRACEABILITY.md). That companion owns the UI/action crosswalk and located negative-test evidence for these 43 operations; this catalog remains the sole owner of the route classification and API metadata inventory.

## 1.2 Route-scope metadata reconciliation status

The current OpenAPI artifact has 199 of 407 staff operations without an `x-branch-scope` extension. Of these, 31 are among the 43 permission-empty operations classified in §1.1, and the remaining **168 operations are now source-classified** in [API-BRANCH-SCOPE-RECONCILIATION.md](./API-BRANCH-SCOPE-RECONCILIATION.md). All 168 carry a non-empty `x-required-permissions` array; their controller-level or method-level permission declarations were mapped to branch, organization or mixed/resource-derived scope. Selected service checks were also inspected for OWNER-only exceptions, direct-resource boundaries, HR placements, financial records, bookings and stock-transfer sides.

This closes the **source-level classification queue**, not the OpenAPI metadata gap itself: no `x-branch-scope` extension was added to `docs/openapi.json`, and no runtime code was changed. An absent extension is not proof of absent runtime scope. The proposed negative cases for all 168 operations are grouped into 29 families in [API-NEGATIVE-TEST-COVERAGE-MATRIX.md](./API-NEGATIVE-TEST-COVERAGE-MATRIX.md); test implementation, exact route-to-test mapping and execution remain open. The API Contract Catalog remains the canonical route inventory; the companion documents own the 168-route scope findings and negative-test design.

## 1. Contract status

Versioning and compatibility policy: [API-VERSIONING-DECISION.md](./API-VERSIONING-DECISION.md). Current routes intentionally remain unprefixed; a major prefix is gated on independently deployed clients and a concrete breaking-change requirement.

This is an implementation-derived operational API contract. Typed response schemas describe the current backend behavior; independently released mobile clients still require compatibility tests and the versioning gates below.

- **Request contracts:** modeled from current DTO classes and validation decorators.
- **Route inventory:** all routes currently declared by NestJS controllers are included.
- **Authentication metadata:** public, staff JWT and member JWT audiences are distinguished.
- **Permissions:** method/class `@RequirePermission` metadata is mirrored in OpenAPI and checked against controller decorators in CI.
- **Branch scope:** documented per operation; enforcement remains in backend guard/services.
- **Responses:** see the current OpenAPI coverage snapshot above. On the 29 December main baseline, 420 success responses reference non-generic schemas, 10 operations intentionally return 204 without a body, and five Financial Period operations still use generic `SuccessPayload`. Do not claim complete endpoint-specific response coverage until those five are replaced and exact-head API verification passes. Error responses use the stable envelope below.
- **No undocumented endpoint:** the drift checker fails if a controller route is missing or a documented route no longer exists.
- Staff self-service is isolated at `PATCH /staff/me`; it accepts only `UpdateStaffDto` and requires `staff.self.update`. The administrative `PATCH /staff/{userId}` route requires `staff.manage` and refuses the caller's own account.

## 1.1 Response contract coverage

| Domain | Response contracts |
|---|---|
| Health and staff authentication | `HealthLiveResponse`, `HealthReadyResponse`, `TokenPair`, `MeResponse` |
| Member authentication and app | `TokenPair`, `MemberOtpRequestResponse`, `MemberAppProfileResponse`, `MemberQrResponse`, `MemberVisitResponse[]` |
| Branches and staff | `BranchResponse[]`, `BranchResponse`, `StaffResponse[]`, `StaffResponse`, `ResetStaffPasswordResponse` |
| Members | `MemberPageResponse`, `MemberListItem`, `MemberDetailResponse`, `MemberStatementLine[]` |
| Leads and CRM | `LeadPageResponse`, `LeadResponse`, `LeadWithFollowUpsResponse`, `MemberListItem` for conversion |
| Plans and subscriptions | `PlanResponse[]`, `PlanResponse`, `PlanTypeResponse[]`, `PlanTypeResponse`, `PlanStatsResponse`, `SubscriptionResponse`, `SubscriptionSaleResponse`, `SubscriptionCancelResponse`, `SubscriptionRegisterResponse` |
| Attendance | `CheckInResponse`, `CheckInPageResponse` |
| Finance and invoices | cash-session, payment, allocation, invoice list/detail, credit-note and refund response schemas |
| Reports | summary, monthly financial statistics with permission-scoped seller breakdown, expiring, debtors and trial-balance response schemas |
| Audit, imports and operations | `AuditLogPageResponse`, `ImportMembersResponse`, dead-letter summary and replay result, `WorkerHeartbeatListResponse` |

`MemberDetailResponse.subscriptions[]` includes the subscription's own `currency` captured at sale time. Consumers must not infer subscription currency from the member's current home branch.

The checked-in OpenAPI inventory currently contains **78 operations and zero JSON success responses using generic `SuccessPayload` or `PageResult` placeholders**. This count is an inventory snapshot, not a promise that every operation has a JSON body: logout/password endpoints use HTTP 204.

## 2. Route inventory

| Method | Path | Authentication | Required permission(s) | Request DTO | Success |
|---|---|---|---|---|---|
| `GET` | `/health` | public | — | — | 200 |
| `GET` | `/health/live` | public | — | — | 200 |
| `GET` | `/health/ready` | public | — | — | 200 |
| `POST` | `/auth/staff/login` | public | — | StaffLoginDto | 200 |
| `POST` | `/auth/refresh` | public | — | RefreshTokenDto | 200 |
| `POST` | `/auth/logout` | public | — | RefreshTokenDto | 204 |
| `POST` | `/auth/password` | staff | — | ChangePasswordDto | 204 |
| `GET` | `/auth/me` | staff | — | — | 200 |
| `POST` | `/member/auth/otp/request` | public | — | OtpRequestDto | 202 |
| `POST` | `/member/auth/otp/verify` | public | — | OtpVerifyDto | 200 |
| `POST` | `/member/auth/refresh` | public | — | RefreshTokenDto | 200 |
| `POST` | `/member/auth/logout` | public | — | RefreshTokenDto | 204 |
| `GET` | `/member/me` | member | — | — | 200 |
| `GET` | `/member/me/qr` | member | — | — | 200 |
| `GET` | `/member/me/visits` | member | — | — | 200 |
| `GET` | `/member/packages` | member | — | — | 200 |
| `GET` | `/branches` | staff | — | — | 200 |
| `POST` | `/branches` | staff | branch.manage | CreateBranchDto | 201 |
| `PATCH` | `/branches/{id}` | staff | branch.manage | UpdateBranchDto | 200 |
| `GET` | `/branches/{id}/schedule` | staff | staff authentication + branch scope | — | 200 |
| `PUT` | `/branches/{id}/hours` | staff | branch.manage | SetBranchHoursDto | 200 |
| `POST` | `/branches/{id}/closures` | staff | branch.manage | CreateBranchClosureDto | 201 |
| `DELETE` | `/branches/{id}/closures/{closureId}` | staff | branch.manage | — | 204 |
| `GET` | `/staff` | staff | staff.manage | — | 200 |
| `POST` | `/staff` | staff | staff.manage | CreateStaffDto | 201 |
| `PATCH` | `/staff/me` | staff | staff.self.update | UpdateStaffDto | 200 |
| `PATCH` | `/staff/{userId}` | staff | staff.manage (another account only; self is rejected) | UpdateStaffDto | 200 |
| `POST` | `/staff/{userId}/password` | staff | staff.manage | ResetStaffPasswordDto | 200 |
| `PUT` | `/staff/{userId}/assignments` | staff | staff.manage | SetAssignmentsDto | 200 |
| `POST` | `/staff/{userId}/disable` | staff | staff.manage | — | 200 |
| `POST` | `/staff/{userId}/enable` | staff | staff.manage | — | 200 |
| `GET` | `/plans` | staff | — | — | 200 |
| `POST` | `/plans` | staff | plan.manage | CreatePlanDto | 201 |
| `PATCH` | `/plans/{id}` | staff | plan.manage | UpdatePlanDto | 200 |
| `GET` | `/plans/stats` | staff | plan.manage (branch-scoped; organization-wide capacity requires all-branch scope) | — | 200 |
| `POST` | `/plans/{id}/archive` | staff | plan.manage (OWNER-only) | — | 201 |
| `POST` | `/plans/{id}/unarchive` | staff | plan.manage (OWNER-only) | — | 201 |
| `GET` | `/plan-types` | staff | plan.manage | — | 200 |
| `POST` | `/plan-types` | staff | plan.manage (OWNER-only) | CreatePlanTypeDto | 201 |
| `PATCH` | `/plan-types/{id}` | staff | plan.manage (OWNER-only) | UpdatePlanTypeDto | 200 |
| `PUT` | `/plans/{id}/branch-prices/{branchId}` | staff | plan.manage | SetPlanBranchPriceDto | 200 |
| `DELETE` | `/plans/{id}/branch-prices/{branchId}` | staff | plan.manage | — | 204 |
| `GET` | `/membership-policies` | staff | membership.policy.manage (OWNER-only) | MembershipPolicyListQueryDto | 200 |
| `POST` | `/membership-policies` | staff | membership.policy.manage (OWNER-only) | CreateMembershipPolicyDto | 201 |
| `GET` | `/membership-policies/{id}` | staff | membership.policy.manage (OWNER-only) | — | 200 |
| `GET` | `/membership-policies/{id}/versions` | staff | membership.policy.manage (OWNER-only) | — | 200 |
| `POST` | `/membership-policies/{id}/versions` | staff | membership.policy.manage (OWNER-only) | CreateMembershipPolicyVersionDto | 201 |
| `GET` | `/catalog/units` | staff | product.read | UnitListQueryDto | 200 |
| `POST` | `/catalog/units` | staff | unit.manage (OWNER-only) | CreateUnitDto | 201 |
| `PATCH` | `/catalog/units/{id}` | staff | unit.manage (OWNER-only) | UpdateUnitDto | 200 |
| `GET` | `/catalog/categories` | staff | product.read | CategoryListQueryDto | 200 |
| `POST` | `/catalog/categories` | staff | category.manage | CreateCategoryDto | 201 |
| `PATCH` | `/catalog/categories/{id}` | staff | category.manage | UpdateCategoryDto | 200 |
| `POST` | `/catalog/categories/{id}/archive` | staff | category.manage | — | 200 |
| `GET` | `/catalog/products` | staff | product.read | ProductListQueryDto | 200 |
| `POST` | `/catalog/products` | staff | product.create | CreateProductDto | 201 |
| `GET` | `/catalog/products/{id}` | staff | product.read | — | 200 |
| `PATCH` | `/catalog/products/{id}` | staff | product.update | UpdateProductDto | 200 |
| `POST` | `/catalog/products/{id}/archive` | staff | product.delete | — | 200 |
| `POST` | `/catalog/products/{id}/restore` | staff | product.delete | — | 200 |
| `POST` | `/catalog/products/{id}/barcodes` | staff | product.update | AddBarcodeDto | 201 |
| `POST` | `/catalog/products/{id}/barcodes/{barcodeId}/retire` | staff | product.update | RetireBarcodeDto | 200 |
| `POST` | `/catalog/products/{id}/images` | staff | product.update | AddProductImageDto | 201 |
| `PUT` | `/catalog/products/{id}/images/order` | staff | product.update | ReorderProductImagesDto | 200 |
| `GET` | `/catalog/products/{id}/images/{imageId}` | staff | product.read | — | 200 |
| `DELETE` | `/catalog/products/{id}/images/{imageId}` | staff | product.update | — | 200 |
| `GET` | `/inventory/low-stock` | staff | stock.read | LowStockQueryDto | 200 |
| `GET` | `/inventory/products/{id}/movements` | staff | stock.read | MovementListQueryDto | 200 |
| `POST` | `/inventory/products/{id}/opening` | staff | stock.adjust | OpenStockDto | 201 |
| `POST` | `/inventory/products/{id}/adjustments` | staff | stock.adjust | AdjustStockDto | 200 |
| `PUT` | `/inventory/products/{id}/threshold` | staff | stock.adjust | SetThresholdDto | 200 |
| `POST` | `/pos/sales` | staff | pos.sell (discount also pos.discount); Idempotency-Key | CreateSaleDto; recovered-cart sales also send `heldOrderId` and `heldOrderClaimToken` | 201; the recovered cart is finalized SOLD in the same transaction |
| `GET` | `/pos/sales` | staff | order.read | SaleListQueryDto | 200 |
| `GET` | `/pos/sales/{id}` | staff | order.read | — | 200 |
| `POST` | `/pos/sales/{id}/cancel` | staff | pos.cancel; Idempotency-Key | CancelSaleDto | 200 |
| `POST` | `/pos/sales/attempts/{key}/resolve` | staff | Any signed-in staff, own attempts only (cashier = caller); access to the body's branch, no pos.sell needed; no Idempotency-Key (safe to repeat) | ResolveSaleAttemptDto `{ branchId }` | 200 `PosSaleAttemptResolution`: `SOLD` with the sale (summary, may be `CANCELLED` if cancelled later) or `NOT_SOLD` (final: the key is recorded and a sale with it gets 409); 403 no branch access; 422 attempt of another branch |
| `POST` | `/pos/sales/attempts/resolve` | staff | pos.cancel in the body's branch (manager settles another cashier's attempt); no Idempotency-Key | ResolveCashierSaleAttemptDto `{ branchId, cashierId, idempotencyKey }` | 200 `PosSaleAttemptResolution` (as above); 403 without pos.cancel in the branch; 422 attempt of another branch |
| `GET` | `/pos/held-orders` | staff | pos.sell in the requested branch | HeldOrderBranchQueryDto `{ branchId }` | 200 `PosHeldOrderListResponse`; active held orders plus confirmed, not-yet-finalized recovery tombstones in that branch |
| `POST` | `/pos/held-orders` | staff | pos.sell in the body branch; a discount also needs pos.discount | CreateHeldOrderDto `{ id, branchId, lines, memberId?, discount?, method, reference? }` | 201 `PosHeldOrderResponse`; 409 when the branch has reached 20 held orders |
| `POST` | `/pos/held-orders/{id}/claim` | staff | pos.sell in the body branch | ClaimHeldOrderDto `{ branchId, claimToken }` | 200 `PosHeldOrderClaimResponse`; 409 if another device owns an unexpired lease; same cashier/token renews or recovers the claim |
| `POST` | `/pos/held-orders/{id}/confirm` | staff | pos.sell in the body branch | ConfirmHeldOrderDto `{ branchId, claimToken }` | 200 `{ confirmed: true }`; idempotent; confirmed carts remain branch-visible and claimable after the two-minute lease until sold/discarded; tombstone retained up to 30 days |
| `DELETE` | `/pos/held-orders/{id}` | staff | pos.sell in the requested branch | `branchId` query; optional `claimToken` for a confirmed recovery cart | 200 `{ deleted: true }`; physically deletes an unclaimed held cart, or terminally marks a confirmed recovery as DISCARDED with its matching token |
| `GET` | `/subscriptions` | staff | member.read | SubscriptionRegisterQueryDto | 200 (phone omitted; price/currency require member.read + invoice.read in both home and sale branches) |
| `POST` | `/subscriptions` | staff | subscription.sell | SellSubscriptionDto | 201 |
| `GET` | `/subscriptions/{id}` | staff | member.finance.read | — | 200 |
| `POST` | `/subscriptions/{id}/freeze` | staff | subscription.freeze | FreezeDto | 200 |
| `POST` | `/subscriptions/{id}/unfreeze` | staff | subscription.freeze | — | 200 |
| `POST` | `/subscriptions/{id}/cancel` | staff | subscription.cancel | CancelDto | 200 |
| `GET` | `/members` | staff | member.read | — | 200 |
| `POST` | `/members` | staff | member.write | CreateMemberDto | 201 |
| `GET` | `/members/{id}` | staff | member.read (financial fields additionally require member.finance.read) | — | 200 |
| `PATCH` | `/members/{id}` | staff | member.write | UpdateMemberDto | 200 |
| `POST` | `/members/{id}/transfer` | staff | member.write | TransferMemberDto | 201 |
| `GET` | `/members/{id}/statement` | staff | member.finance.read | — | 200 |
| `GET` | `/leads` | staff | lead.manage | — | 200 |
| `POST` | `/leads` | staff | lead.manage | CreateLeadDto | 201 |
| `PATCH` | `/leads/{id}` | staff | lead.manage | UpdateLeadDto | 200 |
| `POST` | `/leads/{id}/follow-ups` | staff | lead.manage | FollowUpDto | 201 |
| `POST` | `/leads/{id}/convert` | staff | lead.manage, member.write | ConvertLeadDto | 201 |
| `GET` | `/cash-sessions` | staff | cash.session | — | 200 |
| `POST` | `/cash-sessions/open` | staff | cash.session | OpenCashSessionDto | 201 |
| `POST` | `/cash-sessions/{id}/close` | staff | cash.session | CloseCashSessionDto | 200 |
| `POST` | `/payments` | staff | payment.collect | CollectPaymentDto | 201 |
| `GET` | `/payments` | staff | payment.collect | — | 200 |
| `GET` | `/payments/{id}` | staff | payment.collect | — | 200 |
| `POST` | `/payments/{id}/allocations` | staff | payment.allocate | AllocatePaymentDto | 200 |
| `POST` | `/payments/{id}/refund` | staff | payment.refund | RefundDto | 201 |
| `POST` | `/payment-allocations/{id}/reverse` | staff | payment.allocate | — | 200 |
| `GET` | `/invoices` | staff | invoice.read | — | 200 |
| `GET` | `/invoices/{id}` | staff | invoice.read | — | 200 |
| `POST` | `/check-ins` | staff | checkin.record | CheckInDto | 201 |
| `GET` | `/check-ins` | staff | checkin.history.read | optional branchId/date/memberId; omitting branchId additionally requires organization-level `checkin.history.all_branches` and organization-wide `checkin.history.read` | 200 |
| `GET` | `/members/{id}/trainer-sessions` | staff | member.read | required branchId | 200 |
| `POST` | `/subscriptions/{id}/trainer-sessions` | staff | in the service: service.booking.complete, or service.booking.own for the subscription's trainer; `Idempotency-Key` | CompleteTrainerSessionDto | 201 |
| `POST` | `/trainer-sessions/{id}/reverse` | staff | service.reverse | ReverseTrainerSessionDto | 200 |
| `GET` | `/members/{id}/attendance-calendar` | staff | checkin.history.read | required branchId/from/to; max 93 branch-local days | 200 |
| `GET` | `/attendance/analytics/summary` | staff | attendance.analytics.read | required branchId/from/to; optional gender/method/result; filtered gender cohorts below five are suppressed | 200 |
| `GET` | `/attendance/analytics/by-gender` | staff | attendance.analytics.read | required branchId/from/to; current Member.gender; groups below five and complementary groups suppressed | 200 |
| `GET` | `/attendance/analytics/trends` | staff | attendance.analytics.read | required branchId/from/to; daily/weekly/monthly branch-local buckets | 200 |
| `GET` | `/attendance/analytics/period-comparison` | staff | attendance.analytics.read | required branchId/from/to/compareFrom/compareTo; returns absolute and percentage changes | 200 |
| `GET` | `/attendance/analytics/branches` | staff | attendance.analytics.all_branches (ORG) | required from/to; organization-level comparison | 200 |
| `GET` | `/attendance/analytics/export` | staff | attendance.analytics.read + attendance.report.export | required branchId/from/to/format (CSV/EXCEL/PDF); branch scope | 200 |
| `GET` | `/reports/summary` | staff | report.view | — | 200 |
| `GET` | `/reports/monthly` | staff | report.view | required month (YYYY-MM), optional branchId and salesView; subscription sales are omitted unless report.sales.own or report.sales.all is granted in the branch, and are grouped by seller when visible | 200 |
| `GET` | `/reports/expiring` | staff | report.view | — | 200 |
| `GET` | `/reports/debtors` | staff | report.view | — | 200 |
| `GET` | `/reports/trial-balance` | staff | report.view | — | 200 |
| `GET` | `/audit-logs` | staff | audit.read | — | 200 |
| `POST` | `/imports/members` | staff | import.run | ImportMembersDto | 200 |
| `GET` | `/outbox/dead-letters` | staff | branch.manage (OWNER only) | optional limit 1–100; returns event and consumer dead-letter metadata | 200 |
| `POST` | `/outbox/dead-letters/{eventId}/replay` | staff | branch.manage (OWNER only) | ReplayDeadLetterDto (optional consumerName targets an independent consumer delivery) | 200 |
| `GET` | `/outbox/workers` | staff | branch.manage (OWNER only) | optional limit 1–100 | 200 |

## 3. Authentication and authorization

### Authentication modes

- `public`: no bearer token required; includes login, refresh/logout, OTP request/verify and health probes.
- `staff`: `Authorization: Bearer <staff-access-token>`; the token must have the STAFF audience.
- `member`: `Authorization: Bearer <member-access-token>`; accepted only on `@MemberRoute()` endpoints and must have the MEMBER audience.

The global AuthGuard reloads user/member active state and staff assignments from PostgreSQL on every authenticated request. Disabling an account or removing an assignment therefore takes effect without waiting for token expiry. Permission checks use the fixed role-to-permission map in `src/common/permissions.ts`; branch scope is a separate authorization dimension.

### Current permissions

`branch.manage`, `staff.manage`, `member.read`, `member.write`, `lead.manage`, `plan.manage`, `subscription.sell`, `subscription.freeze`, `subscription.cancel`, `discount.apply`, `payment.collect`, `payment.refund`, `invoice.read`, `invoice.issue`, `credit_note.issue`, `payment.allocate`, `cash.session`, `checkin.record`, `report.view`, `import.run`, `audit.read`.

Important implementation facts:

- Permissions are fixed in code; there are no user-defined/custom roles in this release.
- OWNER has all permissions.
- BRANCH_MANAGER does not have `branch.manage` or `plan.manage`.
- RECEPTIONIST has the limited front-desk permissions defined in `ROLE_PERMISSIONS`.
- ACCOUNTANT has financial/report/audit permissions.
- TRAINER currently has `member.read` only.
- KIOSK currently has `checkin.record` only.
- `@RequirePermission` metadata is enforced by the global AuthGuard, not by the UI.
- An endpoint with no explicit permission decorator still requires staff authentication; it is not public.

### Branch scope

The `x-branch-scope` extension on each OpenAPI operation records the expected current scope. The core rule is that a requested branch must be within the authenticated staff member's assigned branch scope. OWNER or a global assignment has all-branch scope. Member statements are filtered to journal-entry branches visible to the caller (OWNER sees all). Subscription-linked payments must match the collecting branch currency and the subscription's sold branch must be within caller scope; if an invoice is also specified, it must be linked to that subscription. See `docs/SEC-001-BRANCH-SCOPE-AUDIT.md`.

## 4. Request and validation rules

The runtime uses the shared NestJS `ValidationPipe`:

- `transform: true`: DTO conversion such as numeric query parameters.
- `whitelist: true`: only DTO-declared fields are accepted.
- `forbidNonWhitelisted: true`: unknown fields cause HTTP 400 rather than being silently ignored.
- UUID, date, enum, length and decimal-string constraints are modeled in OpenAPI request schemas.
- Monetary amounts are sent as decimal strings matching `^\\d{1,10}(\\.\\d{1,2})?$`; never use JSON floating-point amounts.
- Date-only filters use `YYYY-MM-DD`; timestamps use ISO date-time strings.
- Check-in must provide exactly one of `memberId`, `memberNo` or `qrToken`; the service enforces this.
- CSV import accepts UTF-8 CSV text in JSON, with a DTO maximum of 5,000,000 characters; the Express JSON parser limit is 6 MB.

## 5. Idempotency

The following operations have `@Idempotent()` and require the `Idempotency-Key` header:

- `POST /subscriptions`
- `POST /enrollments` (MEM-ADD-001: member, subscription and payments in one transaction)
- `POST /payments`
- `POST /payments/{id}/allocations`
- `POST /payments/{id}/refund`
- `POST /payment-allocations/{id}/reverse`
- `POST /subscriptions/{id}/trainer-sessions` (TRN-SESS-01)

Key format: 8–100 characters from `A-Z a-z 0-9 _ -`.

- Same actor + key + route + request body: stored response is replayed; response header `Idempotent-Replay: true`.
- Same key with a different request: HTTP 422.
- Same key while the first request is still running: HTTP 409.
- Missing or malformed key: HTTP 400.
- A failed operation releases its idempotency claim so the caller can retry.

Do not assume idempotency on other write routes unless the controller explicitly uses `@Idempotent()`.

## 6. Rate limits and infrastructure behavior

- Default throttler: 300 requests per minute per client IP.
- Staff login: 5/minute/IP.
- Member OTP request: 5/minute/IP.
- Member OTP verify: 10/minute/IP.
- Staff/member refresh: 30/minute/IP.
- Health probes skip throttling.
- CORS credentials are disabled; allowed origins come from `CORS_ORIGINS` / legacy `FRONTEND_DOMAIN`.
- `GET /health/live` (and legacy `GET /health`) checks process liveness only.
- `GET /health/ready` checks PostgreSQL with a 2-second timeout and returns 503 when unavailable.

## 7. Error response contract

All API exceptions are returned as a request-correlated JSON envelope while preserving the legacy `statusCode`, `message` and `error` keys consumed by the current Admin UI.

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": ["field must be a UUID"],
  "error": "Bad Request",
  "timestamp": "2026-12-05T12:00:00.000Z",
  "path": "/members",
  "method": "POST",
  "requestId": "request-correlation-id",
  "details": ["field must be a UUID"]
}
```

- `code` is stable and machine-readable; clients should branch on it, not parse message text.
- `message` remains a string for domain/auth errors and an array for DTO validation errors.
- `details` is present for validation arrays.
- `requestId` matches the `X-Request-Id` response header and is safe to include in support reports.
- Internal 5xx messages are normalized to `Internal server error`; stack traces and internal exception details are not returned.
- Existing `message` compatibility is preserved for the current Admin console.

## 8. Pagination contract

High-volume list endpoints now share the response shape:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "pageSize": 50
}
```

- Query parameters: `page` (1-based, default 1, maximum 1,000,000) and `pageSize` (default 50, maximum 100).
- Stable default ordering is defined by each service; arbitrary client-supplied sort fields are intentionally not accepted.
- Paginated routes: `GET /members` (existing contract), `GET /leads`, `GET /payments`, `GET /invoices`, `GET /cash-sessions`, `GET /check-ins`, and `GET /audit-logs`, and `GET /subscriptions`.
- Every paginated query applies branch filters before counting and slicing. A page outside the result range returns an empty `items` array and the correct `total`.
- Smaller reference lists (branches, plans, staff assignments) and bounded report endpoints remain unpaginated for now; they have separate limits/consumers.

## 9. Known contract gaps — deliberately not invented

1. Dedicated response DTOs and exact response schemas are missing for most controllers. Current OpenAPI uses a broad `SuccessPayload` and marks this limitation in the spec.
2. There is no Swagger UI or runtime OpenAPI generation wired into NestJS yet. The checked-in JSON is verified against controller route/auth metadata in CI.
3. Error envelopes are now standardized and request-correlated. Endpoint-specific domain error codes remain a future refinement.
4. High-volume operational lists now share page/pageSize/total/items; small reference lists and bounded reports remain unpaginated. Client-controlled sort fields are intentionally unsupported.
5. API versioning policy is not established; current routes are not renamed without a compatibility decision.
6. `invoice.issue` and `credit_note.issue` permissions exist in the permission catalogue, but there is no standalone manual invoice-issue or credit-note-issue controller route. Subscription sale/cancellation create the current invoice/credit-note records through domain services.
7. Payment collection with `subscriptionId` requires the subscription currency to match the collecting branch and the sold-at branch to be within caller scope. If `invoiceId` is also supplied, it must belong to the same member/currency/subscription. If no invoiceId is supplied, the service targets only the linked subscription's invoice; it does not FIFO-allocate to another subscription. Cross-branch same-currency collection is permitted only when all involved branches are in caller scope; no FX conversion exists.
8. Member statement visibility is branch-scoped: OWNER sees all ledger lines; other staff see only journal-entry branches within their assigned scope.
9. Member QR currently has a 60-second validity contract, not the proposed 30-second target.
10. Production OTP delivery is disabled until an approved provider adapter is configured; the presence of OTP endpoints does not mean SMS/WhatsApp delivery is live.
11. `GET /reports/summary` groups membership revenue by `JournalEntry.currency` and collections by `Payment.currency`; `revenueByCurrency` and `collectionsByCurrency` are the authoritative currency-aware fields. Legacy scalar `revenue` and `collectionsNet` represent only the branch home currency. No FX conversion is performed.
12. The report summary success response now references `ReportSummaryResponse` with typed branch rows, currency maps and a nullable consolidated total. CI validates the response schema reference and key currency fields. Other routes still use the broad success schema until migrated separately.

## 9.1 Membership Policy registry contract

- `membership.policy.manage` is a new fixed permission held only by OWNER; no custom roles or non-OWNER review access are introduced.
- Organization-wide policies use `branchId = null`; branch-scoped policies require an existing branch and every read/write is checked against the authenticated staff scope.
- `POST /membership-policies` creates a DRAFT policy and immutable version 1. `POST /membership-policies/{id}/versions` creates a new immutable version only when `expectedCurrentVersion` matches the current version. `GET /membership-policies/{id}/versions` returns the complete immutable version history newest first.
- Schema version 1 is descriptive-only: title, summary, Arabic/English text, terms clauses and tags. Unknown keys, executable expressions and unsupported clause types are rejected.
- Policy versions cannot be updated or deleted at the database layer. Policy lifecycle enum values are reserved, but only DRAFT creation/versioning is exposed in this slice.
- No policy evaluation, approval, activation, subscription-sale, entitlement, check-in or financial behavior is connected in this slice.

## 10. Source-of-truth files

- `src/main.ts`, `src/app.setup.ts`, `src/app.module.ts`
- `src/auth/auth.guard.ts`, `src/auth/decorators.ts`, `src/auth/staff-scope.ts`
- `src/common/permissions.ts`, `src/common/idempotency.ts`
- Controllers and DTOs under `src/**`
- `src/domain.modules.ts`
- `prisma/schema.prisma`

## 11. Next API contract work

- Add response DTOs for high-value paths first: auth token pair, member search/profile/statement, subscription sale, payment collect/refund/allocation, invoice list/detail, check-in decision and reports.
- Add API contract tests for status codes, auth audience, permission and branch-scope failures, idempotency replay/conflict and validation errors.
- Add browser and E2E coverage for pagination boundaries and ensure every UI consumer uses the page envelope.
- Introduce runtime Swagger only after DTO response schemas and custom decorators are complete; do not publish inaccurate Swagger output.
- Resolve FIN-INV-003 and member-statement cross-branch policy before generating mobile clients.

## HR-02C — Employee contracts

| Method | Path | Authentication | Required permission(s) | Request DTO | Success |
|---|---|---|---|---|---|
| `GET` | `/hr/contracts` | staff | `hr.contracts.read` (ORG) | — | 200 |
| `POST` | `/hr/contracts` | staff | `hr.contracts.create` (ORG) | CreateEmployeeContractDto | 201 |
| `GET` | `/hr/contracts/{id}` | staff | `hr.contracts.read` (ORG) | — | 200 |
| `GET` | `/hr/contracts/{id}/history` | staff | `hr.contracts.read` (ORG) | — | 200 |
| `POST` | `/hr/contracts/{id}/versions` | staff | `hr.contracts.update` (ORG) | ContractVersionInputDto | 201 |
| `PATCH` | `/hr/contracts/{id}/versions/{versionId}` | staff | `hr.contracts.update` (ORG) | UpdateEmployeeContractVersionDto | 200 |
| `POST` | `/hr/contracts/{id}/versions/{versionId}/submit` | staff | `hr.contracts.submit` (ORG) | — | 201 |
| `POST` | `/hr/contracts/{id}/versions/{versionId}/approve` | staff | `hr.contracts.approve` (ORG) | — | 201 |
| `POST` | `/hr/contracts/{id}/terminate` | staff | `hr.contracts.terminate` (ORG) | TerminateEmployeeContractDto | 201 |

Compensation fields are omitted unless `hr.compensation.read` is held; compensation changes require `hr.compensation.manage`. Dates are ISO calendar dates (`YYYY-MM-DD`). Version history is immutable after approval. These endpoints do not calculate or pay payroll and do not write to Finance or LedgerService.
