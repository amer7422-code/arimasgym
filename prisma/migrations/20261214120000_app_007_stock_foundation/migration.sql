-- APP-007 phase 2: stock balances and append-only stock movements. Additive only.
-- CreateEnum
CREATE TYPE "StockMovementReason" AS ENUM ('OPENING', 'RECEIVED', 'COUNT_CORRECTION', 'DAMAGED', 'EXPIRED', 'LOST', 'RETURNED', 'OTHER');

-- CreateTable
CREATE TABLE "product_stocks" (
    "product_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "low_stock_threshold" DECIMAL(14,3),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_stocks_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "reason" "StockMovementReason" NOT NULL,
    "delta" DECIMAL(14,3) NOT NULL,
    "balance_after" DECIMAL(14,3) NOT NULL,
    "note" VARCHAR(300),
    "actor_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_stocks_branch_id_idx" ON "product_stocks"("branch_id");

-- CreateIndex
CREATE INDEX "stock_movements_product_id_created_at_idx" ON "stock_movements"("product_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_branch_id_created_at_idx" ON "stock_movements"("branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "product_stocks" ADD CONSTRAINT "product_stocks_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_stocks" ADD CONSTRAINT "product_stocks_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product_stocks"("product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- The balance and every recorded balance can never be negative.
ALTER TABLE "product_stocks" ADD CONSTRAINT "product_stocks_quantity_non_negative" CHECK ("quantity" >= 0);
ALTER TABLE "product_stocks" ADD CONSTRAINT "product_stocks_threshold_non_negative" CHECK ("low_stock_threshold" IS NULL OR "low_stock_threshold" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_balance_non_negative" CHECK ("balance_after" >= 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_delta_nonzero_unless_opening" CHECK ("delta" <> 0 OR "reason" = 'OPENING');

-- A stock row and its movements always belong to the product's own branch.
-- The checks lock the parent row FOR SHARE. That conflicts with the FOR NO KEY UPDATE lock taken when the
-- parent's branch_id changes, so a concurrent branch move waits for this transaction (and then sees its row),
-- or this check waits for the move and re-reads the moved row under READ COMMITTED. A plain
-- EXISTS check or the foreign key's KEY SHARE lock would let both commit.
CREATE FUNCTION stock_branch_matches_product() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "products" WHERE "id" = NEW."product_id" AND "branch_id" = NEW."branch_id" FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'product_stocks.branch_id must match the product''s branch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER product_stocks_branch_matches_product BEFORE INSERT OR UPDATE OF "product_id", "branch_id" ON "product_stocks"
  FOR EACH ROW EXECUTE FUNCTION stock_branch_matches_product();

CREATE FUNCTION stock_movement_branch_matches_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "product_stocks" WHERE "product_id" = NEW."product_id" AND "branch_id" = NEW."branch_id" FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'stock_movements.branch_id must match the stock row''s branch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stock_movements_branch_matches_stock BEFORE INSERT ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION stock_movement_branch_matches_stock();

-- A product that tracks stock cannot move to another branch underneath its stock rows.
CREATE FUNCTION product_branch_locked_by_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     AND EXISTS (SELECT 1 FROM "product_stocks" WHERE "product_id" = OLD."id") THEN
    RAISE EXCEPTION 'a product with stock cannot change branch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER products_branch_locked_by_stock BEFORE UPDATE OF "branch_id" ON "products"
  FOR EACH ROW EXECUTE FUNCTION product_branch_locked_by_stock();

-- Stock movements are append-only, like the journal and the audit log.
CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
