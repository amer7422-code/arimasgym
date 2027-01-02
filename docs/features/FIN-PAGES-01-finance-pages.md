# FIN-PAGES-01: the five finance pages that were left

Owner's approval (2027-01-02): «الخمس معاً», answering a question that proposed building the five pages in code only, their
migration file included. Pushing, merging and applying the migration to production each need their own yes.

## 1. What it adds

| Page | Where | What for |
|---|---|---|
| Matching the bank | Finance > Bank matching (`#/finance/bank`), `bank.read` | Put the bank's, the card company's or the wallet's statement beside the books, tie the two and see what is left |
| Assets | Finance > Assets (`#/finance/assets`), `asset.read` | The machines and furniture of a branch: cost, place, maintenance, value now, sale and write-off |
| Depreciation | A tab of the assets page | What each asset loses in a month, read and then posted by a person |
| Budgets | Finance > Budgets (`#/finance/budgets`), `budget.read` | A monthly amount for each expense category beside what was spent |
| Printed invoice | Settings > Finance > Printed invoice, `invoice.template.manage` | How each branch prints: A4 or a receipt roll, language, legal name, tax number, and what it shows |

Settings > Finance > **Assets and budgets** (`finance.settings.manage`) holds the kinds of assets with their years of use,
the least cost of an asset per branch, and the share of a budget from which it warns.

## 2. Rules

**The bank**

- A statement belongs to one money account other than the drawer. It starts after the account's last statement and with the
  balance that one ended with; only the first says its own opening balance. One statement is open per account.
- Lines are typed or read from the bank's file in the browser; the file itself is never uploaded.
- The automatic match ties a line only to one certain entry: the same amount with the same reference, then the same amount
  within five days. Two candidates are left to a person.
- A line can be tied to several entries. When the bank kept something for itself, the difference is posted as a bank charge
  (5300), and untying takes it back with the opposite entry. This is the only entry the page posts.
- A statement closes once its lines explain its two balances and every line is tied. A difference with the books is allowed
  only with a reason. Only the account's latest statement can be opened again.

**Assets**

- Money is still spent on the expenses page. An asset takes its cost out of an approved expense (or a part of it), comes in
  as something the club owned before (against the opening balances), or only describes what a journal already holds.
- An expense that became an asset cannot be taken back before the asset is removed. Goods bought from a supplier are stock.
- A sale says its price and the way it was paid; cash goes into the open drawer and its closing expects it. The profit or
  loss against the value in the books is posted with it. Removal is for what was added by mistake, before its first posted
  month. Nothing is ever deleted.

**Depreciation**

- A straight line: what is left to lose over the months that are left. A new number of years counts from the next month.
- An asset nobody wrote the years of use of loses nothing, and the page says so. The app suggests no number of years.
- A month is posted once it has ended, in order, by a person who sends back the month and total they read. If something
  changed meanwhile, nothing is posted. The first month is the one the asset was written in, never an earlier one.
- Only the latest posted month can be taken back.

**Budgets**

- An expense counts in the month of the day on its receipt, once approved. What still waits is shown apart.
- A budget warns and never stops an expense. The expense form shows what is left of it for whoever reads budgets.
- Two currencies are never added together.

**The printed invoice**

- It changes the paper and never an invoice. A branch nobody set up prints on A4 with the club's name and logo and its own
  address and phone.
- The same paper prints from the invoices page and after a shop sale.

## 3. Links to the rest of the system

| Part | What happens |
|---|---|
| `LedgerService` | The only path of every new entry: bank charge, asset, depreciation, sale, and their opposites |
| Closed months | An entry of a past day counts on that day, and today once its month is closed |
| Accounting | The entries name the asset, the month or the bank charge, and open its page |
| Expenses | Left of the budget in the form; an expense that became an asset is protected |
| Cash drawer | Cash from an asset's sale, and its reversal, change what the closing expects |
| Suppliers | The supplier of an asset |
| Bell | `accounting.depreciation_due`, `accounting.maintenance_due`, `accounting.budget_reached`: counts without amounts, for holders of `notify.accounting` who can open the page |
| Activity log | Every step, in words |
| Staff app, later | The routes hold no screen of their own; the responses carry `actions` and `can` |

## 4. Settings and permissions

Each of the three pages has its own "Customise" entry in Settings > Finance: buttons, columns and optional fields. The
assets page can require the serial number, place, supplier or note, and the server enforces it.

All ten permissions start with the owner alone and can be granted in Roles. Per branch: `bank.read`, `bank.reconcile`,
`asset.read`, `asset.manage`, `asset.dispose`, `asset.depreciate`, `budget.read`, `budget.manage`. For the whole club:
`finance.settings.manage`, `invoice.template.manage`.

## 5. Waiting for the owner's accountant

- The least cost of an asset in each branch. Until it is written it is zero, so any expense can become an asset.
- The years of use of each kind. Until they are written, nothing of that kind loses value.

## 6. Database (migration `20270102070000_fin_pages_01_invoices_bank_assets_budgets`)

- New tables: `bank_statements`, `bank_statement_lines`, `bank_matches`, `asset_categories`, `fixed_assets`,
  `asset_maintenance`, `asset_disposals`, `depreciation_runs`, `depreciation_lines`, `expense_budgets`, `finance_settings`,
  `invoice_templates`.
- `ledger_accounts`: 1590, 4320 and 5320 are new. 1500, 5300 and 5310 become accounts the app posts to, so they stay on.
- `permission_catalog`: the ten permissions.

No existing entry, invoice, payment or balance changes. The rollback is written at the top of the migration. Before it runs
on production: a fresh Neon backup branch (the slots are full), and a look that no account was added there with the codes
1590, 4320 or 5320.

## 7. Not built

- Reading the bank by itself: the statement is typed or comes from a file.
- Another way of depreciation than the straight line, and posting a month without a person.
- A budget for income, and one budget for several branches together.
- An invoice sent by message or mail; it is printed, or saved as a file from the print window.
- Taxes worked out by the app: the paper shows the tax the invoice already carries.

## 8. Tests

`src/bank/bank.rules.spec.ts`, `src/assets/assets.rules.spec.ts`, `src/budgets/budgets.rules.spec.ts`,
`test/finance-pages.e2e-spec.ts`, `frontend/src/features/finance/financeShared.test.ts`,
`frontend/src/features/finance/FinancePages.test.tsx`, `frontend/src/features/invoices/InvoicesPage.test.tsx`, and the lists
of permissions, alerts, icons and screens in their own tests. Verification pending: none of them has been run yet.
