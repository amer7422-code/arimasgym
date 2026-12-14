-- APP-007: branch-shared held POS orders. This table stores parked cart data only;
-- it has no financial or inventory side effects.
CREATE TABLE "pos_held_orders" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "held_by_id" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pos_held_orders_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pos_held_orders_branch_id_created_at_idx"
  ON "pos_held_orders"("branch_id", "created_at");

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_held_by_id_fkey"
  FOREIGN KEY ("held_by_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_payload_object_chk"
  CHECK (jsonb_typeof("payload") = 'object');
