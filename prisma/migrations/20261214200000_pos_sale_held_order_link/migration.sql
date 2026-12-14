-- A recovered cart may produce at most one sale, and idempotent replay must match its source cart.
ALTER TABLE "pos_sales"
  ADD COLUMN "held_order_id" UUID;

CREATE UNIQUE INDEX "pos_sales_held_order_id_key"
  ON "pos_sales"("held_order_id");
