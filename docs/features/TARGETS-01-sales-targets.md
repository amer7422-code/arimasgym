# TARGETS-01: monthly sales targets

Owner's approval (2026-12-26): «ابنِ أهداف المبيعات», answering a message that offered a monthly target for each seller and
branch, with no commissions and new tables in code only. Pushing, merging and applying the migration to production each
need their own yes.

## The page (`#/targets`, Reports and analytics > Sales targets)

- One month at a time: what is over, this month, and up to a year ahead for whoever writes the targets.
- **The branch's target** and, for a seller, **my target**: how much is sold in percent, what is left, what each day left
  has to bring, and whether the sales keep an even pace over the month.
- **Every seller** in a table: target, sold, percent, remaining and state, with a download. Whoever sold without a target
  is there too.
- **The last six months**, for the branch or for one seller, and how often the target was reached.

## Writing targets

- One window for the whole month: the branch, then each person whose role can sell there (subscriptions, shop or
  services). Beside each is what they sold the month before. An empty amount means no target.
- A target counts every sale, or only subscriptions, the shop or services. A note can go with it, which its owner reads.
- "Copy the month before" copies the targets for whoever has none yet, and changes nothing that is written.
- A month that is over keeps its targets. The sellers' targets together stand beside the branch's, and need not be equal.

## How sales are counted

- With the same query as the sellers report (REP-LISTS-01), from the invoices and shop sales of the branch in the month, by
  the branch's own clock. So the two pages always agree. A cancelled shop sale is not counted.
- Nothing is stored but the target itself, and nothing is written to the ledger. There is no commission. A seller's target can carry a bonus
  since SALES-TEAM-01, which payroll pays.
- A target is in the branch's currency. Sales in another currency are shown apart and never added.
- 100% is shown only once the target is reached: percentages are rounded down.
- An even pace compares with the days that are over, so nobody is behind on the first day of a month.

## Linked to the rest

- **Dashboard**: a card with one's own target and the branch's, only once one is written.
- **Sellers report**: a button each way.
- **Employee's file**: the seller's last six months at the branch in view.
- **Bell**: a target reached; a target behind, in the last seven days of the month only; and, in the first ten days, a
  month without targets where the month before had some. It says a percentage and the days left, never an amount.
- **Staff**: the page can be a person's default home page.
- **Staff app**: every step uses routes that a later staff app can call as they are.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `target.own`: one's own target, with its bonus | Owner, branch manager, receptionist |
| `target.read`: the branch's and everybody's | Owner |
| `target.manage`: write them, with their bonuses | Owner |
| `notify.targets`: the bell's cards | Owner, branch manager, receptionist; the trainer too since TRN-TARGETS-01 |

- Whoever also has `report.view`, such as a branch manager, sees the branch's target, because the reports show them its
  sales already. The names and figures of the sellers stay with `target.read`, as in the sellers report.
- Settings > Finance > Customise sales targets: what a target counts, the note, the copy and download buttons, each part
  of the page, the dashboard card and the card in the employee's file can be hidden. One switch, off by default, shows the
  branch's target to every seller.

## Data and API

- Migration `20261226060000_targets_01_sales_targets`: table `sales_targets`, four permission rows, and `targets` in the
  check of `staff_notification_preferences.kind`. No existing row changes; the rollback is at the top of the file.
- `GET /targets`, `GET /targets/history`, `PUT /targets`, `POST /targets/copy`.
- Audit `SALES_TARGET_SET`, `SALES_TARGET_REMOVED`, `SALES_TARGETS_COPIED`, without the note.

## Not built

- Built later: commissions on collected money (COMM-01), and a bonus for reaching the target (SALES-TEAM-01).
- Targets by day or by week, for a team, or in numbers of subscriptions instead of money.
- One target for a seller over several branches: each branch has its own.

Tests: `src/targets/targets.rules.spec.ts`, `test/targets.e2e-spec.ts`, `TargetsPage.test.tsx`, `NotificationBell.test.tsx`.
The screens were looked at in a real browser on GitHub with made-up data, at phone and computer sizes.
