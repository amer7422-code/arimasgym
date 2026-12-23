-- SUB-CHANGE-01: the upgrade-and-change-between-packages section of the subscription settings (owner approved on
-- 2026-12-23, "نعم وضيف ايضا", with the additions from the owner's screenshots), the change record, one WhatsApp
-- automation and two permissions.
--   * subscription_settings: change_* columns. Upgrades and downgrades both start off, so no subscription can be
--     changed until the owner turns one on. The fee starts at 0 and every limit at "none".
--   * plans: change_upgrade_days and change_downgrade_days, a package's own days for a change after payment. Null
--     (every existing package) uses the settings' days.
--   * subscriptions: change_count, the package changes a subscription went through. 0 for every existing one.
--   * subscription_changes: one row per change, linking the closed subscription to the new one, with the credit, fee
--     and new price.
--   * WhatsappAutomationTrigger: SUBSCRIPTION_CHANGED. Like every automation it stays off until the owner picks a
--     template and turns it on.
--   * permission_catalog: subscription.change (BRANCH) and subscription.change.override (BRANCH). The owner holds both;
--     other roles get them only from Roles.
-- No existing subscription, payment or price changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.change', 'subscription.change.override');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('subscription.change', 'subscription.change.override');
--   3. DELETE FROM "whatsapp_automations" WHERE "trigger" = 'SUBSCRIPTION_CHANGED';
--   4. DROP TABLE "subscription_changes"; only while it is empty: a change that happened closed one subscription and
--      opened another, and dropping the table loses which is which.
--   5. ALTER TABLE "subscriptions" DROP COLUMN "change_count";
--   6. ALTER TABLE "plans" DROP COLUMN "change_upgrade_days", DROP COLUMN "change_downgrade_days";
--   7. ALTER TABLE "subscription_settings" DROP COLUMN each change_* column added below.
--   Enum values cannot be dropped in place: leave SUBSCRIPTION_CHANGED.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_CHANGED';

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "change_upgrade_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "change_downgrade_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "change_credit_mode" VARCHAR(8) NOT NULL DEFAULT 'PAID',
  ADD COLUMN "change_transferred_credit" VARCHAR(16) NOT NULL DEFAULT 'TRANSFER_FEE',
  ADD COLUMN "change_start_mode" VARCHAR(12) NOT NULL DEFAULT 'TODAY_FULL',
  ADD COLUMN "change_fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "change_downgrade_excess" VARCHAR(16) NOT NULL DEFAULT 'FORFEIT',
  ADD COLUMN "change_max_count" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "change_lock_edit" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "change_window_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "change_upgrade_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "change_downgrade_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "change_stage_type_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD COLUMN "change_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN "change_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "change_commission" VARCHAR(16) NOT NULL DEFAULT 'ORIGINAL_SELLER',
  ADD COLUMN "change_history_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "change_history_threshold" SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_change_credit_mode_chk" CHECK ("change_credit_mode" IN ('PAID', 'LIST', 'NONE')),
  ADD CONSTRAINT "subscription_settings_change_transferred_credit_chk" CHECK ("change_transferred_credit" IN ('TRANSFER_FEE', 'ORIGINAL_PAID')),
  ADD CONSTRAINT "subscription_settings_change_start_mode_chk" CHECK ("change_start_mode" IN ('TODAY_FULL', 'KEEP_END')),
  ADD CONSTRAINT "subscription_settings_change_fee_chk" CHECK ("change_fee" >= 0),
  ADD CONSTRAINT "subscription_settings_change_downgrade_excess_chk" CHECK ("change_downgrade_excess" IN ('FORFEIT', 'MEMBER_BALANCE')),
  ADD CONSTRAINT "subscription_settings_change_max_count_chk" CHECK ("change_max_count" BETWEEN 0 AND 100),
  ADD CONSTRAINT "subscription_settings_change_days_chk" CHECK ("change_upgrade_days" BETWEEN 0 AND 3650 AND "change_downgrade_days" BETWEEN 0 AND 3650),
  ADD CONSTRAINT "subscription_settings_change_reason_mode_chk" CHECK ("change_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED')),
  ADD CONSTRAINT "subscription_settings_change_commission_chk" CHECK ("change_commission" IN ('ORIGINAL_SELLER', 'CHANGE_STAFF')),
  ADD CONSTRAINT "subscription_settings_change_history_threshold_chk" CHECK ("change_history_threshold" BETWEEN 0 AND 100);

-- Ready-made reasons for the existing settings row; the owner edits them in Settings.
UPDATE "subscription_settings"
SET "change_reasons" = ARRAY['رغبة العضو', 'تغيير الهدف التدريبي', 'عرض خاص', 'ظروف مادية', 'أخرى']::VARCHAR(60)[];

ALTER TABLE "plans"
  ADD COLUMN "change_upgrade_days" SMALLINT,
  ADD COLUMN "change_downgrade_days" SMALLINT;

ALTER TABLE "plans"
  ADD CONSTRAINT "plans_change_days_chk" CHECK (
    ("change_upgrade_days" IS NULL OR "change_upgrade_days" BETWEEN 0 AND 3650)
    AND ("change_downgrade_days" IS NULL OR "change_downgrade_days" BETWEEN 0 AND 3650)
  );

ALTER TABLE "subscriptions" ADD COLUMN "change_count" SMALLINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "subscription_changes" (
    "id" UUID NOT NULL,
    "from_subscription_id" UUID NOT NULL,
    "to_subscription_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "direction" VARCHAR(10) NOT NULL,
    "from_plan_id" UUID NOT NULL,
    "to_plan_id" UUID NOT NULL,
    "credit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "fee" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "new_price" DECIMAL(12,2) NOT NULL,
    "excess" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "excess_to_balance" BOOLEAN NOT NULL DEFAULT false,
    "currency" CHAR(3) NOT NULL,
    "reason" VARCHAR(500),
    "override_reason" VARCHAR(500),
    "overridden_rules" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_changes_direction_chk" CHECK ("direction" IN ('UPGRADE', 'DOWNGRADE')),
    CONSTRAINT "subscription_changes_amounts_chk" CHECK ("credit" >= 0 AND "fee" >= 0 AND "new_price" >= 0 AND "excess" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_changes_from_subscription_id_key" ON "subscription_changes"("from_subscription_id");
CREATE UNIQUE INDEX "subscription_changes_to_subscription_id_key" ON "subscription_changes"("to_subscription_id");
CREATE INDEX "subscription_changes_member_id_created_at_idx" ON "subscription_changes"("member_id", "created_at");
CREATE INDEX "subscription_changes_branch_id_created_at_idx" ON "subscription_changes"("branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "subscription_changes" ADD CONSTRAINT "subscription_changes_from_subscription_id_fkey" FOREIGN KEY ("from_subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_changes" ADD CONSTRAINT "subscription_changes_to_subscription_id_fkey" FOREIGN KEY ("to_subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_changes" ADD CONSTRAINT "subscription_changes_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "subscription_changes" ADD CONSTRAINT "subscription_changes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.change', 'BRANCH', false),
  ('subscription.change.override', 'BRANCH', false);
