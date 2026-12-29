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

## 1.1 Staff operations without explicit permission metadata — review queue

Static audit of the exact OpenAPI artifact `396e7d0f323c5b2208ec2f70ba45610278cf0ac6` found 407 staff-authenticated operations; **43 have an empty `x-required-permissions` array**. The same artifact references 109 distinct permission codes, while `src/common/permissions.ts` defines 152 codes. This is a documentation/authorization-traceability finding, **not proof that these routes are unprotected**: several are self-service, user-owned, or may enforce role/resource checks in their service.

Every row below needs an explicit classification: (a) authenticated self-owned action, (b) organization-level/read-only action, (c) service-enforced permission or branch/resource check, or (d) missing route permission metadata. Do not add permissions mechanically; inspect the controller and service and preserve owner-approved policy.

| Method | Path | Operation ID | Declared scope note |
|---|---|---|---|
| `POST` | `/auth/password` | `post_auth_password` | Scope note present |
| `GET` | `/auth/me` | `get_auth_me` | Scope note present |
| `GET` | `/branches` | `get_branches` | Scope note present |
| `GET` | `/plans` | `get_plans` | Scope note present |
| `GET` | `/dashboard-cards` | `get_dashboard_cards` | Scope note present |
| `GET` | `/branches/{id}/schedule` | `get_branches_id_schedule` | Scope note present |
| `GET` | `/dashboard-customization/access` | `get_dashboard_customization_access` | No scope extension |
| `POST` | `/pos/sales/attempts/{key}/resolve` | `post_pos_sale_attempt_resolve` | No scope extension |
| `GET` | `/counter-customization/{page}` | `get_counter_customization_page` | Scope note present |
| `PUT` | `/counter-customization` | `put_counter_customization` | No scope extension |
| `GET` | `/settings/branding` | `get_settings_branding` | Scope note present |
| `GET` | `/notifications` | `get_notifications` | Scope note present |
| `POST` | `/notifications/read` | `post_notifications_read` | Scope note present |
| `POST` | `/notifications/read-all` | `post_notifications_read_all` | Scope note present |
| `GET` | `/hr/attendance/me/code` | `getMyStaffAttendanceCode` | No scope extension |
| `GET` | `/hr/attendance/me` | `getMyStaffAttendance` | No scope extension |
| `POST` | `/hr/attendance/corrections` | `createStaffAttendanceCorrection` | No scope extension |
| `GET` | `/hr/leave-types` | `listHrLeaveTypes` | No scope extension |
| `POST` | `/hr/leaves` | `createHrLeaveRequest` | No scope extension |
| `GET` | `/hr/leaves/me` | `getMyHrLeaves` | No scope extension |
| `POST` | `/hr/leaves/{id}/cancel` | `cancelHrLeaveRequest` | No scope extension |
| `GET` | `/hr/payroll/settings` | `getHrPayrollSettings` | No scope extension |
| `GET` | `/hr/payroll/me` | `getMyHrPayslips` | No scope extension |
| `GET` | `/hr/screen-settings` | `getHrScreenSettings` | No scope extension |
| `GET` | `/hr/trainer/me` | `getHrTrainerWorkspace` | No scope extension |
| `GET` | `/service-settings` | `getServiceSettings` | No scope extension |
| `GET` | `/plans/{id}/services` | `listPlanServices` | No scope extension |
| `POST` | `/subscriptions/{id}/trainer-sessions` | `completeTrainerSession` | No scope extension |
| `GET` | `/service-bookings` | `listServiceBookings` | No scope extension |
| `GET` | `/service-bookings/counts` | `serviceBookingCounts` | No scope extension |
| `GET` | `/service-bookings/{id}` | `getServiceBooking` | No scope extension |
| `POST` | `/service-bookings/{id}/complete` | `completeServiceBooking` | No scope extension |
| `POST` | `/service-bookings/{id}/cancel` | `cancelServiceBooking` | No scope extension |
| `GET` | `/screen-layouts` | `listScreenLayouts` | No scope extension |
| `PUT` | `/screen-layouts/{screen}` | `updateScreenLayout` | No scope extension |
| `POST` | `/subscriptions/transfer-requests/{requestId}/approve` | `post_subscriptions_transfer_requests_requestId_approve` | No scope extension |
| `POST` | `/subscriptions/transfer-requests/{requestId}/reject` | `post_subscriptions_transfer_requests_requestId_reject` | No scope extension |
| `POST` | `/subscriptions/transfer-requests/{requestId}/cancel` | `post_subscriptions_transfer_requests_requestId_cancel` | No scope extension |
| `POST` | `/subscriptions/cancel-requests/{requestId}/approve` | `post_subscriptions_cancel_requests_requestId_approve` | No scope extension |
| `POST` | `/subscriptions/cancel-requests/{requestId}/reject` | `post_subscriptions_cancel_requests_requestId_reject` | No scope extension |
| `POST` | `/subscriptions/cancel-requests/{requestId}/withdraw` | `post_subscriptions_cancel_requests_requestId_withdraw` | No scope extension |
| `GET` | `/approvals` | `get_approvals` | Scope note present |
| `GET` | `/financial-reasons` | `get_financial_reasons` | No scope extension |

**Additional scope metadata note:** 199 of the 407 staff operations do not carry an `x-branch-scope` extension. This count is not itself a defect because some operations are self-owned or organization-wide; each operation should have an explicit documented reason or a scope extension where appropriate. The 43 permission-metadata rows and scope-extension rows are the next route-by-route security traceability task.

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
