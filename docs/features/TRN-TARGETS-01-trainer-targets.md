# TRN-TARGETS-01: trainers' monthly targets, with a bonus

Owner's choice (2027-01-01): «ابنِ الهدف مع مكافأة», picked from three rule sets (sessions only, sessions with renewals, the
same with a bonus) and given for the code only, new tables included. Pushing, merging and applying the migration to
production each need their own yes.

## The rule

- **A target is a number of sessions in a month**, for one trainer at one branch. A percentage of renewals can go with it, a
  bonus in the branch's currency, and a note that the trainer reads.
- **What was done is counted, never typed**: the sessions and renewals of the trainer's monthly report, from the same rows,
  without the sessions that were taken back. A renewal is a member whose subscription ended in the month and who has a later
  one by now, whoever sold it.
- While nobody's subscription has ended, the sessions decide alone.
- **The percentage shown is that of the part furthest behind**, rounded down: 100% means that everything asked for is reached.
- Only whoever may write targets writes them, for this month or up to a year ahead. A month that is over keeps its targets.
  **Nobody writes their own.**
- Nothing shows, and nothing is paid, before the first target is written.

## From a bonus to the salary

- A bonus is decided once the month is over by the branch's own clock, and only when every part that was written is reached.
  There is no part of a bonus for part of a target.
- Calculating that month's payroll puts it on the payslip as **one automatic line, «مكافأة هدف المدرب»**, from every branch
  the trainer has a target at, in the payroll's currency. Bonuses written by hand stay beside it. Since SALES-TEAM-01 the
  bonus of a sales target of the same person is on that line too, and its label says so.
- A payroll month pays only its own month's targets. A member who renews late still counts until the month is approved:
  review and approval look again, and ask for a new calculation when a bonus was reached or lost since.
- Each target is paid once: a unique index holds it, however often the month is calculated.
- The line can be left out with a reason, and then stays out. Approval freezes the figures the bonus was paid on.
- It comes on top of the amount per session of the commissions, where one is written.
- **The ledger is the payroll's.** This feature writes no entry of its own.

## The page (`#/hr/trainer-targets`, in Human resources)

- One month at a time. A trainer sees **my target**: sessions, renewals, what each day left has to give, and where the bonus
  stands, with their last six months.
- Whoever sees every trainer gets the list with each one's place, state and months before, and a download. Bonuses show only
  to whoever writes them.
- One window writes the month for everybody, beside what each did the month before, and says what the bonuses cost together.
  «نسخ أهداف الشهر السابق» copies targets and bonuses for whoever has none yet.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `trainer.target.own`: one's own target and bonus | Owner, trainer |
| `trainer.target.read`: every trainer's, without the bonuses | Owner, branch manager |
| `trainer.target.manage`: write them, and see everything | Owner |
| `notify.targets`: the bell's cards, as for sales targets | Trainer added |

Settings > Staff > Customise the trainers' targets hides each field, button and part. One switch there is off until the owner
turns it on: **every trainer sees where each of them stands**, without bonuses.

## Linked to the rest

- **Payroll**: the line, with a link to the page. **Trainers page**, **commissions** and **sales targets**: a button.
- **Trainer's workspace**: a card with this month's target. **Trainer's file**: six months under the monthly report.
- **Bell**: a target reached; behind, in the last seven days only; how many trainers are behind, for managers; and, in the
  first ten days, a month without targets where the month before had some. It never says a bonus.
- **Staff app**: every step uses routes that a later staff app can call as they are. The page can be a default home page.

## Data and API

- Migration `20270102040000_trn_targets_01_trainer_targets`: tables `trainer_targets` and `trainer_target_bonuses`, and three
  permission rows. No existing row changes; the rollback is at the top of it.
- `GET /trainer-targets`, `GET /trainer-targets/history`, `PUT /trainer-targets`, `POST /trainer-targets/copy`.
- Audit `TRAINER_TARGET_SET`, `TRAINER_TARGET_REMOVED`, `TRAINER_TARGETS_COPIED`, without the note.

## Limits

- Only people with an approved monthly salary in the payroll get a payslip, so only they are paid. The page says when a bonus
  was earned by somebody without an employee file.
- A bonus in a currency other than the payroll's is not paid by itself; write it by hand on the payslip.
- A session taken back after approval takes no bonus back.

## Not built

- A bonus in steps or for part of a target, a target for a team, and targets by day or week.

Tests: `src/trainer-targets/trainer-targets.rules.spec.ts`, `test/trainer-targets.e2e-spec.ts`, `TrainerTargetsPage.test.tsx`,
`NotificationBell.test.tsx`. Verification pending: none of them was run before the first push.
