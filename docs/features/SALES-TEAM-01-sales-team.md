# SALES-TEAM-01: the sales team

Owner's choice (2027-01-02): «ابنِ فريق المبيعات», the second batch of the sales plan, given for the code only, new tables
included. Pushing, merging and applying the migration to production each need their own yes.

It holds five things: the team's page, a performance card for each seller, the ranking, giving a seller's customers to
others, and a bonus for a reached sales target.

## The page (`#/sales-team`, Reports and analytics > Sales team)

- One month at a time, up to the one that is running.
- **Team**: everybody who can sell at the branch, and whoever has a target or a sale in the month. For each: the share of the
  target, what was sold, contacts and how many were reached, follow-ups on time, open leads and the ones who joined, overdue
  tasks and the month's review. With a download.
- **Ranking**: who has a target, by the share they reached. Two with the same share stand on one place.
- **My card**, and the same card for anybody in the team: the target as a ring, the place, each figure with the way to its
  own page, the attendance, and six months of sales.
- **Hand over customers**: who has customers, whoever can no longer sell here first, and what was handed over before.

**No figure is stored or counted in a second way.** Each is read by the rules of the page it belongs to: sales and targets
(TARGETS-01), contacts and the on-time report (FOLLOW-UP-01), leads (LEADS-02), tasks (TASKS-01), reviews once shared
(REVIEWS-01) and attendance. Where somebody is, or what device they use, is neither read nor kept.

## Handing customers over

- For when somebody leaves, moves or has too many. Three parts, each on its own: the subscriptions they sold here that are
  not cancelled, their open leads, and their open follow-ups with members. Steps of follow-up that are running go along.
- To one person or up to ten, who sell at the branch and whose role covers the leads and follow-ups that come with them. With
  more than one, customers are shared evenly, and everything of one customer goes to one person.
- A reason is required, and the window says before anything moves what goes and to whom.
- **The sale stays with whoever made it.** The sellers report, the targets and the bonuses go on naming them, for months that
  are over too.
- **So does the commission on what was collected until then.** What is collected afterwards is the new seller's.
- Correcting a wrong seller on one subscription stays where it was, in the member's file, and moves the sale itself.

## A bonus for reaching the target

- An optional amount beside a seller's target (`#/targets`). A branch's own target has none, and nobody writes their own.
- Decided once the month is over by the branch's own clock, and only if the target is reached. No part of it for part of a
  target.
- Calculating that month's payroll puts it on the payslip, from every branch the seller has a target at, in the payroll's
  currency. **One automatic line** holds the bonuses of a person who trains and sells, and its label says which: «مكافأة هدف
  المبيعات», «مكافأة هدف المدرب», or both. Leaving that line out leaves both out.
- Review and approval look again, and ask for a new calculation when a target was reached or lost since.
- Each target is paid once: a unique index holds it. Approval freezes what it was paid on.
- **The ledger is the payroll's**, through LedgerService as before. This feature writes no entry of its own.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `sales.team.read`: everybody's month, in percent | Owner, branch manager |
| `sales.team.handover`: hand customers over | Owner, branch manager |
| `target.own`: one's own card, as well as one's own target and bonus | Owner, branch manager, receptionist |
| `target.manage`: also the bonuses, and everybody's | Owner |

- A figure of somebody else shows only to whoever may open the page it comes from: amounts need `target.read`, contacts
  `followup.log.view` with work on leads or members, the on-time report `followup.report.view`, leads `lead.manage`, tasks `task.read`, reviews
  `hr.reviews.read` and attendance `hr.attendance.read`.
- Settings > Finance > Customise the sales team hides each part and both buttons. One switch there is off until the owner
  turns it on: **every seller sees where each of them stands**, in percent and without amounts.
- Settings > Finance > Customise sales targets hides the bonus field, which keeps what is written.

## Linked to the rest

- A button from **sales targets**, **calls and follow-up**, **commissions** and the seller's part of the **employee's file**.
- **Payroll**: the line, with a link to the targets it was earned on.
- **Activity log**: each handover, with a way to this page. **Staff**: the page can be a default home page.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Data and API

- Migration `20270102060000_sales_team_01_handover_bonus`: tables `seller_handovers`, `seller_handover_subscriptions` and
  `sales_target_bonuses`, the column `sales_targets.bonus` and two permission rows. No existing row changes, and every figure
  stays as it is until the first handover; the rollback is at the top of it.
- `GET /sales-team`, `GET /sales-team/card`, `GET /sales-team/handover`, `POST /sales-team/handover`,
  `GET /sales-team/handovers`. `bonus` in `GET` and `PUT /targets`.
- Audit `SELLER_HANDOVER` with the counts and the reason. Each lead that moves also writes `crm.lead.assigned`.

## Limits

- Only people with an approved monthly salary in the payroll get a payslip, so only they are paid a bonus. The targets page
  says when one was earned by somebody without an employee file.
- A bonus in a currency other than the payroll's is not paid by itself; write it by hand on the payslip.
- A handover has no undo. Handing the customers back is another handover, and the first seller keeps the sale through both.
- Once a subscription was handed over, correcting its seller changes who looks after it, and not who sold it.
- Open leads are those open now, also when an earlier month is in view.

## Not built

- A bonus in steps or for part of a target, and a target for a team.
- Moving customers between branches: a member's branch is changed in their file (BR-LINK-01).

Tests: `src/sales-team/sales-team.rules.spec.ts`, `test/sales-team.e2e-spec.ts`, `SalesTeamPage.test.tsx`,
`TargetsPage.test.tsx`. Verification pending: none of them was run before the first push.
