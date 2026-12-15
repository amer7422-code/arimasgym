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
ALTER TABLE "pos_held_orders"
  ADD COLUMN "claim_token" UUID,
  ADD COLUMN "claimed_by_id" UUID,
  ADD COLUMN "claim_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "consumed_at" TIMESTAMPTZ(6);

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_claimed_by_id_fkey"
  FOREIGN KEY ("claimed_by_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "pos_held_orders_branch_id_consumed_at_created_at_idx"
  ON "pos_held_orders"("branch_id", "consumed_at", "created_at");

CREATE INDEX "pos_held_orders_claim_expires_at_idx"
  ON "pos_held_orders"("claim_expires_at");

ALTER TABLE "pos_held_orders"
  ADD CONSTRAINT "pos_held_orders_claim_state_chk"
  CHECK (
    ("claim_token" IS NULL AND "claimed_by_id" IS NULL AND "claim_expires_at" IS NULL)
    OR
    ("claim_token" IS NOT NULL AND "claimed_by_id" IS NOT NULL AND "claim_expires_at" IS NOT NULL)
  );
