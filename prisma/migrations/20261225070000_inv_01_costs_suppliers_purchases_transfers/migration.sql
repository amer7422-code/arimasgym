-- INV-01: cost price, suppliers, purchases and transfers between branches (owner approved the build on 2026-12-25,
-- "ابنِ المخزون", after being shown that it adds tables and that nothing is pushed before they approve).
--   * product_stocks.cost_price: the average cost of one base unit, empty until a purchase or a person sets it.
--   * stock_movements: the cost of one base unit when the movement happened, and the purchase or transfer it belongs
--     to. Three new reasons: PURCHASE_CANCELLED, TRANSFER_OUT and TRANSFER_IN. Older movements keep no cost.
--   * suppliers: one list for the club; a supplier is switched off, never deleted.
--   * purchases and purchase_lines: goods received. Cancelling one takes its goods back out; no row is deleted.
--   * stock_transfers and stock_transfer_lines: goods sent from one branch and received, or returned, later.
--   * expenses.purchase_id: a payment to a supplier is an expense, so the approval limit, the drawer and the ledger work
--     as they do for every expense. No purchase or transfer writes a journal entry.
--   * ledger_accounts 5270 and one ready category, "بضاعة للبيع", for those payments.
--   * permission_catalog: stock.cost.read, stock.transfer, purchase.read, purchase.record, purchase.cancel and
--     supplier.manage (BRANCH).
-- No existing row changes.
--
-- Rollback (only while no purchase, transfer or supplier payment is recorded):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('stock.cost.read', 'stock.transfer', 'purchase.read',
--      'purchase.record', 'purchase.cancel', 'supplier.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "expense_categories" WHERE "account_code" = '5270'; DELETE FROM "ledger_accounts" WHERE "code" = '5270';
--   3. ALTER TABLE "expenses" DROP COLUMN "purchase_id"; ALTER TABLE "stock_movements" DROP COLUMN "unit_cost",
--      DROP COLUMN "purchase_id", DROP COLUMN "transfer_id"; ALTER TABLE "product_stocks" DROP COLUMN "cost_price";
--   4. DROP TABLE "purchase_lines", "purchases", "suppliers", "stock_transfer_lines", "stock_transfers";
--   The three enum values stay; PostgreSQL cannot remove them and nothing uses them.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterEnum
ALTER TYPE "StockMovementReason" ADD VALUE 'PURCHASE_CANCELLED';
ALTER TYPE "StockMovementReason" ADD VALUE 'TRANSFER_OUT';
ALTER TYPE "StockMovementReason" ADD VALUE 'TRANSFER_IN';

INSERT INTO "ledger_accounts" ("code", "name", "type", "parent_code", "sort_order") VALUES
  ('5270', 'Goods for resale', 'EXPENSE', '5', 95);

-- AlterTable
ALTER TABLE "product_stocks" ADD COLUMN "cost_price" DECIMAL(14,4);
ALTER TABLE "product_stocks" ADD CONSTRAINT "product_stocks_cost_non_negative" CHECK ("cost_price" IS NULL OR "cost_price" >= 0);

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN "unit_cost" DECIMAL(14,4),
ADD COLUMN "purchase_id" UUID,
ADD COLUMN "transfer_id" UUID;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN "purchase_id" UUID;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(40),
    "note" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "purchase_no" VARCHAR(60) NOT NULL,
    "supplier_id" UUID,
    "supplier_invoice_no" VARCHAR(80),
    "purchased_on" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "note" VARCHAR(500),
    "status" VARCHAR(10) NOT NULL DEFAULT 'RECEIVED',
    "recorded_by_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(500),

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "purchases_total_chk" CHECK ("total" >= 0),
    CONSTRAINT "purchases_status_chk" CHECK ("status" IN ('RECEIVED', 'CANCELLED')),
    CONSTRAINT "purchases_cancel_chk" CHECK (
      ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
      AND ("cancelled_at" IS NULL) = ("cancelled_by_id" IS NULL)
      AND ("cancelled_at" IS NULL) = ("cancel_reason" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "purchase_lines" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "factor" DECIMAL(12,3) NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "base_quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "purchase_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "purchase_lines_amounts_chk" CHECK ("factor" > 0 AND "quantity" > 0 AND "base_quantity" > 0 AND "unit_cost" >= 0 AND "line_total" >= 0)
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "transfer_no" VARCHAR(60) NOT NULL,
    "from_branch_id" UUID NOT NULL,
    "to_branch_id" UUID NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'SENT',
    "note" VARCHAR(500),
    "sent_by_id" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(500),

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_transfers_status_chk" CHECK ("status" IN ('SENT', 'RECEIVED', 'CANCELLED')),
    CONSTRAINT "stock_transfers_branches_chk" CHECK ("from_branch_id" <> "to_branch_id"),
    CONSTRAINT "stock_transfers_decided_chk" CHECK (
      ("status" = 'SENT') = ("decided_at" IS NULL) AND ("decided_at" IS NULL) = ("decided_by_id" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "stock_transfer_lines" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "product_id" UUID NOT NULL,
    "to_product_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,4),

    CONSTRAINT "stock_transfer_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_transfer_lines_quantity_chk" CHECK ("quantity" > 0)
);

-- CreateIndex
CREATE INDEX "stock_movements_purchase_id_idx" ON "stock_movements"("purchase_id");
CREATE INDEX "stock_movements_transfer_id_idx" ON "stock_movements"("transfer_id");
CREATE INDEX "expenses_purchase_id_idx" ON "expenses"("purchase_id");
CREATE INDEX "suppliers_is_active_name_idx" ON "suppliers"("is_active", "name");
CREATE UNIQUE INDEX "purchases_branch_id_purchase_no_key" ON "purchases"("branch_id", "purchase_no");
CREATE INDEX "purchases_branch_id_purchased_on_idx" ON "purchases"("branch_id", "purchased_on");
CREATE INDEX "purchases_supplier_id_idx" ON "purchases"("supplier_id");
CREATE UNIQUE INDEX "purchase_lines_purchase_id_line_no_key" ON "purchase_lines"("purchase_id", "line_no");
CREATE UNIQUE INDEX "purchase_lines_purchase_id_product_id_key" ON "purchase_lines"("purchase_id", "product_id");
CREATE INDEX "purchase_lines_product_id_idx" ON "purchase_lines"("product_id");
CREATE UNIQUE INDEX "stock_transfers_from_branch_id_transfer_no_key" ON "stock_transfers"("from_branch_id", "transfer_no");
CREATE INDEX "stock_transfers_to_branch_id_status_idx" ON "stock_transfers"("to_branch_id", "status");
CREATE INDEX "stock_transfers_from_branch_id_sent_at_idx" ON "stock_transfers"("from_branch_id", "sent_at");
CREATE UNIQUE INDEX "stock_transfer_lines_transfer_id_line_no_key" ON "stock_transfer_lines"("transfer_id", "line_no");
CREATE UNIQUE INDEX "stock_transfer_lines_transfer_id_product_id_key" ON "stock_transfer_lines"("transfer_id", "product_id");
CREATE INDEX "stock_transfer_lines_product_id_idx" ON "stock_transfer_lines"("product_id");
CREATE INDEX "stock_transfer_lines_to_product_id_idx" ON "stock_transfer_lines"("to_product_id");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_lines" ADD CONSTRAINT "purchase_lines_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_from_branch_id_fkey" FOREIGN KEY ("from_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_to_branch_id_fkey" FOREIGN KEY ("to_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_transfer_lines" ADD CONSTRAINT "stock_transfer_lines_to_product_id_fkey" FOREIGN KEY ("to_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A movement names its purchase or its transfer only for the reasons that have one. (Compared as text: the values are
-- added in this migration.)
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_purchase_reason_chk" CHECK (
  ("purchase_id" IS NULL OR "reason"::text IN ('RECEIVED', 'PURCHASE_CANCELLED'))
  AND ("reason"::text <> 'PURCHASE_CANCELLED' OR "purchase_id" IS NOT NULL)
);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_transfer_reason_chk"
  CHECK (("reason"::text IN ('TRANSFER_OUT', 'TRANSFER_IN')) = ("transfer_id" IS NOT NULL));

-- Purchases and transfers are cancelled, never deleted.
CREATE TRIGGER purchases_no_delete BEFORE DELETE ON "purchases" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER purchase_lines_immutable BEFORE UPDATE OR DELETE ON "purchase_lines" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER stock_transfers_no_delete BEFORE DELETE ON "stock_transfers" FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- The ready category for paying suppliers. The owner renames it or switches it off from Settings.
INSERT INTO "expense_categories" ("id", "name_ar", "name_en", "account_code", "sort_order", "updated_at") VALUES
  (gen_random_uuid(), 'بضاعة للبيع', 'Goods for resale', '5270', 75, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('stock.cost.read', 'BRANCH', false),
  ('stock.transfer', 'BRANCH', false),
  ('purchase.read', 'BRANCH', false),
  ('purchase.record', 'BRANCH', false),
  ('purchase.cancel', 'BRANCH', false),
  ('supplier.manage', 'BRANCH', false);
