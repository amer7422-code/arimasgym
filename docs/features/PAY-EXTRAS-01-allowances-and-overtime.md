# PAY-EXTRAS-01: fixed allowances, and overtime a manager approves

Owner's choice (2027-01-01): «ابنِ الإضافي بموافقة», picked from three overtime rules (with a manager's approval, automatic, a
fixed amount per hour) together with the one rule shown for fixed allowances. Given for the code only, new tables included.
Pushing, merging and applying the migration to production each need their own yes.

## Fixed allowances

- **A name and an amount every month** beside the salary: transport, housing, a phone.
- **One person writes it and another approves it.** Nobody writes, approves or stops their own, and whoever wrote one never
  approves it, the owner included.
- It starts this month or up to 12 months ahead, with a last month or without one.
- **An approved amount never changes.** It is stopped after a month and another is written, so each payslip keeps what it paid.
  The earliest stop is the end of last month. One stopped before it starts is never paid.
- Calculating a payroll month puts each one on the payslip as **its own line, in its own name**. Somebody paid for part of a
  month gets that part, by the payroll's own day rule.

## Overtime

- **The attendance counts it, nobody types it in**: from the end of a shift to the last clock-out, only for shifts whose
  template says that overtime counts, and only from 30 minutes on (a setting). A wrong clock-out is corrected in the
  attendance, and the overtime follows.
- **Only what a manager approved is paid**: the whole time, or less of it counted from the end of the shift. A refusal has a
  reason. Nobody decides their own.
- **The pay of an hour** is the month's salary over the payroll's days (30 by default) and the hours of a working day (8).
  The fixed allowances count in it unless the branch switches that off.
- **Added to the hour**: 35% by day and 70% by night. The night runs from 19:00 to 07:00 on the branch's clock. All of it is
  changed per branch in Settings. A decision keeps the percentages of its day, so a later change leaves it alone.
- The approved days of a month are **one line, «عمل إضافي»**, on that month's payslip. What is approved after the month is
  closed joins the next payslip.
- A decision can be taken back until the payroll that pays it is reviewed.

Example: a salary of 3,000.00 with an allowance of 300.00 makes an hour worth 13.75. One hour by day and one by night come to
13.75 × 1.35 + 13.75 × 1.70 = 41.94.

## On the payslip

- Both are ordinary payslip lines. The ledger entry and the payment of a month do not change, and nothing else posts money.
- An allowance or a decision that changes after the calculation stops the review until the month is calculated again.
- A line can be taken off a payslip with a reason, as before. Overtime taken off stays held by that month and is **not** paid
  with the next one. To pay it later: take the decision back, calculate the month again, and approve the day once it is reviewed.
- Approving the month freezes the overtime its payslips hold, in the database as well.
- Switching overtime off hides new days; what was approved before is still paid. Switching allowances off takes them off the
  months that are not approved yet, when they are calculated again.

## The page (`#/hr/pay-extras`, beside Payroll)

- **«إضافيّ وبدلاتي»**: one's own days of a month and where each stands, and one's fixed allowances. A short form of it is in
  «حضوري» when there is something to say.
- **Overtime**: a month at the branch: what waits, what was approved, what was refused, with approve, reject and take back. It
  says when last month still has days waiting, and when a decided day's attendance changed since.
- **Fixed allowances**: every one with its months and its steps; search by name and by state; what they come to this month.
- What overtime is worth shows only to a reader of payroll: it gives the salary away.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `overtime.own`: one's own overtime and allowances | Owner, branch manager, receptionist, accountant, trainer |
| `overtime.approve`: see the branch's overtime and decide it, never one's own | Owner, branch manager |
| `allowance.record`: write a fixed allowance for an employee | Owner, branch manager |
| `allowance.approve`: approve, refuse and stop one | Owner |
| `pay.extras.manage`: what each branch allows | Owner |
| `notify.overtime`: the bell | Owner, branch manager, receptionist, accountant, trainer |

With these defaults only the owner approves allowances, so **one that the owner writes waits for somebody else who was given
`allowance.approve`**. The manager writes, the owner approves.

- Settings > Staff > Allowances and overtime, per branch: each of the two on or off, the percentages, the night, the shortest
  time, the hours of a day, and whether allowances count in the hour. **Both start off in every branch.**
- Settings > Staff > Customise the allowances and overtime page: the button and six parts of the page.

## Linked to the rest

- **Attendance and shifts**: the minutes, and the template's switch. **Payroll** and **my payslips**: the lines.
- **Approvals center**: waiting overtime of this month and last month, and waiting allowances, are decided there as well.
- **Bell**: the employee hears that days were decided; whoever approves hears how many wait. No amount is shown there.
- The **activity log**, and the home pages a staff member can be given.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Data and API

- Migration `20270102030000_pay_extras_01_allowances_overtime`: tables `pay_extra_settings`, `employee_allowances` and
  `overtime_approvals`, `payroll_slip_lines.allowance_id`, the line kind `OVERTIME`, six permission rows and the bell's new
  kind. No existing row changes; the rollback is at the top of it.
- A day that waits has no row: it is read from the attendance each time, so its id in the approvals center is the shift's.
- `GET /overtime/me`, `GET /overtime/settings`, `PUT /overtime/settings`, `GET /overtime`,
  `POST /overtime/shifts/{shiftId}/approve`, `/reject`, `POST /overtime/{id}/undo`; `GET /allowances`, `POST /allowances`,
  `GET /allowances/people`, `POST /allowances/{id}/approve`, `/reject`, `/withdraw`, `/stop`.
- Audit `PAY_EXTRA_SETTINGS_UPDATED`, `OVERTIME_APPROVED`, `OVERTIME_REJECTED`, `OVERTIME_DECISION_UNDONE`,
  `ALLOWANCE_REQUESTED`, `ALLOWANCE_APPROVED`, `ALLOWANCE_REJECTED`, `ALLOWANCE_WITHDRAWN`, `ALLOWANCE_STOPPED`.

## Limits

- **The percentages come from explanations of the Egyptian labour law, not from its official text**, and are the least it
  asks for. The club's accountant or lawyer confirms them before overtime is switched on; Settings says so beside them.
- **Work on the weekly rest day and on holidays has rules of its own that are not here.** Overtime on such a day is counted
  like any other day's. Ask the accountant, then it can be added.
- The law also limits how long somebody may work in a day. Nothing here stops a longer one from being approved.
- Time before a shift, a day without a planned shift and a missing clock-out count nothing.
- Only people with an approved monthly salary in the branch's currency can have an allowance. Overtime of somebody whom no
  branch pays a monthly salary is listed and can be approved, but no payslip takes it.
- Overtime worked at another branch is paid by the branch that pays the salary.

## Not built

- Overtime for the rest day and holidays, time off in place of pay, and a monthly limit of hours.

Tests: `src/pay-extras/pay-extras.rules.spec.ts`, `src/hr/payroll-math.spec.ts`, `test/pay-extras.e2e-spec.ts`,
`PayExtrasPage.test.tsx`. Verification pending: none of them was run before the first push.
