# ACC-02: accounting

Owner's approval (2027-01-01): «ابنِ المحاسبة», answering a question that proposed building the accounting screen of draft
pull request 306 in code only, its migration file included. Pushing, merging and applying the migration to production each
need their own yes.

## 1. What it adds

**Finance > Accounting** (`#/finance/accounting`), for holders of `accounting.read`, in seven parts:

- **Overview**: this month's net beside last month's, where the money is, what members owe and what the club owes, six
  months of revenue, and what waits for somebody.
- **Entries**: every posted entry with its lines and a link to the member, expense, payroll month or drawer behind it;
  and the journals people write: an ordinary one, or the branch's opening balances once.
- **Accounts**: the chart of accounts with each balance. Accounts are added, renamed, moved and switched off, never
  deleted. The ones the app posts to by itself only change their name.
- **Ledger**: one account line by line with its running balance.
- **Statements**: income statement beside the period before, balance sheet, trial balance and cash flow, each as a file too.
- **Other income**: rent, sponsors and anything that is no subscription, shop sale or booking.
- **Closing months**: optional, in order, by hand or by the app.

## 2. What changed from draft 306

| Draft | Here | Why |
|---|---|---|
| An entry needed exactly one open period, so a day without one refused every sale and payment | Only a closed month refuses an entry | Nobody should have to open a day before the desk can sell |
| Days closed one by one by a separate worker | Months, by hand or by the app's own hourly check (off by default) | One step a month, and nothing extra to run |
| A history of working hours and holidays | Left out | Nothing in the accounts reads it |

Draft 306 stays open until the owner decides to close it.

## 3. Rules

- **One path**: every entry goes through `LedgerService`. The section stores no balance; each figure is counted from the
  posted lines, and two currencies are never added together.
- **Journals**: both sides equal, 2 to 50 lines, dated today or within the days the branch allows. What members owe (1100)
  changes only through invoices and payments. Somebody who approves journals posts their own at once unless the branch asks
  for a second person; everybody else's waits. Nobody decides a journal they wrote.
- **Opening balances**: what the branch owns and owes, up to a year back. The difference goes to account 3000.
- **Other income**: posted at once. Cash needs an open drawer and raises what its closing expects.
- **Taking back**: the opposite entry. A journal's counts on its own day while that month is open, otherwise today.
- **Closing a month**: never the month that runs, never before an earlier one, never with a journal waiting in it. Sales,
  payments, expenses and salaries count the moment they happen, so they never meet a closed month. The latest closed month
  can be opened again with a reason, and then waits for a person to close it.

## 4. Links to the rest of the system

| Part | What happens |
|---|---|
| Sales, payments, expenses, payroll, drawer | Nothing new to do: their entries are what the section reads |
| Cash drawer | Cash income and its reversal change what the closing expects |
| Approvals center | Type `JOURNAL`, decided there through these routes |
| Bell | `accounting.journal_waiting`, one card per branch, for holders of `accounting.journal.approve` and `notify.accounting` |
| Reports | A button to the accounting page; net profit counts other income from the same entries |
| Activity log | Journals, other income, accounts, settings and months |
| Staff app, later | The routes hold no screen of their own; the responses carry `actions` and `can`, what the reader may do next |

## 5. Settings and permissions

Settings > Finance > Accounting, per branch: journals on or off (on), always a second person (off), oldest date in days
(31), other income on or off (on), reference required when it is not cash (on), close months by itself (off) and after how
many days (5). Settings > Finance > Customize the accounting screen: each part, button and optional field.

All eleven permissions start with the owner alone and can be granted in Roles: `accounting.read`,
`accounting.journal.create`, `.approve`, `.reverse`, `accounting.income.record`, `.reverse`, `accounting.month.close`,
`.reopen` and `notify.accounting` per branch; `accounting.accounts.manage` and `accounting.settings.manage` for the whole
club.

## 6. Database (migration `20270101120000_acc_02_accounting`)

- New tables: `accounting_settings`, `manual_journals`, `manual_journal_lines`, `other_incomes`.
- `ledger_accounts`: an Arabic name, `is_cash`, `is_system`, and twelve new accounts (1200, 1500, 2000, 2200, 2300, 3100,
  3200, 4300, 4310, 4390, 5300, 5310). The two expense ones can also be chosen for an expense category.
- `financial_periods.is_automated`, for a month the app closed.
- `permission_catalog`: the eleven permissions. `staff_notification_preferences` accepts the kind `accounting`.

Additive: no existing entry, invoice, payment or balance changes. The rollback is written at the top of the migration.
Production needs a fresh Neon backup branch first, and the backup slots are full.

## 7. Not built

- Taxes. (Depreciation, budgets and matching the bank's own statement came later, in FIN-PAGES-01.)
- Supplier debts: a purchase counts when it is paid, as an expense.
- A closing entry at the end of the year: the balance sheet shows this year's result and the earlier years' apart.
- Turning one currency into another.

## 8. Tests

`src/accounting/accounting.rules.spec.ts`, `src/finance/ledger.service.spec.ts`, `test/accounting.e2e-spec.ts`,
`frontend/src/features/accounting/AccountingPage.test.tsx`, and the lists of permissions, alerts, approvals, icons and
screens in their own tests. Verification pending: none of them has been run yet.
