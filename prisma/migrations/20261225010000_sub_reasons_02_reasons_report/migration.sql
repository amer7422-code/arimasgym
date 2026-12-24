-- SUB-REASONS-02: the reasons and fees report.
--
--   * permission_catalog: report.reasons.view (BRANCH: open the reasons and fees report for the branches the staff
--     member works in). The owner holds it; other roles get it only from Roles.
--   * subscriptions.discount_amount: the staff discount of a sale (what staff took off the price staff may sell at),
--     kept from this release on. 0 when the sale had no discount; null for sales made before this release, which
--     the report estimates from the list price.
--
-- Rollback (owner's yes first):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'report.reasons.view';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'report.reasons.view';
--   3. ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_discount_amount_chk", DROP COLUMN "discount_amount";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

ALTER TABLE "subscriptions"
  ADD COLUMN "discount_amount" DECIMAL(12,2),
  ADD CONSTRAINT "subscriptions_discount_amount_chk" CHECK ("discount_amount" IS NULL OR "discount_amount" >= 0);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('report.reasons.view', 'BRANCH', false);
