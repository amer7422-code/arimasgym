-- A confirmed held cart remains recoverable from another authorized device until sold or discarded.
ALTER TABLE "pos_held_orders"
  ADD COLUMN "finalized_at" TIMESTAMPTZ(6),
  ADD COLUMN "finalized_status" VARCHAR(16),
  ADD COLUMN "finalized_by_id" UUID;

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_finalized_by_id_fkey"
  FOREIGN KEY ("finalized_by_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_finalized_state_chk"
  CHECK (
    ("finalized_at" IS NULL AND "finalized_status" IS NULL AND "finalized_by_id" IS NULL)
    OR
    ("finalized_at" IS NOT NULL AND "finalized_status" IN ('SOLD', 'DISCARDED') AND "finalized_by_id" IS NOT NULL)
  );

CREATE INDEX "pos_held_orders_branch_id_finalized_at_created_at_idx"
  ON "pos_held_orders"("branch_id", "finalized_at", "created_at");
