# EXP-01: expenses

Owner's approval (2026-12-25): «ابنِ المصروفات», answering a question that showed these suggestions: the branch manager or
the accountant records, the owner approves what is above a limit set per branch, and cash leaves the branch's open drawer.
The migration was approved for the build only. Pushing, merging and applying it to production each need their own yes.

## 1. What it adds

- **Finance > Expenses** (`#/finance/expenses`): the branch's expenses with search and filters, the total of each
  category, and what waits for approval. The dashboard's "+" menu opens the page with a new expense.
- **Recording**: category, amount in the branch's currency, day on the receipt, cash, bank transfer or wallet, and
  optionally who was paid, a reference and a note.
- **Approval**: at or under the branch's limit an expense is posted at once. Above it, it waits in the page, in the
  approvals center and in the bell. Nobody decides an expense they recorded. The expense of someone who approves in that
  branch is posted at once.
- **Taking back**: whoever recorded a waiting expense withdraws it. An approved one is reversed with a reason: the
  opposite entry is posted and nothing is deleted.

## 2. Links to the rest of the system

| Part | What happens |
|---|---|
| Accounts | One entry through `LedgerService`: debit the category's expense account, credit cash, bank or wallet |
| Cash drawer | A cash expense needs an open drawer and lowers its expected cash at closing; a reversal returns it to the drawer open that day |
| Reports | Net profit counts every expense account, so an expense counts on the day it is posted; a reversal counts on its own day |
| Approvals center | Type `EXPENSE`, decided from there through these routes |
| Bell | `expenses.approval_pending`, one card per branch, for holders of `expense.approve` and `notify.expenses` |
| Activity log | Recorded, approved, rejected, withdrawn, reversed, settings and categories changed |
| Staff app, later | The routes hold no screen of their own; every response carries `actions`, what the reader may do with it |

## 3. Settings and permissions

Settings > Finance > Expenses, per branch: on or off (on), approval limit (0, so every expense waits until the owner sets
one), reference required for transfers and wallets (on), who was paid required (off), note required (off), oldest receipt
in days (31). For the whole club: the categories, each posting to one expense account. Eight are ready.

| Permission | Default |
|---|---|
| `expense.read`, `expense.record` | owner, branch manager, accountant |
| `expense.approve`, `expense.reverse`, `expense.settings.manage`, `notify.expenses` | owner |

All can be changed in Roles.

## 4. Database (migration `20261225050000_exp_01_expenses`)

- `expenses`, `expense_settings`, `expense_categories` (eight ready rows).
- `ledger_accounts` 5200 to 5290 under Expenses. Salaries (5100) and cash over or short (5900) stay with payroll and the
  drawer, and no category may use them.
- `permission_catalog`: the six permissions. `staff_notification_preferences` accepts the kind `expenses`.

Additive. The rollback is written at the top of the migration. Production needs a fresh Neon backup branch first, and the
backup slots are full.

## 5. Not built

- A photo of the receipt, suppliers, recurring expenses, budgets and an export.
- Paying by card: the card account holds money coming in from card machines.
- A check that the drawer holds enough cash; a shortage shows when it is closed.
- Money given to staff before their salary is not an expense: see ADV-01.
- An expense dated in an earlier month still counts in the month it is posted; the day on the receipt is kept beside it.

## 6. Tests

`src/finance/expenses.spec.ts`, `test/expenses.e2e-spec.ts`, `frontend/src/features/expenses/expensesShared.test.ts`,
`ExpensesPage.test.tsx`, `ExpenseSettingsPanel.test.tsx`. Verification pending: none of them has been run yet.
