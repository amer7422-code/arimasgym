-- APP-007 phase 3: point-of-sale sales on the existing finance path. Additive; member becomes optional only for POS money.
-- CreateEnum
CREATE TYPE "PosSaleStatus" AS ENUM ('COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PosDiscountType" AS ENUM ('AMOUNT', 'PERCENT');

-- CreateEnum
CREATE TYPE "SalesChannel" AS ENUM ('IN_BRANCH');

-- AlterEnum
ALTER TYPE "InvoiceSource" ADD VALUE 'POS_SALE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StockMovementReason" ADD VALUE 'SALE';
ALTER TYPE "StockMovementReason" ADD VALUE 'SALE_CANCELLED';

-- AlterTable
ALTER TABLE "invoice_lines" ADD COLUMN     "product_id" UUID;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "pos_sale_id" UUID,
ALTER COLUMN "member_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "pos_sale_id" UUID,
ALTER COLUMN "member_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "pos_sale_id" UUID;

-- CreateTable
CREATE TABLE "pos_sales" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "member_id" UUID,
    "channel" "SalesChannel" NOT NULL DEFAULT 'IN_BRANCH',
    "status" "PosSaleStatus" NOT NULL DEFAULT 'COMPLETED',
    "discount_type" "PosDiscountType",
    "discount_value" DECIMAL(12,2),
    "cashier_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(300),
    "cancel_idempotency_key" VARCHAR(100),

    CONSTRAINT "pos_sales_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pos_sales_cashier_id_idempotency_key_key" ON "pos_sales"("cashier_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "pos_sales_branch_id_created_at_idx" ON "pos_sales"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "pos_sales_member_id_idx" ON "pos_sales"("member_id");

-- CreateIndex
CREATE INDEX "invoice_lines_product_id_idx" ON "invoice_lines"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_pos_sale_id_key" ON "invoices"("pos_sale_id");

-- CreateIndex
CREATE INDEX "payments_pos_sale_id_idx" ON "payments"("pos_sale_id");

-- CreateIndex
CREATE INDEX "stock_movements_pos_sale_id_idx" ON "stock_movements"("pos_sale_id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_pos_sale_id_fkey" FOREIGN KEY ("pos_sale_id") REFERENCES "pos_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_pos_sale_id_fkey" FOREIGN KEY ("pos_sale_id") REFERENCES "pos_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_pos_sale_id_fkey" FOREIGN KEY ("pos_sale_id") REFERENCES "pos_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Store sales revenue account (owner decision: separate from membership revenue 4000).
INSERT INTO "ledger_accounts" ("code", "name", "type") VALUES ('4100', 'Store sales revenue', 'REVENUE');

-- A member may be missing only on point-of-sale money (walk-in customer).
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_member_or_pos_sale_chk" CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL);
ALTER TABLE "payments" ADD CONSTRAINT "payments_member_or_pos_sale_chk" CHECK ("member_id" IS NOT NULL OR "pos_sale_id" IS NOT NULL);
-- Exactly the POS_SALE invoices belong to a sale. (Compared as text: the enum value is added in this migration.)
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_pos_sale_source_chk" CHECK (("source"::text = 'POS_SALE') = ("pos_sale_id" IS NOT NULL));
-- Sale stock movements, and only those, name their sale.
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_pos_sale_reason_chk"
  CHECK (("reason"::text IN ('SALE', 'SALE_CANCELLED')) = ("pos_sale_id" IS NOT NULL));

-- Discount and cancellation fields are complete and in range.
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_discount_chk" CHECK (
  ("discount_type" IS NULL AND "discount_value" IS NULL)
  OR ("discount_type" = 'AMOUNT' AND "discount_value" > 0)
  OR ("discount_type" = 'PERCENT' AND "discount_value" > 0 AND "discount_value" < 100)
);
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_cancel_fields_chk" CHECK (
  ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
  AND ("cancelled_at" IS NULL) = ("cancelled_by_id" IS NULL)
  AND ("cancelled_at" IS NULL) = ("cancel_reason" IS NULL)
  AND ("cancelled_at" IS NULL) = ("cancel_idempotency_key" IS NULL)
);

-- A sale's branch, member, cashier, time, discount, channel and idempotency key never change; only its cancellation is recorded later.
CREATE FUNCTION pos_sale_identity_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."member_id" IS DISTINCT FROM OLD."member_id"
     OR NEW."cashier_id" IS DISTINCT FROM OLD."cashier_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
     OR NEW."discount_type" IS DISTINCT FROM OLD."discount_type"
     OR NEW."discount_value" IS DISTINCT FROM OLD."discount_value"
     OR NEW."channel" IS DISTINCT FROM OLD."channel"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key" THEN
    RAISE EXCEPTION 'a point-of-sale sale cannot be re-assigned' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'a cancelled sale cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pos_sales_identity_fixed BEFORE UPDATE ON "pos_sales"
  FOR EACH ROW EXECUTE FUNCTION pos_sale_identity_fixed();
CREATE TRIGGER pos_sales_no_delete BEFORE DELETE ON "pos_sales"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Invoices, payments and stock movements of a sale carry the sale's own branch (and, for money, its member).
-- The sale's branch and member are fixed by the trigger above, so this check cannot race a change.
CREATE FUNCTION pos_sale_row_matches_sale() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  sale_branch uuid;
  sale_member uuid;
BEGIN
  IF NEW."pos_sale_id" IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT "branch_id", "member_id" INTO sale_branch, sale_member FROM "pos_sales" WHERE "id" = NEW."pos_sale_id";
  IF NOT FOUND OR sale_branch <> NEW."branch_id" THEN
    RAISE EXCEPTION '% must carry the branch of its point-of-sale sale', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  -- Nested on purpose: one PL/pgSQL condition is a single SQL expression with no short-circuit, and
  -- stock_movements has no member_id column.
  IF TG_TABLE_NAME IN ('invoices', 'payments') THEN
    IF NEW."member_id" IS DISTINCT FROM sale_member THEN
      RAISE EXCEPTION '% must carry the member of its point-of-sale sale', TG_TABLE_NAME USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER invoices_pos_sale_matches BEFORE INSERT OR UPDATE OF "pos_sale_id", "branch_id", "member_id" ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION pos_sale_row_matches_sale();
CREATE TRIGGER payments_pos_sale_matches BEFORE INSERT OR UPDATE OF "pos_sale_id", "branch_id", "member_id" ON "payments"
  FOR EACH ROW EXECUTE FUNCTION pos_sale_row_matches_sale();
CREATE TRIGGER stock_movements_pos_sale_matches BEFORE INSERT ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION pos_sale_row_matches_sale();

-- Sale attempts settled as "not sold" (POST /pos/sales/attempts/.../resolve). The sale transaction and the
-- settling request take the same per-attempt advisory lock, and a sale whose key is here is refused.
CREATE TABLE "pos_sale_attempt_voids" (
    "cashier_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "branch_id" UUID NOT NULL,
    "voided_by_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_sale_attempt_voids_pkey" PRIMARY KEY ("cashier_id","idempotency_key")
);
ALTER TABLE "pos_sale_attempt_voids" ADD CONSTRAINT "pos_sale_attempt_voids_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- A settled attempt is final: never changed, never deleted, so a voided key can never be reused.
CREATE TRIGGER pos_sale_attempt_voids_append_only BEFORE UPDATE OR DELETE ON "pos_sale_attempt_voids"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
