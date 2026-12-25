-- PKG-DAYS-01: a package may limit how many days the member attends.
--
--   * plans.visit_days_limit + visit_days_period (WEEK, MONTH, SUBSCRIPTION): both null = no limit, which is what every
--     existing package gets.
--   * subscriptions: the same two, copied from the package when it is sold. Existing subscriptions get null, so nothing
--     changes for them. 0 is allowed here only: a transferred subscription whose days are all used.
--   * subscription_settings.visit_days_enabled (true): the club-wide switch. Off, the package form hides the field and
--     the door does not count days.
--   * AccessReason VISIT_DAYS_USED: the door's answer when the days are used up.
--   * An index for reading a subscription's entries.
--
-- Rollback (owner's yes first):
--   ALTER TABLE "plans" DROP CONSTRAINT "plans_visit_days_chk", DROP COLUMN "visit_days_limit", DROP COLUMN "visit_days_period";
--   ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_visit_days_chk", DROP COLUMN "visit_days_limit", DROP COLUMN "visit_days_period";
--   ALTER TABLE "subscription_settings" DROP COLUMN "visit_days_enabled";
--   DROP INDEX "access_decisions_subscription_id_decided_at_idx";
--   The enum value "AccessReason"."VISIT_DAYS_USED" cannot be dropped in place; it stays unused. Decisions already
--   recorded with it must be kept, so the previous release may only be deployed while no such row exists.

ALTER TYPE "AccessReason" ADD VALUE IF NOT EXISTS 'VISIT_DAYS_USED';

ALTER TABLE "plans"
  ADD COLUMN "visit_days_limit" SMALLINT,
  ADD COLUMN "visit_days_period" VARCHAR(12),
  ADD CONSTRAINT "plans_visit_days_chk" CHECK (
    ("visit_days_limit" IS NULL AND "visit_days_period" IS NULL)
    OR ("visit_days_limit" IS NOT NULL AND "visit_days_limit" >= 1
        AND "visit_days_period" IS NOT NULL AND "visit_days_period" IN ('WEEK', 'MONTH', 'SUBSCRIPTION'))
  );

ALTER TABLE "subscriptions"
  ADD COLUMN "visit_days_limit" SMALLINT,
  ADD COLUMN "visit_days_period" VARCHAR(12),
  ADD CONSTRAINT "subscriptions_visit_days_chk" CHECK (
    ("visit_days_limit" IS NULL AND "visit_days_period" IS NULL)
    OR ("visit_days_limit" IS NOT NULL AND "visit_days_limit" >= 0
        AND "visit_days_period" IS NOT NULL AND "visit_days_period" IN ('WEEK', 'MONTH', 'SUBSCRIPTION'))
  );

ALTER TABLE "subscription_settings"
  ADD COLUMN "visit_days_enabled" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "access_decisions_subscription_id_decided_at_idx" ON "access_decisions"("subscription_id", "decided_at");
