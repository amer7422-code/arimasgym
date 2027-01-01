# ADV-01: salary advances from the same month's salary

Owner's choice (2027-01-01): «ابنِ سلفة الشهر», picked from three rule sets (instalments of a tenth of the salary, this month
only, both) and given for the code only, new tables included. Pushing, merging and applying the migration to production
each need their own yes.

## The rule

- **Part of this month's salary, before its end.** Up to 30% of the month's base pay over every advance of the month, one
  advance a month, on any day. All three are changed per branch in Settings. It starts **off** in every branch.
- **Taken whole from that same month's payslip.** Nothing is spread over later months and nothing is added to it.
- **Three steps by permission**: an employee asks for themselves, or a manager writes it for them; somebody else approves;
  then it is paid. What a holder of the approval writes for somebody else is approved at once. Nobody approves, pays or
  takes back their own.
- **Cash leaves the open drawer**, and the drawer expects that much less when it closes. A transfer or a wallet payment needs
  its reference, unless the branch switches that off. A card does not pay an advance.
- **An advance belongs to its month.** One that nobody paid by its end is asked for again. A month whose payroll is already
  reviewed takes no new one.
- **The employee can give it back** before it is on a payslip: into the drawer, by transfer or by wallet, with a reason.
- The limit is the whole base pay of the month by the payroll's own rules, so somebody who joined on the 20th has less.

## From an advance to the salary

- Calculating a payroll month puts the paid advances of each person on **one automatic line, «سلفة من الراتب»**.
- **It can wait for the next month**: taking the line off, with a reason, moves the advance to the next month's payslip. The
  employee still owes it.
- An advance paid after the calculation stops the review until the month is calculated again, so none is forgotten.
- Approving the month freezes the advances its payslips hold, in the database as well.

## Money

An advance is money the employee owes, not an expense. Every entry goes through LedgerService.

| Step | Debit | Credit |
|---|---|---|
| Paid (`SALARY_ADVANCE`) | 1110 staff advances | cash, bank or wallet |
| Given back (`SALARY_ADVANCE_RETURN`) | cash, bank or wallet | 1110 |
| Payroll approved (`PAYROLL_ACCRUAL`) | 5100, the whole pay | 2100, what is left to pay; 1110, the advances |

Account 1110 is new and changes only through advances: no manual journal can use it. The expense of a month is the same
with an advance as without one, and so is the staff cost report.

## The page (`#/advances`, beside Payroll)

- **«سلفتي»**: what this month still allows, asking, and where each of one's own stands. A short form of it is in «حضوري»
  once the branch switches advances on.
- **The branch**: what waits for approval, what waits to be paid, what was paid from this month's salary, and what the staff
  owe now; every advance with its steps; search by name, state and month.
- A manager without `hr.payroll.read` learns who cannot take one and why, never how much is left: that gives the salary away.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `advance.own`: ask for oneself and follow it | Owner, branch manager, receptionist, accountant, trainer |
| `advance.read`: every advance of the branch | Owner, branch manager |
| `advance.record`: write one for an employee | Owner, branch manager |
| `advance.approve`: approve or refuse, never one's own | Owner |
| `advance.pay`: pay, and take one back | Owner, branch manager |
| `advance.settings.manage`: what each branch allows | Owner |
| `notify.advances`: the bell | Owner, branch manager, receptionist, accountant, trainer |

- Settings > Staff > Salary advances, per branch: on or off, the percentage, how many a month, the first and last day, whether
  employees ask for themselves, and whether the reason and the reference are required.
- Settings > Staff > Customise the advances page: the two buttons and four parts of the page.

## Linked to the rest

- **Approvals center**: a request is approved, refused or withdrawn there as well.
- **Bell**: the employee hears that theirs was approved, refused or paid; whoever approves or pays hears how many wait. No
  amount is shown there.
- **Payroll**, **accounting** (the entry opens the page), the **drawer's closing**, the **activity log**, and the home pages a
  staff member can be given.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Data and API

- Migration `20270102020000_adv_01_salary_advances`: tables `salary_advance_settings` and `salary_advances`, the line kind
  `ADVANCE`, account 1110, seven permission rows and the bell's new kind. No existing row changes; the rollback is at the top
  of it. **If the club already added an account 1110 of its own, the migration stops and changes nothing**: look before merging.
- `GET /advances/me`, `POST /advances/me`, `GET /advances/options`, `GET /advances/people`, `GET /advances/settings`,
  `PUT /advances/settings`, `GET /advances`, `POST /advances`, `POST /advances/{id}/approve`, `/reject`, `/withdraw`, `/pay`,
  `/return`.
- Audit `ADVANCE_SETTINGS_UPDATED`, `ADVANCE_REQUESTED`, `ADVANCE_APPROVED`, `ADVANCE_REJECTED`, `ADVANCE_WITHDRAWN`,
  `ADVANCE_PAID`, `ADVANCE_RETURNED`.

## Limits

- **Labour law limits what an employer takes from a wage.** An explanation of the Egyptian law that was read for this (not the
  official text) says at most 10% of the wage toward repaying a loan. Whether that covers an advance on the same month's
  salary is a question for the club's accountant or lawyer before the percentage is set; Settings says so beside it.
- Only people with an approved monthly salary in the branch's currency can take one.
- A payslip whose deductions are more than its pay is not approved, as before. Let the advance wait for the next month.
- Somebody who leaves before their payslip still owes it: give it back by hand, or settle it outside the app.
- The drawer is not checked for enough cash; a shortage shows when it is closed, as for expenses.

## Not built

- Instalments over several months. Fixed allowances and overtime pay were built later: PAY-EXTRAS-01.

Tests: `src/advances/advances.rules.spec.ts`, `src/hr/payroll-math.spec.ts`, `test/advances.e2e-spec.ts`,
`AdvancesPage.test.tsx`. Verification pending: none of them was run before the first push.
