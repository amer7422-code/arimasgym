-- FIN-PAGES-01: the five finance pages that were left (owner asked for all five together on 2027-01-02, "الخمس معاً", after
-- being shown that they are built in code only and that nothing is pushed or merged before they approve).
--   * invoice_templates: how each branch prints its invoices. A branch without a row prints on A4 with the club's name and
--     logo. Nothing here changes an invoice: the figures stay as they were issued.
--   * bank_statements, bank_statement_lines, bank_matches: what the bank, the card company or the wallet says, beside what
--     the books say. A match only ties the two together. The one thing posted from here is a bank charge, through
--     LedgerService.
--   * asset_categories, fixed_assets, asset_maintenance, asset_disposals: what the club owns and uses. Money is still spent
--     on the expenses page; an asset takes its cost out of that expense, or comes in as something already owned.
--   * depreciation_runs, depreciation_lines: one entry a month for each branch, posted by a person after they read it.
--   * expense_budgets: a monthly amount for a branch and an expense category. It is compared with what was spent and stops
--     nothing.
--   * finance_settings: per branch, from what cost something is an asset, and when a budget is called nearly spent.
--   * ledger_accounts: accumulated depreciation (1590), profit on assets sold (4320) and loss on assets (5320). Equipment
--     (1500), bank charges (5300) and depreciation (5310) become accounts the app posts to, so they stay on.
--   * permission_catalog: eight BRANCH permissions and two ORG ones.
-- No journal entry, invoice, payment, expense or balance changes.
--
-- Rollback (only while nothing was posted from these pages; a posted entry never goes):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('bank.read', 'bank.reconcile', 'asset.read',
--      'asset.manage', 'asset.dispose', 'asset.depreciate', 'budget.read', 'budget.manage', 'finance.settings.manage',
--      'invoice.template.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. DROP TABLE "bank_matches", "bank_statement_lines", "bank_statements", "depreciation_lines", "depreciation_runs",
--      "asset_disposals", "asset_maintenance", "fixed_assets", "asset_categories", "expense_budgets", "finance_settings",
--      "invoice_templates";
--   3. DELETE FROM "ledger_accounts" WHERE "code" IN ('1590', '4320', '5320');
--      UPDATE "ledger_accounts" SET "is_system" = false WHERE "code" IN ('1500', '5300', '5310');
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

INSERT INTO "ledger_accounts" ("code", "name", "name_ar", "type", "parent_code", "sort_order", "is_system") VALUES
  ('1590', 'Accumulated depreciation', 'مجمع إهلاك الأجهزة والأثاث', 'ASSET', '1', 75, true),
  ('4320', 'Profit on assets sold', 'ربح بيع أصول', 'REVENUE', '4', 55, true),
  ('5320', 'Loss on assets sold or written off', 'خسارة بيع أو استبعاد أصول', 'EXPENSE', '5', 125, true);
UPDATE "ledger_accounts" SET "is_system" = true, "is_active" = true WHERE "code" IN ('1500', '5300', '5310');

-- CreateTable
CREATE TABLE "invoice_templates" (
    "branch_id" UUID NOT NULL,
    "paper" VARCHAR(8) NOT NULL DEFAULT 'A4',
    "language" VARCHAR(6) NOT NULL DEFAULT 'SCREEN',
    "legal_name" VARCHAR(120),
    "tax_number" VARCHAR(40),
    "registration_no" VARCHAR(40),
    "footer" VARCHAR(500),
    "show_logo" BOOLEAN NOT NULL DEFAULT true,
    "show_address" BOOLEAN NOT NULL DEFAULT true,
    "show_phone" BOOLEAN NOT NULL DEFAULT true,
    "show_member_phone" BOOLEAN NOT NULL DEFAULT true,
    "show_discount" BOOLEAN NOT NULL DEFAULT true,
    "show_payments" BOOLEAN NOT NULL DEFAULT false,
    "show_balance" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "invoice_templates_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "invoice_templates_paper_chk" CHECK ("paper" IN ('A4', 'RECEIPT')),
    CONSTRAINT "invoice_templates_language_chk" CHECK ("language" IN ('SCREEN', 'AR', 'EN'))
);

-- CreateTable
CREATE TABLE "finance_settings" (
    "branch_id" UUID NOT NULL,
    "asset_min_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "budget_warn_percent" SMALLINT NOT NULL DEFAULT 80,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "finance_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "finance_settings_min_cost_chk" CHECK ("asset_min_cost" >= 0),
    CONSTRAINT "finance_settings_warn_chk" CHECK ("budget_warn_percent" BETWEEN 1 AND 100)
);

-- CreateTable
CREATE TABLE "bank_statements" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "account_code" TEXT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "opening_balance" DECIMAL(14,2) NOT NULL,
    "closing_balance" DECIMAL(14,2) NOT NULL,
    "note" VARCHAR(500),
    "status" VARCHAR(6) NOT NULL DEFAULT 'OPEN',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "close_note" VARCHAR(500),
    "difference" DECIMAL(14,2),

    CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bank_statements_days_chk" CHECK ("ends_on" >= "starts_on"),
    CONSTRAINT "bank_statements_status_chk" CHECK ("status" IN ('OPEN', 'CLOSED')),
    -- A closed statement says who closed it and the difference they accepted; an open one says neither.
    CONSTRAINT "bank_statements_closed_chk" CHECK (("status" = 'CLOSED') = ("closed_at" IS NOT NULL AND "closed_by_id" IS NOT NULL AND "difference" IS NOT NULL)),
    CONSTRAINT "bank_statements_difference_chk" CHECK ("difference" IS NULL OR "difference" = 0 OR "close_note" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "bank_statement_lines" (
    "id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "booked_on" DATE NOT NULL,
    "description" VARCHAR(200),
    "reference" VARCHAR(80),
    "amount" DECIMAL(14,2) NOT NULL,
    "charge_entry_id" UUID,

    CONSTRAINT "bank_statement_lines_pkey" PRIMARY KEY ("id"),
    -- Above zero came into the account, below zero went out of it.
    CONSTRAINT "bank_statement_lines_amount_chk" CHECK ("amount" <> 0)
);

-- CreateTable
CREATE TABLE "bank_matches" (
    "journal_line_id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "line_id" UUID,
    "group_id" UUID,
    "matched_by_id" UUID NOT NULL,
    "matched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_matches_pkey" PRIMARY KEY ("journal_line_id"),
    -- Tied to a line of the statement, or to other lines of the books that cancel it out.
    CONSTRAINT "bank_matches_side_chk" CHECK (("line_id" IS NULL) = ("group_id" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "asset_categories" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "name_en" VARCHAR(80),
    "life_months" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asset_categories_life_chk" CHECK ("life_months" IS NULL OR "life_months" BETWEEN 1 AND 600)
);

-- CreateTable
CREATE TABLE "fixed_assets" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "asset_no" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category_id" UUID NOT NULL,
    "quantity" SMALLINT NOT NULL DEFAULT 1,
    "serial_no" VARCHAR(80),
    "location" VARCHAR(120),
    "supplier_id" UUID,
    "source" VARCHAR(8) NOT NULL,
    "expense_id" UUID,
    "currency" CHAR(3) NOT NULL,
    "cost" DECIMAL(12,2) NOT NULL,
    "residual" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "opening_depreciation" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "acquired_on" DATE NOT NULL,
    "in_use_from" DATE NOT NULL,
    "depreciates_from" DATE NOT NULL,
    "life_months" SMALLINT,
    "note" VARCHAR(500),
    "status" VARCHAR(8) NOT NULL DEFAULT 'ACTIVE',
    "entry_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "removed_by_id" UUID,
    "removed_at" TIMESTAMPTZ(6),
    "removal_reason" VARCHAR(500),
    "removal_entry_id" UUID,

    CONSTRAINT "fixed_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fixed_assets_quantity_chk" CHECK ("quantity" >= 1),
    CONSTRAINT "fixed_assets_source_chk" CHECK ("source" IN ('EXPENSE', 'OWNED', 'IN_BOOKS')),
    CONSTRAINT "fixed_assets_expense_chk" CHECK (("source" = 'EXPENSE') = ("expense_id" IS NOT NULL)),
    CONSTRAINT "fixed_assets_cost_chk" CHECK ("cost" > 0 AND "residual" >= 0 AND "opening_depreciation" >= 0 AND "residual" + "opening_depreciation" <= "cost"),
    CONSTRAINT "fixed_assets_days_chk" CHECK ("in_use_from" >= "acquired_on" AND EXTRACT(DAY FROM "depreciates_from") = 1),
    CONSTRAINT "fixed_assets_life_chk" CHECK ("life_months" IS NULL OR "life_months" BETWEEN 1 AND 600),
    CONSTRAINT "fixed_assets_status_chk" CHECK ("status" IN ('ACTIVE', 'DISPOSED', 'REMOVED')),
    -- Something already in the books brings no entry of its own; everything else does, and taking it off brings the opposite.
    CONSTRAINT "fixed_assets_entry_chk" CHECK (("source" = 'IN_BOOKS') = ("entry_id" IS NULL)),
    CONSTRAINT "fixed_assets_removal_chk" CHECK (("status" = 'REMOVED') = ("removed_at" IS NOT NULL) AND ("removal_entry_id" IS NOT NULL) = ("status" = 'REMOVED' AND "entry_id" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "asset_maintenance" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ended_on" DATE,
    "next_on" DATE,
    "note" VARCHAR(500) NOT NULL,
    "expense_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_maintenance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asset_maintenance_days_chk" CHECK (("ended_on" IS NULL OR "ended_on" >= "starts_on") AND ("next_on" IS NULL OR "next_on" > "starts_on"))
);

-- CreateTable
CREATE TABLE "asset_disposals" (
    "id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "disposed_on" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "method" "PaymentMethod",
    "payer" VARCHAR(120),
    "reference" VARCHAR(80),
    "reason" VARCHAR(500) NOT NULL,
    "accumulated" DECIMAL(12,2) NOT NULL,
    "gain" DECIMAL(12,2) NOT NULL,
    "status" VARCHAR(8) NOT NULL DEFAULT 'POSTED',
    "cash_session_id" UUID,
    "entry_id" UUID NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "reversal_cash_session_id" UUID,
    "reversal_entry_id" UUID,

    CONSTRAINT "asset_disposals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asset_disposals_kind_chk" CHECK ("kind" IN ('SOLD', 'SCRAPPED')),
    CONSTRAINT "asset_disposals_money_chk" CHECK (("kind" = 'SOLD') = ("amount" > 0 AND "method" IS NOT NULL) AND ("kind" = 'SOLD' OR ("amount" = 0 AND "method" IS NULL)) AND "accumulated" >= 0),
    CONSTRAINT "asset_disposals_status_chk" CHECK ("status" IN ('POSTED', 'REVERSED')),
    CONSTRAINT "asset_disposals_reversal_chk" CHECK (("status" = 'REVERSED') = ("reversal_entry_id" IS NOT NULL)),
    -- Cash names the drawer it went into and, when it is taken back, the one it came out of; nothing else does.
    CONSTRAINT "asset_disposals_drawer_chk" CHECK (("method" IS NOT DISTINCT FROM 'CASH') = ("cash_session_id" IS NOT NULL)),
    CONSTRAINT "asset_disposals_reversal_drawer_chk" CHECK (("reversal_entry_id" IS NOT NULL AND "method" IS NOT DISTINCT FROM 'CASH') = ("reversal_cash_session_id" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "depreciation_runs" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(8) NOT NULL DEFAULT 'POSTED',
    "entry_id" UUID NOT NULL,
    "posted_by_id" UUID NOT NULL,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversed_by_id" UUID,
    "reversed_at" TIMESTAMPTZ(6),
    "reversal_reason" VARCHAR(500),
    "reversal_entry_id" UUID,

    CONSTRAINT "depreciation_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "depreciation_runs_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "depreciation_runs_total_chk" CHECK ("total" > 0),
    CONSTRAINT "depreciation_runs_status_chk" CHECK ("status" IN ('POSTED', 'REVERSED')),
    CONSTRAINT "depreciation_runs_reversal_chk" CHECK (("status" = 'REVERSED') = ("reversal_entry_id" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "depreciation_lines" (
    "run_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "depreciation_lines_pkey" PRIMARY KEY ("run_id", "asset_id"),
    CONSTRAINT "depreciation_lines_amount_chk" CHECK ("amount" > 0)
);

-- CreateTable
CREATE TABLE "expense_budgets" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "category_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "expense_budgets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expense_budgets_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "expense_budgets_amount_chk" CHECK ("amount" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "bank_statements_branch_id_account_code_ends_on_key" ON "bank_statements"("branch_id", "account_code", "ends_on");
CREATE UNIQUE INDEX "bank_statement_lines_charge_entry_id_key" ON "bank_statement_lines"("charge_entry_id");
CREATE UNIQUE INDEX "bank_statement_lines_statement_id_line_no_key" ON "bank_statement_lines"("statement_id", "line_no");
CREATE INDEX "bank_matches_statement_id_idx" ON "bank_matches"("statement_id");
CREATE INDEX "bank_matches_line_id_idx" ON "bank_matches"("line_id");
CREATE UNIQUE INDEX "fixed_assets_entry_id_key" ON "fixed_assets"("entry_id");
CREATE UNIQUE INDEX "fixed_assets_removal_entry_id_key" ON "fixed_assets"("removal_entry_id");
CREATE UNIQUE INDEX "fixed_assets_branch_id_asset_no_key" ON "fixed_assets"("branch_id", "asset_no");
CREATE INDEX "fixed_assets_branch_id_status_idx" ON "fixed_assets"("branch_id", "status");
CREATE INDEX "fixed_assets_category_id_idx" ON "fixed_assets"("category_id");
CREATE INDEX "fixed_assets_expense_id_idx" ON "fixed_assets"("expense_id");
CREATE INDEX "fixed_assets_supplier_id_idx" ON "fixed_assets"("supplier_id");
CREATE INDEX "asset_maintenance_asset_id_starts_on_idx" ON "asset_maintenance"("asset_id", "starts_on");
CREATE INDEX "asset_maintenance_expense_id_idx" ON "asset_maintenance"("expense_id");
-- Something is at the workshop once at a time.
CREATE UNIQUE INDEX "asset_maintenance_one_open_key" ON "asset_maintenance"("asset_id") WHERE "ended_on" IS NULL;
CREATE UNIQUE INDEX "asset_disposals_entry_id_key" ON "asset_disposals"("entry_id");
CREATE UNIQUE INDEX "asset_disposals_reversal_entry_id_key" ON "asset_disposals"("reversal_entry_id");
CREATE INDEX "asset_disposals_asset_id_idx" ON "asset_disposals"("asset_id");
CREATE INDEX "asset_disposals_cash_session_id_idx" ON "asset_disposals"("cash_session_id");
CREATE INDEX "asset_disposals_reversal_cash_session_id_idx" ON "asset_disposals"("reversal_cash_session_id");
-- Something is sold or written off once.
CREATE UNIQUE INDEX "asset_disposals_one_posted_key" ON "asset_disposals"("asset_id") WHERE "status" = 'POSTED';
CREATE UNIQUE INDEX "depreciation_runs_entry_id_key" ON "depreciation_runs"("entry_id");
CREATE UNIQUE INDEX "depreciation_runs_reversal_entry_id_key" ON "depreciation_runs"("reversal_entry_id");
CREATE INDEX "depreciation_runs_branch_id_month_idx" ON "depreciation_runs"("branch_id", "month");
-- A month is depreciated once.
CREATE UNIQUE INDEX "depreciation_runs_one_posted_key" ON "depreciation_runs"("branch_id", "month") WHERE "status" = 'POSTED';
CREATE INDEX "depreciation_lines_asset_id_idx" ON "depreciation_lines"("asset_id");
CREATE UNIQUE INDEX "expense_budgets_branch_id_month_category_id_key" ON "expense_budgets"("branch_id", "month", "category_id");
CREATE INDEX "expense_budgets_category_id_idx" ON "expense_budgets"("category_id");

-- AddForeignKey
ALTER TABLE "invoice_templates" ADD CONSTRAINT "invoice_templates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_account_code_fkey" FOREIGN KEY ("account_code") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "bank_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_charge_entry_id_fkey" FOREIGN KEY ("charge_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_matches" ADD CONSTRAINT "bank_matches_journal_line_id_fkey" FOREIGN KEY ("journal_line_id") REFERENCES "journal_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_matches" ADD CONSTRAINT "bank_matches_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "bank_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bank_matches" ADD CONSTRAINT "bank_matches_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "bank_statement_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_removal_entry_id_fkey" FOREIGN KEY ("removal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "fixed_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_maintenance" ADD CONSTRAINT "asset_maintenance_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "fixed_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_cash_session_id_fkey" FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_reversal_cash_session_id_fkey" FOREIGN KEY ("reversal_cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "depreciation_runs" ADD CONSTRAINT "depreciation_runs_reversal_entry_id_fkey" FOREIGN KEY ("reversal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "depreciation_lines" ADD CONSTRAINT "depreciation_lines_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "depreciation_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "depreciation_lines" ADD CONSTRAINT "depreciation_lines_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "fixed_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expense_budgets" ADD CONSTRAINT "expense_budgets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expense_budgets" ADD CONSTRAINT "expense_budgets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Four kinds to begin with. Nobody knows their years of use but the club and its accountant, so none is written.
INSERT INTO "asset_categories" ("id", "name_ar", "name_en", "sort_order", "updated_at") VALUES
  (gen_random_uuid(), 'أجهزة رياضية', 'Gym equipment', 10, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'أثاث', 'Furniture', 20, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'أجهزة كهربائية وحواسيب', 'Electrical devices and computers', 30, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تجهيزات المكان', 'Fittings', 40, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('bank.read', 'BRANCH', false),
  ('bank.reconcile', 'BRANCH', false),
  ('asset.read', 'BRANCH', false),
  ('asset.manage', 'BRANCH', false),
  ('asset.dispose', 'BRANCH', false),
  ('asset.depreciate', 'BRANCH', false),
  ('budget.read', 'BRANCH', false),
  ('budget.manage', 'BRANCH', false),
  ('finance.settings.manage', 'ORG', false),
  ('invoice.template.manage', 'ORG', false);
