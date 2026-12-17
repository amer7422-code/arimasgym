# HR-RBAC-01 — Staff permission split and staff module V2 decisions

**Date:** 2026-12-17  
**Baseline:** `main @ b458855`  
**Status:** Phase 1 implemented in this PR; later phases are owner-approved direction only.

## 1. Context

The owner's "Users and staff module V2" specification (16 December 2026) was checked against `main`. Verified on main before this change:

- `EmployeeProfile`, `EmploymentPeriod`, `EmploymentPlacement` (HR-02A/B) and `EmployeeContract` with versions (HR-02C) already exist, with `hr.employee.*`, `hr.employment.manage`, `hr.contracts.*` and `hr.compensation.*` permissions (HR-02D) and the `/hr/employees`, `/hr/employment-periods`, `/hr/placements`, `/hr/contracts` routes. The V2 proposal of `CompensationTerm`, `staff.profile.*` / `staff.employment.*` codes and `/staff/:userId/profile` routes would duplicate them and is not adopted.
- The Outbox exists (EVT-002) and HR services already append events and audit records in the same transaction.
- `StaffAssignment.branchId = null` explicitly means every branch; only an owner gives or manages such an assignment.
- Every `/staff` route was guarded on its own, but all by the single `staff.manage` code.
- Not present: staff teams, shifts, staff attendance, leave, payroll, staff QR credentials. Member check-in is a separate module.

## 2. Owner decisions (17 December 2026)

1. **Branches:** keep the model on main — one primary placement per period, with concurrent secondary placements in other branches; system access stays on `StaffAssignment`.
2. **Payroll v1:** monthly salary with manual allowances and deductions. Hourly pay waits for staff attendance; commissions wait for a documented session record. Contract versions already store other compensation types for later.
3. **Attendance v1:** manual, staff-app and QR events, each with a `source`, so a ZKTeco K40 can be added later by import.
4. **Currency:** pay in the currency of the approved contract version, which must equal the paying branch's currency; no conversion. Branch currency stays fixed after creation, as today.
5. Keep the `hr.*` permission prefix and `/hr/*` routes for new HR work.

## 3. Phase 1 (this PR)

| Code | Level | Route | Also needs |
|---|---|---|---|
| `staff.read` | BRANCH | `GET /staff` | — |
| `staff.create` | BRANCH | `POST /staff` | `staff.manage`; checked in every branch given |
| `staff.update` | BRANCH | `PATCH /staff/:userId` | `staff.manage`; held in every branch of the target |
| `staff.password.reset` | BRANCH | `POST /staff/:userId/password` | `staff.manage`; same |
| `staff.status` | BRANCH | `POST /staff/:userId/disable`, `enable` | `staff.manage`; same |
| `staff.manage` | BRANCH | `PUT /staff/:userId/assignments` | unchanged |

- Defaults: OWNER and BRANCH_MANAGER, as for `staff.manage`. Kiosk never.
- The migration copies every existing `staff.manage` setting row to the five codes with the same value, so access on release equals access before it.
- Unchanged: owner protection, the all-branch rule, the "only grant what you hold" rule, 404 for refused staff records.
- Contracts: an approver cannot approve a version of their own contract (owner included).
- Frontend: the staff list needs `staff.read`; create, edit, password and status controls show only with their permission plus `staff.manage`.

## 4. Later phases (direction, not approved for implementation)

2. Add-staff wizard saving the login account and the employee profile in one operation; staff teams.
3. Staff attendance and shifts (separate from member check-in).
4. Leave.
5. Monthly payroll through `LedgerService` (money: separate owner approval).
6. Screens and reports.

## 5. Rollback

See the migration header: delete the five codes' setting rows, then the catalog rows, before deploying the previous release.
