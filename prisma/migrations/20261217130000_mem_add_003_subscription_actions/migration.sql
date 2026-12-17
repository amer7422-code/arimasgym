-- MEM-ADD-003: subscription actions. A SUSPENDED status, two subscription settings and five permissions.
--   * SubscriptionStatus gains SUSPENDED (stopped by staff, no entry, dates unchanged).
--   * subscription_settings.freeze_backdate_max_days, subscription_settings.expiring_window_days.
--   * permission_catalog: subscription.edit, subscription.seller.update, subscription.activation,
--     subscription.freeze.backdate, subscription.expiring.manage.
--
-- Rollback:
--   1. UPDATE "subscriptions" SET "status" = 'ACTIVE' WHERE "status" = 'SUSPENDED';
--   2. DELETE FROM "role_permission_settings" WHERE "permission" IN ('subscription.edit', 'subscription.seller.update',
--      'subscription.activation', 'subscription.freeze.backdate', 'subscription.expiring.manage');
--   3. DELETE FROM "permission_catalog" WHERE "code" IN (the same five codes);
--   4. ALTER TABLE "subscription_settings" DROP COLUMN "freeze_backdate_max_days", DROP COLUMN "expiring_window_days";
--   5. The enum value stays (PostgreSQL cannot drop one); the previous release never writes it.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 3 comes
-- before the code rollback is deployed.

ALTER TYPE "SubscriptionStatus" ADD VALUE 'SUSPENDED';

ALTER TABLE "subscription_settings"
  ADD COLUMN "freeze_backdate_max_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "expiring_window_days" SMALLINT NOT NULL DEFAULT 7;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_freeze_backdate_chk" CHECK ("freeze_backdate_max_days" BETWEEN 0 AND 60),
  ADD CONSTRAINT "subscription_settings_expiring_window_chk" CHECK ("expiring_window_days" BETWEEN 1 AND 90);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.edit', 'BRANCH', false),
  ('subscription.seller.update', 'BRANCH', false),
  ('subscription.activation', 'BRANCH', false),
  ('subscription.freeze.backdate', 'BRANCH', false),
  ('subscription.expiring.manage', 'BRANCH', false);
