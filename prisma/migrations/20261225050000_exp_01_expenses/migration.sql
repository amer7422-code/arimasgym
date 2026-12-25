-- EXP-01: expenses (owner approved the build on 2026-12-25, "ابنِ المصروفات", with the shown suggestions: the manager
-- or the accountant records, the owner approves anything above a limit set per branch, and cash leaves the branch's
-- open drawer).
--   * ledger_accounts: 5200 to 5290, the expense accounts the ready categories post to, under the Expenses group (5).
--   * expense_categories: the club's list, eight ready ones. Each posts to one expense account.
--   * expense_settings: one row per branch once it is saved; a branch without a row uses the defaults (on, limit 0, so
--     every expense waits for approval until the owner sets a limit).
--   * expenses: one row per expense. APPROVED means it is posted: one journal entry (debit the category's account,
--     credit cash, bank or wallet) through LedgerService. REVERSED adds the opposite entry; no row is deleted.
--   * permission_catalog: expense.read, expense.record, expense.approve, expense.reverse, notify.expenses (BRANCH) and
--     expense.settings.manage (ORG). staff_notification_preferences may hold 'expenses'.
-- No existing row changes.
--
-- Rollback (only while no expense has been approved; an approved one has a journal entry, which never goes):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" LIKE 'expense.%' OR "permission" = 'notify.expenses';
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'expenses'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" LIKE 'expense.%' OR "code" = 'notify.expenses';
--   3. DROP TABLE "expenses", "expense_settings", "expense_categories";
--   4. DELETE FROM "ledger_accounts" WHERE "code" IN ('5200', '5210', '5220', '5230', '5240', '5250', '5260', '5290');
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

INSERT INTO "ledger_accounts" ("code", "name", "type", "parent_code", "sort_order") VALUES
  ('5200', 'Rent expense', 'EXPENSE', '5', 30),
  ('5210', 'Utilities expense', 'EXPENSE', '5', 40),
  ('5220', 'Maintenance expense', 'EXPENSE', '5', 50),
  ('5230', 'Cleaning and supplies expense', 'EXPENSE', '5', 60),
  ('5240', 'Marketing expense', 'EXPENSE', '5', 70),
  ('5250', 'Government fees expense', 'EXPENSE', '5', 80),
  ('5260', 'Transport expense', 'EXPENSE', '5', 90),
  ('5290', 'Other expenses', 'EXPENSE', '5', 100);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "name_en" VARCHAR(80),
    "account_code" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_settings" (
    "branch_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "approval_limit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "reference_required" BOOLEAN NOT NULL DEFAULT true,
    "payee_required" BOOLEAN NOT NULL DEFAULT false,
    "note_required" BOOLEAN NOT NULL DEFAULT false,
    "backdate_days" SMALLINT NOT NULL DEFAULT 31,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "expense_settings_limit_chk" CHECK ("approval_limit" >= 0),
    CONSTRAINT "expense_settings_backdate_chk" CHECK ("backdate_days" BETWEEN 0 AND 366)
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "expense_no" VARCHAR(60) NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "payee" VARCHAR(120),
    "reference" VARCHAR(80),
    "note" VARCHAR(500),
    "spent_on" DATE NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "approval_required" BOOLEAN NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "cash_session_id" UUID,
    "entry_id" UUID,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "reversal_cash_session_id" UUID,
    "reversal_entry_id" UUID,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expenses_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "expenses_method_chk" CHECK ("method" IN ('CASH', 'BANK_TRANSFER', 'MOBILE_WALLET')),
    CONSTRAINT "expenses_status_chk" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'REVERSED')),
    -- Money is posted exactly when the expense is approved, and returned exactly when it is reversed.
    CONSTRAINT "expenses_entry_chk" CHECK (("status" IN ('APPROVED', 'REVERSED')) = ("entry_id" IS NOT NULL)),
    CONSTRAINT "expenses_reversal_chk" CHECK (("status" = 'REVERSED') = ("reversal_entry_id" IS NOT NULL)),
    -- A cash expense names the drawer it left; no other method does.
    CONSTRAINT "expenses_drawer_chk" CHECK (("entry_id" IS NOT NULL AND "method" = 'CASH') = ("cash_session_id" IS NOT NULL)),
    CONSTRAINT "expenses_reversal_drawer_chk" CHECK (("reversal_entry_id" IS NOT NULL AND "method" = 'CASH') = ("reversal_cash_session_id" IS NOT NULL))
);

-- CreateIndex
CREATE INDEX "expense_categories_is_active_sort_order_idx" ON "expense_categories"("is_active", "sort_order");
CREATE UNIQUE INDEX "expenses_entry_id_key" ON "expenses"("entry_id");
CREATE UNIQUE INDEX "expenses_reversal_entry_id_key" ON "expenses"("reversal_entry_id");
CREATE UNIQUE INDEX "expenses_branch_id_expense_no_key" ON "expenses"("branch_id", "expense_no");
CREATE INDEX "expenses_branch_id_spent_on_idx" ON "expenses"("branch_id", "spent_on");
CREATE INDEX "expenses_status_branch_id_idx" ON "expenses"("status", "branch_id");
CREATE INDEX "expenses_category_id_idx" ON "expenses"("category_id");
CREATE INDEX "expenses_cash_session_id_idx" ON "expenses"("cash_session_id");
CREATE INDEX "expenses_reversal_cash_session_id_idx" ON "expenses"("reversal_cash_session_id");

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_account_code_fkey" FOREIGN KEY ("account_code") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_cash_session_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reversal_cash_session_id_fkey" FOREIGN KEY ("reversal_cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The ready categories. The owner renames, adds or switches them off from Settings.
INSERT INTO "expense_categories" ("id", "name_ar", "name_en", "account_code", "sort_order", "updated_at") VALUES
  (gen_random_uuid(), 'إيجار', 'Rent', '5200', 10, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'كهرباء ومياه وإنترنت', 'Electricity, water and internet', '5210', 20, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'صيانة أجهزة ومبنى', 'Equipment and building maintenance', '5220', 30, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'نظافة ومستلزمات', 'Cleaning and supplies', '5230', 40, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تسويق وإعلان', 'Marketing and advertising', '5240', 50, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'رسوم حكومية', 'Government fees', '5250', 60, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'نقل ومواصلات', 'Transport', '5260', 70, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مصروفات أخرى', 'Other expenses', '5290', 80, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('expense.read', 'BRANCH', false),
  ('expense.record', 'BRANCH', false),
  ('expense.approve', 'BRANCH', false),
  ('expense.reverse', 'BRANCH', false),
  ('expense.settings.manage', 'ORG', false),
  ('notify.expenses', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses'));
