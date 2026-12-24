-- SUB-CANCEL-01: the refunds-and-cancellations section of the subscription settings (owner approved on 2026-12-23,
-- "اعتمد وابدأ"), one WhatsApp automation and one permission.
--   * subscription_settings: cancel_* columns. The defaults keep cancelling as it was: the whole price is credited
--     back, no fee, no time limit, cancelling after visits allowed, no refund in the same step, and a reason required.
--   * WhatsappAutomationTrigger: SUBSCRIPTION_CANCELLED. Like every automation it stays off until the owner picks a
--     template and turns it on.
--   * permission_catalog: subscription.cancel.override (BRANCH). The owner holds it; other roles get it only from Roles.
-- No existing subscription, payment or price changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'subscription.cancel.override';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'subscription.cancel.override';
--   3. DELETE FROM "whatsapp_automations" WHERE "trigger" = 'SUBSCRIPTION_CANCELLED';
--   4. ALTER TABLE "subscription_settings" DROP COLUMN each cancel_* column added below.
--   Enum values cannot be dropped in place: leave SUBSCRIPTION_CANCELLED.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterEnum
ALTER TYPE "WhatsappAutomationTrigger" ADD VALUE 'SUBSCRIPTION_CANCELLED';

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "cancel_credit_mode" VARCHAR(8) NOT NULL DEFAULT 'FULL',
  ADD COLUMN "cancel_fee_type" VARCHAR(8) NOT NULL DEFAULT 'FIXED',
  ADD COLUMN "cancel_fee_value" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cancel_window_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancel_window_days" SMALLINT NOT NULL DEFAULT 14,
  ADD COLUMN "cancel_block_after_visit" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancel_refund_now" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cancel_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'REQUIRED',
  ADD COLUMN "cancel_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[];

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_cancel_credit_mode_chk" CHECK ("cancel_credit_mode" IN ('FULL', 'UNUSED', 'NONE')),
  ADD CONSTRAINT "subscription_settings_cancel_fee_type_chk" CHECK ("cancel_fee_type" IN ('FIXED', 'PERCENT')),
  ADD CONSTRAINT "subscription_settings_cancel_fee_value_chk" CHECK ("cancel_fee_value" >= 0 AND ("cancel_fee_type" <> 'PERCENT' OR "cancel_fee_value" <= 100)),
  ADD CONSTRAINT "subscription_settings_cancel_window_days_chk" CHECK ("cancel_window_days" BETWEEN 0 AND 3650),
  ADD CONSTRAINT "subscription_settings_cancel_reason_mode_chk" CHECK ("cancel_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED'));

-- Ready-made reasons for the existing settings row; the owner edits them in Settings.
UPDATE "subscription_settings"
SET "cancel_reasons" = ARRAY['انتقال أو سفر', 'ظروف صحية', 'ظروف مادية', 'عدم الرضا عن الخدمة', 'خطأ في التسجيل', 'أخرى']::VARCHAR(60)[];

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.cancel.override', 'BRANCH', false);
