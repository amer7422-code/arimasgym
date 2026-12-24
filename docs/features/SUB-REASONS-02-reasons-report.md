# SUB-REASONS-02: Reasons and fees report

Reports → «الأسباب والرسوم». The owner picked «الأسباب والرسوم في التقارير» on 2026-12-25, from the add-ons left after the
twelve subscription settings sections. It reads only: no amount, rule or setting changes.

## What it shows

For the dates chosen at the top of the reports page (the same «من تاريخ» and «إلى تاريخ» as the branch summary), in the
selected branch:

| Group | Counted from | Amount |
|---|---|---|
| Discounts at sale | Subscriptions sold at the branch, with their discount reason | What staff took off the price they may sell at |
| Refunds | Refund payments, with the reason typed (the payment's note) | The money given back |
| Cancelled subscriptions | The cancel record, with its reason | The credit the member got back |
| Freezes | Freezes of subscriptions sold at the branch | — |
| Transfers between members | Transfers at the branch | — (the fee is under fees) |
| Package changes | Changes at the branch | — (the fee is under fees) |
| Cancelled shop sales | Point-of-sale sales cancelled at the branch | The sale's invoice total |
| Seller changes | The seller change record, with its reason | — |
| Instalment reschedules | The reschedule record, with its reason when one was kept | — |

Each group lists its reasons, the biggest first, with «بدون سبب» for steps where no reason was kept (for example a
discount while the discount reason mode is hidden). A group with nothing in the period does not show.

The fees block shows the transfer, package change and cancellation fees posted in the period, each with its count,
per currency. A fee whose journal entry was reversed is left out.

Amounts never mix currencies.

## Rules

- A cancelled shop sale's refund is counted with the cancelled shop sales, not with the refunds, so it is not counted twice.
- The discount of each sale is kept from this release on (`subscriptions.discount_amount`). For sales made before, the
  report uses the package price less the price and any points, and leaves out returning customers, package changes and
  imported subscriptions, whose lower price is not a discount. The note under the title says so.
- A received transfer and an imported subscription keep a discount of 0.
- The period is at most 366 days.

## Permission

`report.reasons.view` (branch). The owner holds it; other roles get it only from Roles. Without it the block does not
show on the reports page and the server answers 403. With no branch chosen, the server returns only the branches where
the staff member holds it.

## Data

- `permission_catalog`: `report.reasons.view`.
- `subscriptions.discount_amount` (decimal, nullable, not below 0): the staff discount of the sale; 0 when none; null for
  sales made before this release.

## API

- `GET /reports/reasons?from=YYYY-MM-DD&to=YYYY-MM-DD&branchId=` (`report.reasons.view`): per branch, the reasons
  (`kind`, `reason`, `count`, `currency`, `amount`) and the fees (`kind`, `currency`, `count`, `amount`), and `total`
  with every branch added up.

## Rollback

In the migration's comment: delete the permission's role settings, then the catalog row, then drop the column. The
catalog row goes before the code rollback is deployed.

## Not built

- Reasons and fees per seller.
- Exporting the report to a file.
