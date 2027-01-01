# REP-LISTS-01: the lists behind the reports

Batch «التقارير الناقصة» of the readiness map (Dec 25). The reports page showed totals; the names behind them were spread
over member files or not listed at all.

Reports and analytics → «قوائم التقارير» (`#/reports/lists`), also opened from the reports page and from the dashboard's
overdue instalments bar. For this branch, or every branch the staff member may see.

| List | What it holds |
| --- | --- |
| الأقساط | every overdue instalment, and those due within 7, 30, 60 or 90 days, with totals per currency |
| الأعضاء الغائبون | active members with a running subscription who came to no branch for 7, 14, 30 or 60 days |
| الاستردادات | each refund of the period: receipt, the payment it came from, kind, method, reason and staff member |
| مقارنة البائعين | what each seller sold in the period: subscriptions, shop and services |
| الاشتراكات المباعة | every subscription recorded in the period, and which were renewals |

A row opens the member's file. The search narrows the rows, and «تنزيل» saves the rows on screen as a CSV file.

## Rules

- Amounts of two currencies are never added up.
- An instalment due today is not overdue. The payments settle the oldest instalment first, as in the member's file.
- Someone who never came is counted from the day the subscription started. A denied entry is not a visit. Frozen and
  suspended subscriptions, and those still waiting for their first visit, are left out.
- Seller (after a handover, whoever made the sale: SALES-TEAM-01): the sale's seller for subscriptions, the cashier for the shop, whoever made the invoice for services. Cancelled
  shop sales and bookings are left out. A cancelled subscription still counts as sold, as in the monthly statistics.
- Renewals are the ones the system marked at the sale (subscription settings, section 6). While that is off the count is 0.
- A list shows at most 1000 rows. Its totals and count cover all of them, and the page says when rows are left out. The
  instalments list reads at most 5000 instalment sales. A period is at most 366 days.

## Permission and settings

- `report.view` opens the page, as for the reports. The sellers list also needs `report.sales.own` or `report.sales.all`,
  which until now covered subscription sales only; their descriptions in Roles say so now. The seller's name on a sold
  subscription needs `report.sales.all`.
- Settings → الإدارة المالية → تخصيص قوائم التقارير (`role.manage`): show or hide each list, the download button and the
  member's phone, for the whole club. Display only.
- No new permission and no database change. A separate permission to download would need a row in `permission_catalog`,
  so a migration.

## API

`GET /reports/lists/instalments?days=`, `/absent?days=`, `/refunds?from=&to=`, `/sellers?from=&to=&view=`,
`/subscriptions?from=&to=`, each with an optional `branchId`. They only read.

## Not built

- PDF and Excel files, and a record of who downloaded a list.
- Commissions and monthly targets were built later: COMM-01 and TARGETS-01.

Tests: `src/reports/report-lists.spec.ts`, `test/report-lists.e2e-spec.ts`, `ReportListsPage.test.tsx`. Verification
pending: no checks have been run yet.
