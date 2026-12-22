-- SUB-TRANSFER-01: the transfers-between-members section of the subscription settings (owner approved on 2026-12-22,
-- "اعتمد وابدأ"), the transfer record, two WhatsApp automations and two permissions.
--   * subscription_settings: transfer_* columns. transfer_enabled starts false, so no subscription can be transferred
--     until the owner turns the section on. The fee starts at 0.
--   * subscription_transfers: one row per transfer, linking the giver's closed subscription to the receiver's new one,
--     with the fee, who pays it and whose sales it counts for.
--   * WhatsappAutomationTrigger: SUBSCRIPTION_TRANSFERRED_OUT (to the giver) and SUBSCRIPTION_TRANSFERRED_IN (to the
--     receiver). Like every automation they stay off until the owner picks a template and turns them on.
--   * permission_catalog: subscription.transfer (BRANCH) and subscription.transfer.override (BRANCH). The owner holds
--     both; other roles get them only from Roles.
-- No existing row, subscription or payment changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.transfer', 'subscription.transfer.override');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('subscription.transfer', 'subscription.transfer.override');
--   3. DELETE FROM "whatsapp_automations" WHERE "trigger" IN ('SUBSCRIPTION_TRANSFERRED_OUT', 'SUBSCRIPTION_TRANSFERRED_IN');
--   4. DROP TABLE "subscription_transfers"; only while it is empty: a transfer that happened closed one subscription
--      and opened another, and dropping the table loses which is which.
--   5. ALTER TABLE "subscription_settings" DROP COLUMN each transfer_* column added below.
--   Enum values cannot be dropped in place: leave SUBSCRIPTION_TRANSFERRED_OUT and SUBSCRIPTION_TRANSFERRED_IN.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_TRANSFERRED_OUT';
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_TRANSFERRED_IN';

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "transfer_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_other_branch" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_min_remaining_days" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "transfer_block_debt" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_no_retransfer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_queue_after_active" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN "transfer_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "transfer_move_trainer_sessions" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_move_guest_passes" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_move_freeze" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_move_services" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_keep_trainer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_fee_type" VARCHAR(10) NOT NULL DEFAULT 'FIXED',
  ADD COLUMN "transfer_fee_value" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "transfer_fee_locked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_fee_payer" VARCHAR(10) NOT NULL DEFAULT 'RECEIVER',
  ADD COLUMN "transfer_fee_credit" VARCHAR(16) NOT NULL DEFAULT 'ORIGINAL_SELLER',
  ADD COLUMN "transfer_fee_in_sales_total" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "transfer_fee_by_seller" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_transfer_min_remaining_days_chk" CHECK ("transfer_min_remaining_days" BETWEEN 0 AND 365),
  ADD CONSTRAINT "subscription_settings_transfer_reason_mode_chk" CHECK ("transfer_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED')),
  ADD CONSTRAINT "subscription_settings_transfer_fee_type_chk" CHECK ("transfer_fee_type" IN ('FIXED', 'PERCENT')),
  ADD CONSTRAINT "subscription_settings_transfer_fee_value_chk" CHECK ("transfer_fee_value" >= 0 AND ("transfer_fee_type" = 'FIXED' OR "transfer_fee_value" <= 100)),
  ADD CONSTRAINT "subscription_settings_transfer_fee_payer_chk" CHECK ("transfer_fee_payer" IN ('RECEIVER', 'GIVER')),
  ADD CONSTRAINT "subscription_settings_transfer_fee_credit_chk" CHECK ("transfer_fee_credit" IN ('ORIGINAL_SELLER', 'TRANSFER_STAFF'));

-- Ready-made reasons for the existing settings row; the owner edits them in Settings.
UPDATE "subscription_settings"
SET "transfer_reasons" = ARRAY['سفر', 'انتقال السكن', 'هدية', 'ظروف صحية', 'ظروف العمل', 'أخرى']::VARCHAR(60)[];

-- CreateTable
CREATE TABLE "subscription_transfers" (
    "id" UUID NOT NULL,
    "from_subscription_id" UUID NOT NULL,
    "to_subscription_id" UUID NOT NULL,
    "from_member_id" UUID NOT NULL,
    "to_member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "remaining_days" INTEGER NOT NULL,
    "fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL,
    "fee_payer_member_id" UUID,
    "credited_seller_id" UUID,
    "journal_entry_id" UUID,
    "reason" VARCHAR(500),
    "override_reason" VARCHAR(500),
    "overridden_rules" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_transfers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_transfers_members_chk" CHECK ("from_member_id" <> "to_member_id"),
    CONSTRAINT "subscription_transfers_fee_chk" CHECK ("fee" >= 0),
    CONSTRAINT "subscription_transfers_remaining_days_chk" CHECK ("remaining_days" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_transfers_from_subscription_id_key" ON "subscription_transfers"("from_subscription_id");
CREATE UNIQUE INDEX "subscription_transfers_to_subscription_id_key" ON "subscription_transfers"("to_subscription_id");
CREATE INDEX "subscription_transfers_from_member_id_idx" ON "subscription_transfers"("from_member_id");
CREATE INDEX "subscription_transfers_to_member_id_idx" ON "subscription_transfers"("to_member_id");
CREATE INDEX "subscription_transfers_branch_id_created_at_idx" ON "subscription_transfers"("branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "subscription_transfers" ADD CONSTRAINT "subscription_transfers_from_subscription_id_fkey" FOREIGN KEY ("from_subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfers" ADD CONSTRAINT "subscription_transfers_to_subscription_id_fkey" FOREIGN KEY ("to_subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfers" ADD CONSTRAINT "subscription_transfers_from_member_id_fkey" FOREIGN KEY ("from_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfers" ADD CONSTRAINT "subscription_transfers_to_member_id_fkey" FOREIGN KEY ("to_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_transfers" ADD CONSTRAINT "subscription_transfers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.transfer', 'BRANCH', false),
  ('subscription.transfer.override', 'BRANCH', false);
