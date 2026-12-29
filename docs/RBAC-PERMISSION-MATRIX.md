# RBAC Permission Matrix

> **Freshness notice — 29 December 2026:** The code remains the authority: `src/common/permissions.ts`, auth guards/decorators, role settings and service-level branch-scope checks. The system-role default matrix in §1 is regenerated from all 152 permission codes and the current `ROLE_PERMISSIONS` defaults on `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`; route scope, database overrides and resource-level checks remain separate and require route-by-route verification. Do not use this table alone to approve access changes; verify exact route × role × branch × resource behavior and negative tests. Security changes require owner approval.


**Version:** 1.1  
**Date:** 2026-12-15 (SEC-RBAC-01 PR 1)  
**Source of truth:** `src/common/permissions.ts`, `src/auth/auth.guard.ts`, controller decorators and service-level branch-scope checks.  
**Model:** one organization with multiple branches. The table below is the code default of each system role. Since SEC-RBAC-01 PR 1 the owner (or a holder of `role.manage` for all branches) can switch a permission on or off per role, organization-wide or per branch for BRANCH-level permissions, and create custom roles (§5). With no settings rows, access is exactly this table. Tenant isolation is not implemented.

## 1. Role-to-permission matrix — code defaults

**Source baseline:** `src/common/permissions.ts` on `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. This matrix is generated from the `PERMISSIONS` catalogue (152 codes) and `ROLE_PERMISSIONS` defaults. OWNER receives all 152 codes by default. The other five system roles show only their code defaults before database settings. This table does not include custom-role assignments or per-role/per-branch overrides.

| Permission code | OWNER | BRANCH_MANAGER | RECEPTIONIST | ACCOUNTANT | TRAINER | KIOSK |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `branch.manage` | ✓ | — | — | — | — | — |
| `staff.manage` | ✓ | ✓ | — | — | — | — |
| `member.read` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `member.finance.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `member.write` | ✓ | ✓ | ✓ | — | — | — |
| `lead.manage` | ✓ | ✓ | ✓ | — | — | — |
| `plan.manage` | ✓ | — | — | — | — | — |
| `membership.policy.manage` | ✓ | — | — | — | — | — |
| `subscription.sell` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.freeze` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.cancel` | ✓ | ✓ | — | — | — | — |
| `discount.apply` | ✓ | ✓ | — | — | — | — |
| `discount.unlimited` | ✓ | — | — | — | — | — |
| `member.identity.override` | ✓ | — | — | — | — | — |
| `member.identity.read` | ✓ | — | — | — | — | — |
| `member.contact.read` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.settings.manage` | ✓ | — | — | — | — | — |
| `member.followup.manage` | ✓ | ✓ | ✓ | — | — | — |
| `member.health.read` | ✓ | — | — | — | — | — |
| `member.health.write` | ✓ | — | — | — | — | — |
| `member.points.redeem` | ✓ | — | — | — | — | — |
| `member.points.adjust` | ✓ | — | — | — | — | — |
| `subscription.edit` | ✓ | ✓ | — | — | — | — |
| `subscription.seller.update` | ✓ | ✓ | — | — | — | — |
| `subscription.activation` | ✓ | ✓ | — | — | — | — |
| `subscription.freeze.backdate` | ✓ | — | — | — | — | — |
| `subscription.freeze.override` | ✓ | — | — | — | — | — |
| `subscription.transfer` | ✓ | — | — | — | — | — |
| `subscription.transfer.override` | ✓ | — | — | — | — | — |
| `subscription.transfer.approve_first` | ✓ | — | — | — | — | — |
| `subscription.transfer.approve` | ✓ | — | — | — | — | — |
| `subscription.change` | ✓ | — | — | — | — | — |
| `subscription.change.override` | ✓ | — | — | — | — | — |
| `subscription.cancel.override` | ✓ | — | — | — | — | — |
| `subscription.cancel.approve_first` | ✓ | — | — | — | — | — |
| `subscription.cancel.approve` | ✓ | — | — | — | — | — |
| `subscription.start.override` | ✓ | — | — | — | — | — |
| `lead.invite.override` | ✓ | — | — | — | — | — |
| `subscription.instalment.sell` | ✓ | — | — | — | — | — |
| `subscription.instalment.reschedule` | ✓ | — | — | — | — | — |
| `subscription.instalment.override` | ✓ | — | — | — | — | — |
| `subscription.expiring.manage` | ✓ | ✓ | ✓ | — | — | — |
| `payment.collect` | ✓ | ✓ | ✓ | ✓ | — | — |
| `payment.refund` | ✓ | ✓ | — | ✓ | — | — |
| `invoice.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `invoice.issue` | ✓ | ✓ | — | ✓ | — | — |
| `credit_note.issue` | ✓ | ✓ | — | ✓ | — | — |
| `payment.allocate` | ✓ | ✓ | — | ✓ | — | — |
| `cash.session` | ✓ | ✓ | ✓ | ✓ | — | — |
| `checkin.record` | ✓ | ✓ | ✓ | — | — | ✓ |
| `checkin.history.read` | ✓ | ✓ | ✓ | — | — | — |
| `checkin.history.all_branches` | ✓ | — | — | — | — | — |
| `attendance.analytics.read` | ✓ | — | — | — | — | — |
| `attendance.analytics.all_branches` | ✓ | — | — | — | — | — |
| `attendance.report.export` | ✓ | — | — | — | — | — |
| `report.view` | ✓ | ✓ | — | ✓ | — | — |
| `report.sales.own` | ✓ | — | — | — | — | — |
| `report.sales.all` | ✓ | — | — | — | — | — |
| `report.reasons.view` | ✓ | — | — | — | — | — |
| `import.run` | ✓ | ✓ | — | — | — | — |
| `audit.read` | ✓ | ✓ | — | ✓ | — | — |
| `product.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `product.create` | ✓ | ✓ | — | — | — | — |
| `product.update` | ✓ | ✓ | — | — | — | — |
| `product.delete` | ✓ | ✓ | — | — | — | — |
| `category.manage` | ✓ | ✓ | — | — | — | — |
| `unit.manage` | ✓ | — | — | — | — | — |
| `stock.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `stock.adjust` | ✓ | ✓ | — | — | — | — |
| `pos.sell` | ✓ | ✓ | ✓ | — | — | — |
| `pos.discount` | ✓ | ✓ | — | — | — | — |
| `pos.cancel` | ✓ | ✓ | — | — | — | — |
| `order.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `role.manage` | ✓ | — | — | — | — | — |
| `staff.assign.manager` | ✓ | — | — | — | — | — |
| `staff.assign.accountant` | ✓ | — | — | — | — | — |
| `staff.self.update` | ✓ | — | — | — | — | — |
| `staff.read` | ✓ | ✓ | — | — | — | — |
| `staff.create` | ✓ | ✓ | — | — | — | — |
| `staff.update` | ✓ | ✓ | — | — | — | — |
| `staff.password.reset` | ✓ | ✓ | — | — | — | — |
| `staff.status` | ✓ | ✓ | — | — | — | — |
| `whatsapp.template.manage` | ✓ | — | — | — | — | — |
| `whatsapp.settings.manage` | ✓ | — | — | — | — | — |
| `whatsapp.account.manage` | ✓ | — | — | — | — | — |
| `whatsapp.consent.manage` | ✓ | — | — | — | — | — |
| `whatsapp.message.manage` | ✓ | — | — | — | — | — |
| `settings.view` | ✓ | ✓ | — | — | — | — |
| `branding.manage` | ✓ | — | — | — | — | — |
| `hr.employee.read` | ✓ | — | — | — | — | — |
| `hr.employee.manage` | ✓ | — | — | — | — | — |
| `hr.employment.manage` | ✓ | — | — | — | — | — |
| `hr.teams.read` | ✓ | ✓ | — | — | — | — |
| `hr.teams.manage` | ✓ | ✓ | — | — | — | — |
| `hr.shifts.read` | ✓ | ✓ | — | — | — | — |
| `hr.shifts.manage` | ✓ | ✓ | — | — | — | — |
| `hr.attendance.read` | ✓ | ✓ | — | — | — | — |
| `hr.attendance.record` | ✓ | ✓ | — | — | — | — |
| `hr.attendance.correct` | ✓ | ✓ | — | — | — | — |
| `hr.attendance.scan` | ✓ | ✓ | ✓ | — | — | ✓ |
| `hr.leaves.read` | ✓ | ✓ | — | — | — | — |
| `hr.leaves.approve` | ✓ | ✓ | — | — | — | — |
| `hr.leaves.manage` | ✓ | — | — | — | — | — |
| `hr.payroll.read` | ✓ | — | — | — | — | — |
| `hr.payroll.calculate` | ✓ | — | — | — | — | — |
| `hr.payroll.review` | ✓ | — | — | — | — | — |
| `hr.payroll.disburse` | ✓ | — | — | — | — | — |
| `hr.payroll.approve` | ✓ | — | — | — | — | — |
| `hr.payroll.manage` | ✓ | — | — | — | — | — |
| `hr.screens.manage` | ✓ | — | — | — | — | — |
| `hr.contracts.read` | ✓ | — | — | — | — | — |
| `hr.contracts.create` | ✓ | — | — | — | — | — |
| `hr.contracts.update` | ✓ | — | — | — | — | — |
| `hr.contracts.submit` | ✓ | — | — | — | — | — |
| `hr.contracts.approve` | ✓ | — | — | — | — | — |
| `hr.contracts.terminate` | ✓ | — | — | — | — | — |
| `hr.compensation.read` | ✓ | — | — | — | — | — |
| `hr.compensation.manage` | ✓ | — | — | — | — | — |
| `notify.subscriptions` | ✓ | ✓ | ✓ | — | — | — |
| `notify.leads` | ✓ | ✓ | ✓ | — | — | — |
| `notify.cash` | ✓ | ✓ | ✓ | ✓ | — | — |
| `notify.whatsapp` | ✓ | — | — | — | — | — |
| `notify.attendance` | ✓ | ✓ | — | — | — | — |
| `notify.followups` | ✓ | ✓ | ✓ | — | — | — |
| `notify.stock` | ✓ | ✓ | ✓ | ✓ | — | — |
| `notify.leaves` | ✓ | ✓ | — | — | — | — |
| `notify.payroll` | ✓ | — | — | — | — | — |
| `notify.contracts` | ✓ | — | — | — | — | — |
| `notify.bookings` | ✓ | ✓ | ✓ | — | — | — |
| `service.read` | ✓ | ✓ | ✓ | — | — | — |
| `service.manage` | ✓ | ✓ | — | — | — | — |
| `service.redeem` | ✓ | ✓ | ✓ | — | — | — |
| `service.reverse` | ✓ | ✓ | — | — | — | — |
| `service.settings.manage` | ✓ | — | — | — | — | — |
| `service.booking.read` | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.own` | ✓ | — | — | — | ✓ | — |
| `service.booking.manage` | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.complete` | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.refund` | ✓ | ✓ | — | — | — | — |
| `service.sell` | ✓ | ✓ | ✓ | — | — | — |
| `expense.read` | ✓ | ✓ | — | ✓ | — | — |
| `expense.record` | ✓ | ✓ | — | ✓ | — | — |
| `expense.approve` | ✓ | — | — | — | — | — |
| `expense.reverse` | ✓ | — | — | — | — | — |
| `expense.settings.manage` | ✓ | — | — | — | — | — |
| `stock.cost.read` | ✓ | ✓ | — | ✓ | — | — |
| `stock.transfer` | ✓ | ✓ | — | — | — | — |
| `purchase.read` | ✓ | ✓ | — | ✓ | — | — |
| `purchase.record` | ✓ | ✓ | — | ✓ | — | — |
| `purchase.cancel` | ✓ | ✓ | — | — | — | — |
| `supplier.manage` | ✓ | ✓ | — | ✓ | — | — |
| `notify.expenses` | ✓ | — | — | — | — | — |

