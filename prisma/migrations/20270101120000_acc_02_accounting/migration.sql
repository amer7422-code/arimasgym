-- ACC-02: the accounting section (owner approved the build on 2027-01-01, "ابنِ المحاسبة", after being shown that it adds
-- tables in code only and that nothing is pushed or merged before they approve).
--   * ledger_accounts: an Arabic name, is_cash (drawer, card clearing, bank, wallet: what the cash flow statement follows)
--     and is_system (an account the app itself posts to, so it is never renamed away or switched off). Twelve new
--     accounts under the five groups. No code and no balance of an existing account changes.
--   * accounting_settings: one row per branch once it is saved; a branch without a row uses the defaults (journals and
--     other income on, one person may post their own journal when they hold the approval, months closed by hand).
--   * manual_journals and manual_journal_lines: an entry a person writes, and the opening balances. POSTED means one
--     journal entry through LedgerService; REVERSED adds the opposite one. Nothing is deleted.
--   * other_incomes: money in that is neither a subscription, a sale nor a booking. One entry each, and cash goes into
--     the branch's open drawer.
--   * financial_periods: is_automated, for a month the app closed by itself, which has no person behind it. Still only a
--     CLOSED period stops an entry: a branch that closes no month works exactly as before.
--   * permission_catalog: eight BRANCH permissions, two ORG ones and notify.accounting. staff_notification_preferences
--     may hold 'accounting'.
-- No journal entry, invoice or payment changes.
--
-- Rollback (only while no journal or other income has been posted; a posted one has a journal entry, which never goes):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" LIKE 'accounting.%' OR "permission" = 'notify.accounting';
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'accounting'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" LIKE 'accounting.%' OR "code" = 'notify.accounting';
--   3. DROP TABLE "other_incomes", "manual_journal_lines", "manual_journals", "accounting_settings";
--   4. DELETE FROM "financial_periods" WHERE "is_automated"; put back "financial_periods_closed_metadata_chk" as
--      20261220110000_acc_01b_fiscal_period_controls wrote it; then DROP COLUMN "is_automated".
--   5. DELETE FROM "ledger_accounts" WHERE "code" IN ('1200', '1500', '2000', '2200', '2300', '3100', '3200', '4300',
--      '4310', '4390', '5300', '5310'); then DROP COLUMN "name_ar", "is_cash", "is_system".
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes before
-- the code rollback is deployed.

-- AlterTable
ALTER TABLE "ledger_accounts"
  ADD COLUMN "name_ar" VARCHAR(120),
  ADD COLUMN "is_cash" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "is_system" BOOLEAN NOT NULL DEFAULT false;

UPDATE "ledger_accounts" SET "name_ar" = CASE "code"
  WHEN '1' THEN 'الأصول'
  WHEN '2' THEN 'الالتزامات'
  WHEN '3' THEN 'حقوق الملكية'
  WHEN '4' THEN 'الإيرادات'
  WHEN '5' THEN 'المصروفات'
  WHEN '1000' THEN 'النقدية'
  WHEN '1010' THEN 'مدفوعات البطاقات'
  WHEN '1020' THEN 'البنك'
  WHEN '1030' THEN 'المحفظة الإلكترونية'
  WHEN '1100' THEN 'مستحقات على الأعضاء'
  WHEN '2100' THEN 'رواتب مستحقة للموظفين'
  WHEN '3000' THEN 'أرصدة افتتاحية'
  WHEN '4000' THEN 'إيرادات الاشتراكات'
  WHEN '4100' THEN 'إيرادات المتجر'
  WHEN '4200' THEN 'إيرادات الخدمات'
  WHEN '5100' THEN 'الرواتب'
  WHEN '5200' THEN 'الإيجار'
  WHEN '5210' THEN 'كهرباء ومياه وإنترنت'
  WHEN '5220' THEN 'الصيانة'
  WHEN '5230' THEN 'النظافة والمستلزمات'
  WHEN '5240' THEN 'التسويق والإعلان'
  WHEN '5250' THEN 'رسوم حكومية'
  WHEN '5260' THEN 'النقل والمواصلات'
  WHEN '5270' THEN 'بضاعة للبيع'
  WHEN '5290' THEN 'مصروفات أخرى'
  WHEN '5900' THEN 'عجز وزيادة الخزينة'
  ELSE "name_ar"
END;
UPDATE "ledger_accounts" SET "is_cash" = true WHERE "code" IN ('1000', '1010', '1020', '1030');
UPDATE "ledger_accounts" SET "is_system" = true
  WHERE "code" IN ('1', '2', '3', '4', '5', '1000', '1010', '1020', '1030', '1100', '2100', '3000', '4000', '4100', '4200', '5100', '5900');

