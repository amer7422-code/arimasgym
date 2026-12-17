# HR-SCREENS-06 — Employee file, staff reports and trainer workspace

Staff module V2, phase 6 (spec V2 §9 and §12 row 6). Owner approval: design on 2026-12-17, "ابنِ بهذا التصميم".

These screens read what the earlier HR phases keep. The only new data is one row of switches. Owner rules that apply:
every part is linked to the rest of the app, and every part can be shown or hidden from Settings.

## What it adds

### Employee file — `#/hr/employees/<employee id>`, `GET /hr/employees/:id/file`
- **Overview:** current workplaces, start date, teams, login account and classifications.
- **Employment and transfers:** employment periods and workplaces, in the reader's branches only.
  - **Move to another branch:** `POST /hr/placements/transfer`. The current main workplace ends the day before the
    new one starts, and the new one opens, in one transaction. Nothing is deleted.
  - **End employment:** the existing `PATCH /hr/employment-periods/:id/close`. The login account stays.
- **Contract and salary:** contracts and their versions.
  - Amounts show only with `hr.compensation.read`.
  - A draft can be sent for approval, and a version waiting for approval can be approved, through the existing
    contract routes. Nobody approves their own contract.
- **Attendance:** the last 30 days with a summary, from the reader's branches.
- **Shifts:** the next 14 days.
- **Leave:** this year's balances and requests.
- **Payslips:** the last 12 approved or closed months. Never a month still being calculated or reviewed.
- **Change log:** audit entries for the profile, its login account, workplaces, periods and (with `hr.contracts.read`)
  contracts. Shows the action, who did it and when. Never the stored data.

Each tab is present only when its switch is on and the reader holds its permission together with
`hr.employee.read` in a branch of the employee. A hidden tab comes back as `{ hidden: true, data: null }`. A tab the
reader may not read comes back as `{ hidden: false, data: null }`.

Links: names on the attendance, leave and payroll pages and in the reports open the file. So does the staff list
("الملف الكامل") and the bell's contract card.

### Staff reports — `#/hr/reports`
Each report is for the branch in view and downloads as CSV.

| Report | Route | Needs |
|---|---|---|
| Headcount on the month's last day (login status, classifications, teams, joiners and leavers) | `GET /hr/reports/headcount` | `report.view` + `hr.employee.read` |
| Monthly attendance per person | `GET /hr/reports/attendance` | `report.view` + `hr.attendance.read` |
| Leave usage per person and type | `GET /hr/reports/leaves` | `report.view` + `hr.leaves.read` |
| Payroll cost per month (approved and closed months, branch currency only, never mixed) | `GET /hr/reports/payroll-cost` | `report.view` + `hr.payroll.read` |

### Trainer workspace — `#/hr/trainer`, `GET /hr/trainer/me`
- **Who:** a person with the TRAINER role or the trainer classification.
- **Shows:** their current members (active or frozen subscriptions where they are the trainer) with plan, branch, end
  date, sessions left, preferred time and the trainer note. It also shows how many end within 7 days, and their own
  shift, attendance and leave today.
- **Not shown:** phone numbers and payments. Trainers can already read members (`member.read`).

### Switches — Settings > Staff and access > "شاشات الموظفين"
- **Table:** `staff_screen_settings` (id 1). It has one switch per file tab, per report and for the trainer workspace,
  and all start on.
- **Who can change them:** holders of `hr.screens.manage` (organization level, owner by default).
- **Server side:** the server enforces them too. A report or the trainer workspace that is switched off is refused
  with 403.

### Bell
- **Alert:** new kind `contracts` (`contracts.approval_pending`), one card per contract version waiting for approval.
- **Who receives it:** organization-wide holders of `hr.contracts.approve` who also receive `notify.contracts`. Both
  are owner-only by default.
- **What it opens:** the employee's file.

## Permissions
- `hr.screens.manage` (ORG): changes the switches.
- `notify.contracts` (ORG): receives the contract alert.

Neither has defaults outside the owner. The other routes reuse existing permissions (see
`docs/RBAC-PERMISSION-MATRIX.md`).

## Migration
`20261218000000_hr_screens_06_staff_screens`:
- Creates `staff_screen_settings` with its single row.
- Adds two catalog rows.
- Extends the alert kind check with `contracts`.

No existing row changes. The rollback steps are in the migration header.

## Not in this phase
- Employee documents (needs a file storage design).
- Shift cost estimate, coverage targets, auto clock-out.
- ZKTeco import, commissions.