**Interpretation and authority:**
- `✓` means included in the code default for that system role; `—` means not included by default. It does not mean the permission can never be granted by an authorized setting.
- SEC-RBAC-01 role settings and custom roles are applied at request time by `src/auth/staff-loader.ts` and `AuthGuard`; settings are not cached. The database settings can override code defaults within their allowed organization/branch scope.
- `role.manage` is organization-level and OWNER-only by default. OWNER assignment is not grantable through ordinary role permissions.
- Route scope and resource-level rules are separate: a permission code alone does not establish branch access. Check `@RequirePermission`, route scope and service-level branch assertions.
- This table is the default-role matrix only; use §2–§5 for controller, scope, settings and verification rules.

## 2. Controller operation policy

> **Route metadata cross-reference:** the current OpenAPI artifact has 43 staff-authenticated operations with no explicit `x-required-permissions` value. This does not imply they are unprotected; some use self-ownership, class-level behavior, or service-level checks. The exact review queue is maintained in [API-CONTRACT-CATALOG §1.1](./API-CONTRACT-CATALOG.md). Do not duplicate that route list here; use this matrix for permission meaning/defaults and the API catalog for operation-level metadata.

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
| `GET /staff` | `staff.read` (HR-RBAC-01) |
| `POST /staff` | `staff.create` + `staff.manage`; `staff.create` is checked in every branch the new account is given |
| `PATCH /staff/:userId` (another account only) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `POST /staff/:userId/password` | `staff.password.reset` + `staff.manage`, both held in every branch of the target |
| `POST /staff/:userId/disable`, `enable` | `staff.status` + `staff.manage`, both held in every branch of the target |
| `GET`, `PUT /staff/:userId/notification-preferences` (another account only) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `PUT /staff/:userId/assignments` | `staff.manage` |
| `PATCH /staff/me` | `staff.self.update` only; identity comes from the authenticated token; name, phone, email, gender and home page only (classifications are refused) |
| `GET /staff/role-access` (HR-STAFF-02) | `staff.create` + `staff.manage`; a non-owner asks only about a branch where they hold both |
| `GET /staff/:userId/photo` (HR-STAFF-02) | `staff.read`, target visible in the caller's staff list |
| `PUT`, `DELETE /staff/:userId/photo` (HR-STAFF-02) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `PUT /staff/me/photo` (HR-STAFF-02) | `staff.self.update` |
| `GET /hr/teams` (HR-STAFF-02) | `hr.teams.read`, teams in the caller's branch scope |
| `POST /hr/teams`, `PATCH /hr/teams/:id`, `PUT /hr/teams/:id/members` (HR-STAFF-02) | `hr.teams.manage`, team branch in scope |
| `GET /hr/shift-templates`, `GET /hr/shifts`, `GET /hr/shifts/settings` (HR-SHIFTS-03) | `hr.shifts.read`, branch in scope |
| `POST /hr/shift-templates`, `PATCH`/`DELETE /hr/shift-templates/:id`, `POST /hr/shifts/assign`, `/clear`, `/rotation`, `PUT /hr/shifts/settings` (HR-SHIFTS-03) | `hr.shifts.manage`, branch in scope; planned people must work at the branch that day |
| `GET /hr/attendance`, `GET /hr/attendance/corrections` (HR-SHIFTS-03) | `hr.attendance.read`, branch in scope |
| `POST /hr/attendance/scan` (HR-SHIFTS-03, idempotent) | `hr.attendance.scan`, branch in scope, kiosk allowed; the code is signed and valid for 60 seconds |
| `POST /hr/attendance/events` (HR-SHIFTS-03, idempotent) | `hr.attendance.record`, branch in scope; never one's own record |
| `GET /hr/attendance/me`, `GET /hr/attendance/me/code` (HR-SHIFTS-03) | Staff authentication, own staff file only; refused for kiosk-only accounts |
| `POST /hr/attendance/corrections` (HR-SHIFTS-03) | Own record: staff authentication, waits for a decision. Someone else's: `hr.attendance.correct` (applied at once) or `hr.attendance.record` (waits) |
| `POST /hr/attendance/corrections/:id/approve`, `/reject` (HR-SHIFTS-03) | `hr.attendance.correct`; never about one's own record |
| `GET /hr/leave-types` (HR-LEAVES-04) | Staff authentication (the same types in every branch) |
| `POST /hr/leave-types`, `PATCH /hr/leave-types/:id`, `PUT /hr/leaves/allowances` (HR-LEAVES-04) | `hr.leaves.manage` at organization level |
| `GET /hr/leaves`, `GET /hr/leaves/balances` (HR-LEAVES-04) | `hr.leaves.read`, branch in scope |
| `GET /hr/leaves/me` (HR-LEAVES-04) | Staff authentication, own staff file only; refused for kiosk-only accounts |
| `POST /hr/leaves` (HR-LEAVES-04) | Own leave: staff authentication, waits for a decision. Someone else's: `hr.leaves.approve` at the branch, approved at once. The person must work at the branch on the first day |
| `POST /hr/leaves/:id/approve`, `/reject` (HR-LEAVES-04) | `hr.leaves.approve`, branch in scope; never one's own leave; a refusal needs a reason |
| `GET /hr/payroll/settings` (HR-PAYROLL-05) | Staff authentication (no amounts) |
| `PUT /hr/payroll/settings` (HR-PAYROLL-05) | `hr.payroll.manage` at organization level |
| `GET /hr/payroll/me` (HR-PAYROLL-05) | Staff authentication, own payslips of approved months only, and only while the settings let staff see them; refused for kiosk-only accounts |
| `GET /hr/payroll/periods`, `GET /hr/payroll/periods/:id` (HR-PAYROLL-05) | `hr.payroll.read`, branch in scope |
| `POST /hr/payroll/periods/calculate`, `/:id/lines`, `/:id/lines/:lineId/remove` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.calculate`, branch in scope; never one's own payslip; only before review |
| `POST /hr/payroll/periods/:id/review`, `/return` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.review`, branch in scope; review never by the calculator or by someone with a payslip in the month |
| `POST /hr/payroll/periods/:id/approve` (HR-PAYROLL-05) | `hr.payroll.approve` at organization level; never by the calculator, by the reviewer unless the settings allow it, or by someone with a payslip in the month; only after the month ends |
| `POST /hr/payroll/periods/:id/slips/:slipId/pay`, `/pay-all` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.disburse`, branch in scope; never one's own payslip; each payslip once |
| `GET /hr/screen-settings` (HR-SCREENS-06) | Staff authentication (switches only) |
| `PUT /hr/screen-settings` (HR-SCREENS-06) | `hr.screens.manage` at organization level |
| `GET /service-settings` (SRV-01) | Any staff account |
| `PUT /service-settings` (SRV-01) | `service.settings.manage` at organization level |
| `GET /service-categories`, `GET /services`, `GET /services/summary`, `GET /services/:id` (SRV-01) | `service.read`, branch in scope; a branch's list holds its own services and those for every branch |
| `POST /service-categories`, `PATCH /service-categories/:id` (SRV-01) | `service.manage` at organization level |
| `POST /services`, `PATCH /services/:id` (SRV-01) | `service.manage`; a service for every branch needs the OWNER, a branch service needs the permission at its branch. Refused while services are off |
| `PUT`, `DELETE /services/:id/branch-prices/:branchId` (SRV-01) | `service.manage`, OWNER only, services for every branch only |
| `GET /plans/:id/services` (SRV-01) | Any staff account, package visible in scope |
| `PUT /plans/:id/services` (SRV-01) | `plan.manage` with the package rules (OWNER for packages of every branch); a package for every branch includes only services for every branch |
| `GET /members/:id/service-balances` (SRV-01) | `service.read`, branch in scope, member's home branch in scope |
| `POST /subscriptions/:id/service-uses` (SRV-01) | `service.redeem`, branch in scope, idempotent; valid today, not frozen, covers the branch, entry sessions left (PKG-02 D8, D13) |
| `POST /service-uses/:id/reverse` (SRV-01) | `service.reverse` at the use's branch; once, with a reason |
| `GET /members/:id/trainer-sessions` (TRN-SESS-01) | `member.read`, branch in scope, member's home branch in scope |
| `POST /subscriptions/:id/trainer-sessions` (TRN-SESS-01) | Staff authentication, branch in scope, idempotent; in the service `service.booking.complete` at the branch with the member's home branch in scope, or `service.booking.own` when the caller is the subscription's trainer; only packages that deduct on completion |
| `POST /trainer-sessions/:id/reverse` (TRN-SESS-01) | `service.reverse` at the session's branch; once, with a reason |
| `GET /service-bookings`, `GET /service-bookings/:id`, `GET /service-bookings/counts` (SRV-02) | Staff authentication; in the service: `service.booking.read` at the branch sees all, `service.booking.own` sees only the caller's own bookings, anyone else 403 |
| `GET /service-bookings/availability`, `POST /service-bookings`, `POST /service-bookings/:id/confirm`, `POST /service-bookings/:id/payments` (SRV-02) | `service.booking.manage`, branch in scope; create and pay are idempotent; a discount also needs `discount.apply`; refused while services are off |
| `POST /service-bookings/:id/complete` (SRV-02) | Staff authentication; in the service `service.booking.complete` at the branch, or `service.booking.own` when the caller is the booking's specialist |
| `POST /service-bookings/:id/cancel` (SRV-02) | Staff authentication; in the service `service.booking.manage` for an unpaid booking, `service.booking.refund` once anything was paid |
| `GET /service-bookings/report` (SRV-03) | `report.view`, branch in scope; in the service also `service.booking.read`; at most three months |
| `POST /subscriptions/:id/freeze-days` (SRV-03) | `service.sell`, branch in scope, idempotent; services on, sale button shown; a discount needs the discount button and `discount.apply`; payments equal the total |
| `GET /services/:id/specialists`, `GET /services/:id/specialist-ids` (SRV-02) | `service.read`, branch in scope |
| `PUT /services/:id/specialists` (SRV-02) | `service.manage` with the service's own rules (OWNER for services of every branch) |
| `GET /members/:id/service-bookings` (SRV-02) | `service.booking.read`, branch in scope, member's home branch in scope |
| `GET /hr/employees/:id/file` (HR-SCREENS-06) | `hr.employee.read` in a branch of the employee (else 404). Each tab also needs its switch on and its own permission together with `hr.employee.read` in a branch of the employee: employment (only the reader's branches), contract (`hr.contracts.read` at organization level; amounts only with `hr.compensation.read`), attendance (`hr.attendance.read`), shifts (`hr.shifts.read`), leave (`hr.leaves.read`), payslips (`hr.payroll.read`, approved months only), change log (`audit.read`; contract entries only with `hr.contracts.read`) |
| `POST /hr/placements/transfer` (HR-SCREENS-06) | `hr.employment.manage` in both the old and the new branch; closes the current main workplace and opens the new one in one transaction |
| `GET /hr/reports/headcount`, `/attendance`, `/leaves`, `/payroll-cost` (HR-SCREENS-06) | `report.view` and, respectively, `hr.employee.read`, `hr.attendance.read`, `hr.leaves.read`, `hr.payroll.read`, branch in scope; refused while the report's switch is off |
| `GET /hr/trainer/me` (HR-SCREENS-06) | Staff authentication with the TRAINER role or the trainer classification; own members only (no phone numbers or payments); refused while the switch is off |
| `POST /hr/leaves/:id/cancel` (HR-LEAVES-04) | Own waiting request: staff authentication. Someone else's request or any approved leave: `hr.leaves.approve`, never one's own |
| `GET /dashboard-customization/access` | Staff authentication; effective access resolved from role settings and optional employee override |
| `GET/PUT/DELETE /dashboard-customization/settings` | `staff.manage` plus OWNER-only service check; every change is audited |
| `GET /plans` | Staff authentication; global + visible-branch plans only |
| `POST /plans`, `PATCH /plans/:id` | `plan.manage`, plus in the service (SEC-PLAN-01): organization-wide plans and access beyond the home branch are OWNER-only; any other caller manages only plans of a branch in their scope |
| `POST /subscriptions` | `subscription.sell` |
| `GET /subscriptions/:id` | `member.finance.read` |
| `POST /subscriptions/:id/freeze`, `unfreeze` | `subscription.freeze` |
| `POST /subscriptions/:id/cancel` | `subscription.cancel` |
| `GET /members`, `GET /members/:id` | `member.read` (financial fields additionally require `member.finance.read`) |
| `GET /members/:id/statement` | `member.finance.read` |
| `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer` | `member.write` |
| All `/membership-policies/*` operations, including capability settings and version history | `membership.policy.manage` (OWNER only) + branch scope for branch-specific settings |
| `GET /catalog/units`, `GET /catalog/categories`, `GET /catalog/products`, `GET /catalog/products/:id`, `GET /catalog/products/:id/images/:imageId` | `product.read` + branch scope of the branch or record |
| `POST/PATCH /catalog/units` | `unit.manage` (OWNER only); system units cannot change |
| `POST /catalog/categories`, `PATCH /catalog/categories/:id`, `POST /catalog/categories/:id/archive` | `category.manage` + branch scope |
| `POST /catalog/products` | `product.create` + branch scope |
| `PATCH /catalog/products/:id`, barcode add/retire, image add/reorder/remove | `product.update` + branch scope |
| `POST /catalog/products/:id/archive`, `POST /catalog/products/:id/restore` | `product.delete` + branch scope |
| `GET /inventory/low-stock`, `GET /inventory/products/:id/movements`; `stock` field and `stock=` filter on product lists | `stock.read` + branch scope |
| `POST /inventory/products/:id/opening`, `POST /inventory/products/:id/adjustments`, `PUT /inventory/products/:id/threshold` | `stock.adjust` + branch scope; balance never below zero |
| `GET /inventory/stock` | `stock.read` + branch scope; costs, values and totals only with `stock.cost.read` there |
| `GET /inventory/profit`, `GET /inventory/products/:id/cost` | `stock.cost.read` + branch scope |
| `PUT /inventory/products/:id/cost` | `stock.adjust` and `stock.cost.read` + branch scope |
| `POST /inventory/counts` | `stock.adjust` + branch scope; Idempotency-Key |
| `GET /suppliers` | `purchase.read`; the amounts cover only the caller's branches |
| `POST /suppliers`, `PATCH /suppliers/:id` | `supplier.manage` |
| `GET /purchases`, `GET /purchases/:id` | `purchase.read` + branch scope |
| `POST /purchases` | `purchase.read` and `purchase.record` + branch scope; Idempotency-Key |
| `POST /purchases/:id/payments` | `purchase.read`, `expense.read` and `expense.record` + branch scope; Idempotency-Key; above the branch's expense limit it waits for approval |
| `POST /purchases/:id/cancel` | `purchase.read` and `purchase.cancel` + branch scope; refused while a payment stands; Idempotency-Key |
| `GET /stock-transfers`, `GET /stock-transfers/branches`, `GET /stock-transfers/:id` | `stock.transfer`; the caller's branch is one of the two |
| `POST /stock-transfers` | `stock.transfer` in the sending branch; Idempotency-Key |
| `POST /stock-transfers/:id/receive` | `stock.transfer` in the receiving branch; Idempotency-Key |
| `POST /stock-transfers/:id/cancel` | `stock.transfer` in either branch, while it is on its way; Idempotency-Key |
| `POST /pos/sales` | `pos.sell` + branch scope; a discount also needs `pos.discount` in the branch; linking a member needs the member's home branch in scope; Idempotency-Key |
| `GET /pos/sales`, `GET /pos/sales/:id` | `order.read` + branch scope |
| `POST /pos/sales/:id/cancel` | `pos.cancel` + branch scope; Idempotency-Key. Point-of-sale payments are refused by the manual refund, allocation and allocation-reversal routes |
| All `/leads/*` operations except conversion | `lead.manage` |
| `POST /leads/:id/convert` | `lead.manage` and `member.write` |
| All `/cash-sessions/*` operations | `cash.session` |
| `GET /expenses`, `GET /expenses/options`, `GET /expenses/categories` | `expense.read` + branch scope |
| `POST /expenses` | `expense.read` and `expense.record` + branch scope; Idempotency-Key; above the branch's limit it waits unless the caller holds `expense.approve` there |
| `POST /expenses/:id/approve`, `reject` | `expense.approve` + branch scope; never the caller's own; Idempotency-Key to approve |
| `POST /expenses/:id/withdraw` | `expense.record` + branch scope; only the person who recorded it, while it waits |
| `POST /expenses/:id/reverse` | `expense.reverse` + branch scope; Idempotency-Key |
| `GET/PUT /expenses/settings`, `POST /expenses/categories`, `PATCH /expenses/categories/:id`, `GET /expenses/accounts` | `expense.settings.manage` (organization-level) |
| `POST /payments`, `GET /payments`, `GET /payments/:id` | `payment.collect` |
| `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | `payment.allocate` |
| `POST /payments/:id/refund` | `payment.refund` |
| All `/invoices/*` reads | `invoice.read` |
| `POST /check-ins` | `checkin.record` |
| `GET /check-ins` with `branchId` | `checkin.history.read` within the requested branch scope |
| `GET /check-ins` without `branchId` | `checkin.history.read` and `checkin.history.all_branches`, both held at organization level; returns all branches, including historical records for inactive branches |
| `GET /members/{id}/attendance-calendar` | `checkin.history.read` |
| `GET /attendance/analytics/summary`, `/by-gender`, `/trends`, `/period-comparison` | `attendance.analytics.read` (branch) |
| `GET /attendance/analytics/branches` | `attendance.analytics.all_branches` (ORG; no branch-only grants) |
| `GET /attendance/analytics/export` | `attendance.analytics.read` + `attendance.report.export` (both required; branch scope) |
| All `/reports/*` operations | `report.view` |
| `GET /audit-logs` | `audit.read` |
| `POST /imports/members` | `import.run` |
| All `/roles/*` operations (SEC-RBAC-01) | `role.manage` for all branches (organization level); the OWNER role and kiosk permissions outside the allow-list cannot be edited |
| `GET /outbox/dead-letters`, `POST /outbox/dead-letters/:eventId/replay` | `branch.manage` (OWNER only); listing omits event payloads, replay requires a controlled reason code and creates an audit row |
| `GET /outbox/workers` | `branch.manage` (OWNER only); bounded heartbeat metadata projection, no event payloads or member data |

The executable route-metadata test verifies that every registered controller handler is classified as public, member-audience, staff-auth-only (explicit allowlist), or permission-protected. A newly added handler cannot silently inherit an undocumented access policy.

## 3. Branch-scope policy

1. A staff user with an `OWNER` assignment or a branch-null assignment has all-branch base scope. Otherwise the base scope is the union of assigned branch IDs.
2. The global guard first requires every route permission to be held in at least one assignment, then narrows the request's branch scope to the branches where **all** route permissions are held (`narrowScopeToPermissions` in `src/auth/staff-scope.ts`). If no branch qualifies, the request is refused with 403. Every existing scope helper (`assertBranch`, `branchFilter`, `canAccessBranch`, `scopedBranchIds`) then works on the narrowed scope. A permission checked inside a service for a specific branch uses `hasPermission(staff, permission, branchId)` (for example `discount.apply` for the sale branch).
3. `GET /auth/me` returns `branchPermissions` (one entry per branch, `branchId: null` for every-branch grants); the staff console shows tabs and actions for the selected branch from it.
3. Named-branch writes use `assertBranch`; branch-owned list queries use `branchFilter` or a domain-specific equivalent before count/pagination.
4. Resource reads and mutations must verify the resource's branch and all linked resources (member home branch, subscription sold-at branch, invoice/payment branch) before exposing data or writing.
5. A manager's nested staff assignments are filtered to visible branches. Unfiltered plan lists include global plans and plans for visible branches only.
6. Member statements include only ledger rows whose journal-entry branch is visible to the caller. OWNER retains consolidated visibility. Running balances are recomputed over the visible rows and separately per currency.
7. Payment collection checks the selected collecting branch, member home branch, linked subscription branch, currency equality and optional invoice/member/subscription relationship before financial writes. No FX conversion is inferred.
8. Attendance may evaluate an out-of-home-branch member for an access decision only through the authorized check-in workflow; the response remains minimal and does not authorize general cross-branch profile access.
9. Member routes use the member JWT audience and derive member identity from the token. A caller-supplied member ID is not accepted as identity.
10. There is no PostgreSQL RLS in this release. Do not claim database-enforced branch isolation or add `tenant_id` to the operational core.

## 4. Verification and change control

- `test/permissions.spec.ts` locks the role matrix and ensures every registered controller route has an explicit access classification.
- `src/auth/staff-scope.spec.ts` and `test/permissions-per-branch.e2e-spec.ts` lock per-branch permission narrowing (reports, staff management, discounts, audit logs, `/auth/me`).
- `test/operations.e2e-spec.ts` and `test/auth.e2e-spec.ts` provide negative cross-branch, IDOR, role and token-audience coverage for concrete data workflows.
- Every new route must update this matrix, controller metadata tests, OpenAPI and the relevant branch-scope E2E case in the same change.
- This matrix documents current code; it does not substitute for service-level branch checks.
- `src/auth/permissions.spec.ts` also checks that every permission route declares a route scope (`branch`, `org` or `mixed`) that matches its permissions' levels; `src/auth/rbac-resolution.spec.ts`, `src/org/staff-rules.spec.ts` and `test/roles.e2e-spec.ts` lock the SEC-RBAC-01 rules.

## 5. Role settings and custom roles (SEC-RBAC-01)

1. **Levels.** Each permission has a level in `PERMISSION_LEVELS` and in the `permission_catalog` table, which the server checks at start-up. BRANCH permissions can be set per branch; ORG permissions (`branch.manage`, `unit.manage`, `role.manage`, `staff.assign.*`) are held only through an all-branch assignment; MIXED permissions (`plan.manage`, `membership.policy.manage`) act in a branch, and their organization-wide half needs an organization-level holding.
2. **Resolution.** For an assignment: OWNER holds everything; a branch setting, then the organization setting, then the code default (a custom role has no default: not granted). A kiosk never holds a permission outside `KIOSK_ALLOWED`.
3. **`all` scope** is given only through an organization-level grant that no branch setting removes; otherwise the guard builds an explicit list of branches.
4. **Staff rules.** Only an owner manages an owner, gives the owner role or gives an all-branch assignment, and the last owner cannot be removed. Giving or managing BRANCH_MANAGER or ACCOUNTANT needs `staff.assign.manager` / `staff.assign.accountant` (owner by default, as before). Other actors may give or manage only permissions they hold themselves in that branch. Refusals stay 404 on staff records, as before. A kiosk user holds no other assignment.
5. **Concurrency.** Role setting changes and staff assignment changes take one advisory lock and recompute the actor's permissions inside the transaction.
6. **History.** Every change is written to `role_permission_changes` (append-only) and audited.
7. **Groups and explanations.** `src/common/permission-info.ts` puts every permission in one of eight groups with an Arabic label and explanation; `GET /roles/permissions` returns them in screen order. Its `Record<Permission, …>` type means a new permission cannot be added without a group and an explanation, and the route-policy test means a new route cannot be added without a documented permission, so every future function is customizable and explained by construction.

| `PUT/DELETE /plans/:id/branch-prices/:branchId` (F-53) | `plan.manage` + branch in scope + OWNER (branch prices belong to organization-wide plans; SEC-PLAN-01) |

## HR-02C — Employee contracts and compensation

All eight permissions below are ORG-level and OWNER-only by default. They may be explicitly granted through the existing organization-level RBAC settings; branch-level assignments cannot satisfy them. Compensation access is separate from general contract access.

| Permission | OWNER default | Other system roles |
|---|:---:|:---:|
| `hr.contracts.read` | ✓ | — |
| `hr.contracts.create` | ✓ | — |
| `hr.contracts.update` | ✓ | — |
| `hr.contracts.submit` | ✓ | — |
| `hr.contracts.approve` | ✓ | — |
| `hr.contracts.terminate` | ✓ | — |
| `hr.compensation.read` | ✓ | — |
| `hr.compensation.manage` | ✓ | — |

The API omits compensation fields unless `hr.compensation.read` is held. Supplying or changing compensation requires `hr.compensation.manage`. Approving a version that contains compensation also requires compensation-read access.

## HR-RBAC-01 — Staff permission split (owner approval 2026-12-17)

- `staff.manage` is split by action. `staff.read` lists staff on its own; `staff.create`, `staff.update`, `staff.password.reset` and `staff.status` are switches on top of `staff.manage`, which keeps assignments and the right to give the RECEPTIONIST, TRAINER and KIOSK base roles.
- All five are BRANCH level and never held by the kiosk. Code defaults give them to OWNER and BRANCH_MANAGER, the same roles as `staff.manage`.
- Migration `20261217150000_hr_rbac_01_staff_permission_split` copies every existing `staff.manage` setting row (system or custom role, organization or branch) to the five codes with the same value, so no role gains or loses access on release.
- The service checks the action permission in every branch of the target account (refused as 404, like other staff refusals); owner protection, the all-branch rule and the subset rule are unchanged.
- HR contracts: nobody approves a contract version of their own employee profile, the owner included (in addition to the existing submitter rule).

## HR-STAFF-02 — Add-staff screen and teams (owner approval 2026-12-17)

- `POST /staff` can also save gender, classifications, the default home page, a photo, the HR profile (title, start date) and a team, in one transaction. The HR part needs `hr.employee.manage` in the employee's main branch, and the team part needs `hr.teams.manage` in the team's branch; if either is refused, nothing is saved. A kiosk account cannot be added to HR.
- Classifications (trainer, sales, admin, team lead, other) grant no permission. They decide the lists a person appears in: a trainer classification makes the person a trainer at their branches (enrollment trainer list and the subscription trainer check), sales staff come first in the seller list, and only staff classified as team lead can lead a team. Removing the team-lead classification removes the lead from their teams. Only whoever manages the account changes classifications.
- `hr.teams.read` and `hr.teams.manage` are BRANCH level, never the kiosk, and default to OWNER and BRANCH_MANAGER. Members of a team must work at the team's branch.

## NOTIF-RBAC-01 — Alert receive permissions (owner request 2026-12-17)

- New Roles group "الإشعارات والتنبيهات" with `notify.subscriptions`, `notify.leads`, `notify.cash` (BRANCH) and `notify.whatsapp` (ORG). They only decide which alerts reach the bell; none grants using a feature or approving a request.
- An alert shows in a branch only when the reader holds both its receive permission and the permission of the screen it opens there. The WhatsApp alert needs both at organization level.
- Code defaults follow the screen permission, and migration `20261217180000_notif_rbac_01_receive_permissions` copies every existing setting row of each screen permission to its receive code, so nobody's bell changes on release.
- Per-employee exceptions (`staff_notification_preferences`), set from the staff edit page, replace the receive permission for that employee in every branch (ON or OFF). An exception never replaces the screen permission. Changing one needs `staff.update` + `staff.manage` in every branch of the employee, is refused for one's own account, and is written to the audit log.

## HR-SHIFTS-03 — Shifts and staff attendance (owner approval 2026-12-17)

- Six BRANCH-level codes: `hr.shifts.read`, `hr.shifts.manage`, `hr.attendance.read`, `hr.attendance.record`, `hr.attendance.correct` and `hr.attendance.scan`. All default to OWNER and BRANCH_MANAGER; `hr.attendance.scan` also to RECEPTIONIST and KIOSK, and it is the kiosk's second allowed code (with `checkin.record`).
- `notify.attendance` joins the Roles group "الإشعارات والتنبيهات" (BRANCH; default OWNER and BRANCH_MANAGER). It shows the day's late clock-ins and pending corrections, only together with `hr.attendance.read`. Per-employee exceptions accept the new kind `attendance`.
- Clock-ins come from a staff member's own code, signed by the server and valid for 60 seconds, scanned at the club (reception or kiosk), or from a manager at the moment it happens. There is no clock-in from a phone away from the club. Anything in the past is a correction.
- Nobody records or decides about their own attendance. A correction of one's own record, or one asked by a holder of `hr.attendance.record` only, waits for a decision by a holder of `hr.attendance.correct`.

## HR-LEAVES-04 — Staff leave (owner approval 2026-12-17)

- Two BRANCH-level codes, `hr.leaves.read` and `hr.leaves.approve` (default OWNER and BRANCH_MANAGER), and one ORG-level code, `hr.leaves.manage` (OWNER only), for leave types and each employee's own days a year.
- `notify.leaves` joins the Roles group "الإشعارات والتنبيهات" (BRANCH; default OWNER and BRANCH_MANAGER). It shows the leave requests waiting at a branch, only together with `hr.leaves.read`. Per-employee exceptions accept the new kind `leaves`.
- Nobody decides or cancels their own approved leave. An employee may withdraw their own request while it waits.

## NOTIF-HUB-01 — Notification centre linked to the app (owner request 2026-12-17)

- Every feature's alerts come from one source file under `src/notifications/sources/`, listed in `sources/index.ts`. A source names its receive kind and the screen permission of the page its cards open; an organization-wide source needs both at organization level.
- New kinds: `notify.followups` (member follow-ups due) and `notify.stock` (low or out of stock), BRANCH level, defaults following `member.followup.manage` and `stock.read`; migration `20261217210000_notif_hub_01_feature_alerts` copies their setting rows. Failed WhatsApp messages join `notify.whatsapp` with `whatsapp.message.manage`.
- `notification-sources.spec.ts` fails the build when a kind has no switch in the alerts group, a switch has no source, a source opens no real screen, or a system role's default switch differs from whether it can open a screen of that kind. So every future feature with alerts appears in Roles by itself.

## SRV-01 — Services and services included in packages (owner approval 2026-12-17)

- New Roles group "الخدمات والحجوزات". `service.read`, `service.redeem` and `service.reverse` are BRANCH level; `service.manage` is MIXED like `plan.manage`; `service.settings.manage` is ORG level.
- Defaults (owner's "اعتمد التوصيات", PKG-02 D7 and D9): the OWNER everything; BRANCH_MANAGER reads, manages their own branch's services, records and reverses uses; RECEPTIONIST reads and records uses. No setting rows are added.
- Services are off until the owner turns them on in Settings. While off, setting services up and recording uses are refused; reading, and reversing a wrong use, still work, and no balance is lost.

## SRV-02 — Service bookings (owner approval 2026-12-17)

- Five BRANCH-level permissions in the Roles group "الخدمات والحجوزات": `service.booking.read`, `.own`, `.manage`, `.complete`, `.refund`.
- Defaults (owner's "اعتمد التوصيات", recommendation 6): the OWNER and BRANCH_MANAGER everything; RECEPTIONIST reads, books, cancels unpaid bookings and completes; TRAINER sees and completes only their own bookings. Cancelling a paid booking (credit note and refund) is the manager's (recommendation 3).
- The migration adds the five codes to `permission_catalog`; no role setting rows are added, so the defaults above apply until the owner changes them in Roles.

## SRV-03 — Services linked to the app (owner approval 2026-12-17)

- `service.sell` (BRANCH, Roles group "الخدمات والحجوزات"): sell a freeze-days service on its own. Default for the OWNER, BRANCH_MANAGER and RECEPTIONIST (recommendation 6: reception sells and redeems). A discount still needs `discount.apply`.
- `notify.bookings` (BRANCH, Roles group "الإشعارات والتنبيهات"): app bookings waiting and bookings not marked. Default where the role holds `service.booking.read` (OWNER, BRANCH_MANAGER, RECEPTIONIST).
- The bookings report uses the existing `report.view` and also needs `service.booking.read`.
- The migration adds both codes to `permission_catalog`; no role setting rows are added.

## SRV-04 — Booking services in the member app (owner approval 2026-12-17)

- No new staff permission. The six `/member/services` and `/member/service-bookings` routes take the member token only and act on that member; staff tokens are refused (401).
- Confirming an app booking stays `service.booking.manage`; the payment taken with it is checked like any booking payment.


## Unified Attendance Center — cross-branch history (owner approval 2026-12-19)

- The existing Roles group is renamed from “الحضور” to “سجل الحضور”; it is extended in place, never duplicated.
- `checkin.history.read` remains the independent BRANCH-level read permission. `checkin.record` remains separate and grants no history access.
- `checkin.history.all_branches` is an ORG-level permission, not granted by default to any non-owner role and never kiosk-allowed. It must be explicitly granted through the existing organization-level role settings.
- A cross-branch request (GET /check-ins without `branchId`) requires both `checkin.history.all_branches` and `checkin.history.read` at organization level. A branch-level assignment or branch override cannot widen the query.
- Branch-specific requests continue to call `assertBranch`; all-branch results include branch identity and use each branch's timezone when filtering a local calendar day.
