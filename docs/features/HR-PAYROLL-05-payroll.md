# HR-PAYROLL-05 — Monthly payroll

Status: implemented in this PR, not merged. Owner approval 2026-12-17: "ابنِ الرواتب" for the design sent that day; both
open choices made settings ("اجعلة قايل للتخصيص"). Money: every amount is an exact decimal and every journal entry goes
through `LedgerService`; there is no second ledger or payment path.

## What it does

- **Who is paid.** Each month a branch pays the people whose primary placement is at that branch (the primary placement
  that starts last in the month decides). Each needs an approved contract version (HR-02C) with a monthly salary in the
  branch currency. Anyone else is listed as left out, with the reason: no approved salary, no amount, not monthly, or
  another currency (no currency conversion). From that list, someone with the contract permissions can add a monthly
  salary as a contract version and send it for approval; the contract rules decide who approves it.
- **Base pay.** A whole month pays the salary; when the salary changed during the month, each version pays its share of
  the month's days. Part of a month (joining, leaving, a contract ending) pays the day rate for each contract day, never
  more than the latest salary.
- **Day rate.** Salary ÷ 30 (default) or salary ÷ the month's days, from the payroll settings.
- **Automatic deductions** (each one a setting, both on by default): approved unpaid leave days (the paid mark of
  HR-LEAVES-04) and absences (an ended shift with no clock-in and no approved leave, at any branch), each at the day
  rate and only on contract days. Lateness is not deducted.
- **Manual lines.** Allowance, bonus, deduction, adjustment (an adjustment may be negative), each with a reason. A manual
  line is deleted with a reason; an automatic deduction is waived with a reason and stays waived on a new calculation.
- **Cycle.** CALCULATED → REVIEWED → APPROVED → CLOSED.
  - Calculate (`hr.payroll.calculate`): any time from the month's first day, again until review.
  - Review (`hr.payroll.review`): never by the person who last calculated or changed a line, never by someone with a
    payslip in the month. A reviewed month can be returned to calculation with a note.
  - Approve (`hr.payroll.approve`, organization level): after the month's last day; never by its calculator, by its
    reviewer unless the settings allow it, or by someone with a payslip in the month; refused while any payslip has more
    deductions than pay. Posts one entry: debit 5100 Salaries expense, credit 2100 Salaries payable.
  - Pay (`hr.payroll.disburse`): each payslip once, never one's own; cash, bank transfer or wallet. A transfer or wallet
    payment needs a reference number when the settings say so. Posts debit 2100, credit 1000, 1020 or 1030. The month
    closes when every payslip with something to pay is paid.
- **Frozen after approval.** Database triggers refuse any change to an approved month's lines, and any change to its
  payslips other than recording the payment once. A correction is an adjustment in a later month.
- **Cash from the drawer.** When the settings say cash salaries come out of the open drawer, a cash payment needs the
  paying branch's open cash session and is counted as cash out when the drawer is closed (expected cash = float + cash
  taken − cash refunded − cash salaries).
- **Staff.** "حضوري" shows the employee their own payslips of approved months while the settings allow it.
- **Bell.** Kind `payroll` (Roles group "الإشعارات والتنبيهات" › "الرواتب"): months waiting for review, approval, or
  payment, each opening the payroll page.

## Settings (Settings › Staff and access › Payroll, `hr.payroll.manage`)

| Setting | Default |
|---|---|
| Day rate | salary ÷ 30 |
| Cash salaries | outside the cash drawer |
| Deduct unpaid leave | on |
| Deduct absences | on |
| Staff see their payslips | on |
| Reference required for transfers and wallets | on |
| Reviewer may approve | off |

## Permissions

`hr.payroll.read`, `hr.payroll.calculate`, `hr.payroll.review`, `hr.payroll.disburse` (branch), `hr.payroll.approve`,
`hr.payroll.manage` (organization), `notify.payroll` (branch). Money and personal data: no defaults outside the owner;
the owner gives them in Roles.

## Data (migration `20261217235000_hr_payroll_05_payroll`)

`payroll_settings` (one row), `payroll_periods` (unique per branch and month), `payroll_slips` (unique per month and
employee; payment fields set once), `payroll_slip_lines`; ledger accounts 2100 and 5100. Rollback steps are in the
migration header.

## Not in this phase

Commissions, salary advances, fixed allowances and overtime pay (built later: COMM-01, ADV-01 and PAY-EXTRAS-01), lateness
deductions, tax and social insurance, bank
file export, hourly pay.