-- What moves in the cash flow statement is an asset that receives postings.
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_cash_chk" CHECK (NOT "is_cash" OR ("type" = 'ASSET' AND "is_posting"));

INSERT INTO "ledger_accounts" ("code", "name", "name_ar", "type", "parent_code", "sort_order") VALUES
  ('1200', 'Prepaid expenses', 'مصروفات مدفوعة مقدماً', 'ASSET', '1', 60),
  ('1500', 'Equipment and furniture', 'أجهزة وأثاث', 'ASSET', '1', 70),
  ('2000', 'Suppliers payable', 'مستحقات للموردين', 'LIABILITY', '2', 5),
  ('2200', 'Taxes payable', 'ضرائب مستحقة', 'LIABILITY', '2', 20),
  ('2300', 'Loans payable', 'قروض', 'LIABILITY', '2', 30),
  ('3100', 'Owner capital', 'رأس المال', 'EQUITY', '3', 20),
  ('3200', 'Owner drawings', 'مسحوبات المالك', 'EQUITY', '3', 30),
  ('4300', 'Rental income', 'إيراد تأجير', 'REVENUE', '4', 40),
  ('4310', 'Sponsorship income', 'إيراد رعايات', 'REVENUE', '4', 50),
  ('4390', 'Other income', 'إيرادات أخرى', 'REVENUE', '4', 60),
  ('5300', 'Bank charges', 'رسوم بنكية', 'EXPENSE', '5', 110),
  ('5310', 'Depreciation expense', 'إهلاك الأجهزة والأثاث', 'EXPENSE', '5', 120);

-- AlterTable
ALTER TABLE "financial_periods" ADD COLUMN "is_automated" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "financial_periods" DROP CONSTRAINT "financial_periods_closed_metadata_chk";
ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_closed_metadata_chk" CHECK (
  "status" <> 'CLOSED' OR (
    "closed_at" IS NOT NULL AND ("closed_by_id" IS NOT NULL OR "is_automated")
    AND "close_reason" IS NOT NULL AND length(trim("close_reason")) >= 2
  )
);

-- CreateTable
CREATE TABLE "accounting_settings" (
    "branch_id" UUID NOT NULL,
    "journals_enabled" BOOLEAN NOT NULL DEFAULT true,
    "second_person_required" BOOLEAN NOT NULL DEFAULT false,
    "backdate_days" SMALLINT NOT NULL DEFAULT 31,
    "income_enabled" BOOLEAN NOT NULL DEFAULT true,
    "income_reference_required" BOOLEAN NOT NULL DEFAULT true,
    "auto_close_month" BOOLEAN NOT NULL DEFAULT false,
    "close_after_days" SMALLINT NOT NULL DEFAULT 5,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "accounting_settings_backdate_chk" CHECK ("backdate_days" BETWEEN 0 AND 366),
    CONSTRAINT "accounting_settings_close_after_chk" CHECK ("close_after_days" BETWEEN 1 AND 28)
);

