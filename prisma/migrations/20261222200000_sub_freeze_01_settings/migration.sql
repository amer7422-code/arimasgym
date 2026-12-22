-- SUB-FREEZE-01: the freeze section of the subscription settings, and one permission.
--   * subscription_settings: freeze_default_max_days, freeze_min_days_enabled, freeze_min_days, freeze_max_count,
--     freeze_block_last_days, freeze_reason_mode, freeze_reasons, freeze_backdate_reason_required,
--     freeze_exhausted_alert. Every rule starts off (or 0), so freezing behaves exactly as before.
--   * permission_catalog: subscription.freeze.override (BRANCH): freeze past the count, last-days and minimum rules
--     with a written reason. The owner holds it; other roles get it only from Roles.
-- No existing row or subscription changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'subscription.freeze.override';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'subscription.freeze.override';
--   3. ALTER TABLE "subscription_settings" DROP COLUMN "freeze_default_max_days", DROP COLUMN "freeze_min_days_enabled",
--      DROP COLUMN "freeze_min_days", DROP COLUMN "freeze_max_count", DROP COLUMN "freeze_block_last_days",
--      DROP COLUMN "freeze_reason_mode", DROP COLUMN "freeze_reasons", DROP COLUMN "freeze_backdate_reason_required",
--      DROP COLUMN "freeze_exhausted_alert";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

ALTER TABLE "subscription_settings"
  ADD COLUMN "freeze_default_max_days" SMALLINT NOT NULL DEFAULT 30,
  ADD COLUMN "freeze_min_days_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "freeze_min_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "freeze_max_count" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "freeze_block_last_days" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "freeze_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN "freeze_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "freeze_backdate_reason_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "freeze_exhausted_alert" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_freeze_default_max_days_chk" CHECK ("freeze_default_max_days" BETWEEN 0 AND 365),
  ADD CONSTRAINT "subscription_settings_freeze_min_days_chk" CHECK ("freeze_min_days" BETWEEN 1 AND 90),
  ADD CONSTRAINT "subscription_settings_freeze_max_count_chk" CHECK ("freeze_max_count" BETWEEN 0 AND 20),
  ADD CONSTRAINT "subscription_settings_freeze_block_last_days_chk" CHECK ("freeze_block_last_days" BETWEEN 0 AND 60),
  ADD CONSTRAINT "subscription_settings_freeze_reason_mode_chk" CHECK ("freeze_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED'));

-- Ready-made reasons for the existing settings row; the owner edits them in Settings.
UPDATE "subscription_settings"
SET "freeze_reasons" = ARRAY['سفر', 'مرض', 'إصابة', 'عمل', 'دراسة', 'أخرى']::VARCHAR(60)[];

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.freeze.override', 'BRANCH', false);