-- CreateTable
CREATE TABLE "manual_journals" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "journal_no" VARCHAR(60) NOT NULL,
    "kind" VARCHAR(8) NOT NULL DEFAULT 'GENERAL',
    "entry_date" DATE NOT NULL,
    "memo" VARCHAR(500) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    "approval_required" BOOLEAN NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),
    "entry_id" UUID,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "reversal_entry_id" UUID,

    CONSTRAINT "manual_journals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "manual_journals_kind_chk" CHECK ("kind" IN ('GENERAL', 'OPENING')),
    CONSTRAINT "manual_journals_status_chk" CHECK ("status" IN ('PENDING', 'POSTED', 'REJECTED', 'CANCELLED', 'REVERSED')),
    CONSTRAINT "manual_journals_total_chk" CHECK ("total" > 0),
    CONSTRAINT "manual_journals_entry_chk" CHECK (("status" IN ('POSTED', 'REVERSED')) = ("entry_id" IS NOT NULL)),
    CONSTRAINT "manual_journals_reversal_chk" CHECK (("status" = 'REVERSED') = ("reversal_entry_id" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "manual_journal_lines" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "line_no" SMALLINT NOT NULL,
    "account_code" TEXT NOT NULL,
    "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "description" VARCHAR(200),

    CONSTRAINT "manual_journal_lines_pkey" PRIMARY KEY ("id"),
    -- A line is a debit or a credit, never both and never neither.
    CONSTRAINT "manual_journal_lines_side_chk" CHECK ("debit" >= 0 AND "credit" >= 0 AND ("debit" > 0) <> ("credit" > 0))
);

-- CreateTable
CREATE TABLE "other_incomes" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "income_no" VARCHAR(60) NOT NULL,
    "account_code" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "payer" VARCHAR(120),
    "reference" VARCHAR(80),
    "note" VARCHAR(500),
    "received_on" DATE NOT NULL,
    "status" VARCHAR(8) NOT NULL DEFAULT 'POSTED',
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cash_session_id" UUID,
    "entry_id" UUID NOT NULL,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "reversal_cash_session_id" UUID,
    "reversal_entry_id" UUID,

    CONSTRAINT "other_incomes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "other_incomes_amount_chk" CHECK ("amount" > 0),
    CONSTRAINT "other_incomes_status_chk" CHECK ("status" IN ('POSTED', 'REVERSED')),
    CONSTRAINT "other_incomes_reversal_chk" CHECK (("status" = 'REVERSED') = ("reversal_entry_id" IS NOT NULL)),
    -- Cash names the drawer it went into and, when it is taken back, the one it came out of; no other method does.
    CONSTRAINT "other_incomes_drawer_chk" CHECK (("method" = 'CASH') = ("cash_session_id" IS NOT NULL)),
    CONSTRAINT "other_incomes_reversal_drawer_chk" CHECK (("reversal_entry_id" IS NOT NULL AND "method" = 'CASH') = ("reversal_cash_session_id" IS NOT NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "manual_journals_entry_id_key" ON "manual_journals"("entry_id");
CREATE UNIQUE INDEX "manual_journals_reversal_entry_id_key" ON "manual_journals"("reversal_entry_id");
CREATE UNIQUE INDEX "manual_journals_branch_id_journal_no_key" ON "manual_journals"("branch_id", "journal_no");
CREATE INDEX "manual_journals_branch_id_entry_date_idx" ON "manual_journals"("branch_id", "entry_date");
CREATE INDEX "manual_journals_status_branch_id_idx" ON "manual_journals"("status", "branch_id");
-- A branch has one set of opening balances at a time; the one before is refused, withdrawn or reversed first.
CREATE UNIQUE INDEX "manual_journals_one_opening_key" ON "manual_journals"("branch_id") WHERE "kind" = 'OPENING' AND "status" IN ('PENDING', 'POSTED');
CREATE UNIQUE INDEX "manual_journal_lines_journal_id_line_no_key" ON "manual_journal_lines"("journal_id", "line_no");
CREATE INDEX "manual_journal_lines_account_code_idx" ON "manual_journal_lines"("account_code");
CREATE UNIQUE INDEX "other_incomes_entry_id_key" ON "other_incomes"("entry_id");
CREATE UNIQUE INDEX "other_incomes_reversal_entry_id_key" ON "other_incomes"("reversal_entry_id");
CREATE UNIQUE INDEX "other_incomes_branch_id_income_no_key" ON "other_incomes"("branch_id", "income_no");
CREATE INDEX "other_incomes_branch_id_received_on_idx" ON "other_incomes"("branch_id", "received_on");
CREATE INDEX "other_incomes_account_code_idx" ON "other_incomes"("account_code");
CREATE INDEX "other_incomes_cash_session_id_idx" ON "other_incomes"("cash_session_id");
CREATE INDEX "other_incomes_reversal_cash_session_id_idx" ON "other_incomes"("reversal_cash_session_id");

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_journals" ADD CONSTRAINT "manual_journals_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_journals" ADD CONSTRAINT "manual_journals_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_journals" ADD CONSTRAINT "manual_journals_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_journal_lines" ADD CONSTRAINT "manual_journal_lines_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "manual_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_journal_lines" ADD CONSTRAINT "manual_journal_lines_account_code_fkey" FOREIGN KEY ("account_code") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_account_code_fkey" FOREIGN KEY ("account_code") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_cash_session_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_reversal_cash_session_id_fkey" FOREIGN KEY ("reversal_cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "other_incomes" ADD CONSTRAINT "other_incomes_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('accounting.read', 'BRANCH', false),
  ('accounting.accounts.manage', 'ORG', false),
  ('accounting.journal.create', 'BRANCH', false),
  ('accounting.journal.approve', 'BRANCH', false),
  ('accounting.journal.reverse', 'BRANCH', false),
  ('accounting.income.record', 'BRANCH', false),
  ('accounting.income.reverse', 'BRANCH', false),
  ('accounting.month.close', 'BRANCH', false),
  ('accounting.month.reopen', 'BRANCH', false),
  ('accounting.settings.manage', 'ORG', false),
  ('notify.accounting', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews', 'accounting'));
