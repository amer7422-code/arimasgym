-- SUB-START-01: Subscription settings → 8. Start and first attendance (owner asked on 2026-12-24 to finish every
-- section of the subscription settings, and sent the reference "سياسة بدء الاشتراك بأول حضور"). Every rule starts
-- off, so selling and the door behave as before:
--   * subscription_settings: how far ahead a sale may start (null = no limit, as today), how far back (31, as today),
--     the first-attendance start by default (off), the most days to wait for it (7), what happens when the member
--     does not come (KEEP_ORIGINAL: the planned dates stay) and the no-show call follow-up (off, 3 days).
--   * plans.first_visit_policy: INHERIT (follow the settings), ON or OFF.
--   * subscriptions: awaiting_first_visit, planned_start_date, first_visit_by (the last day the first attendance
--     still counts), run_days (how many days it runs once started), first_visit_lapse (the policy the sale kept),
--     first_visit_at and no_show_follow_up_at. Existing subscriptions keep their dates.
--   * permission_catalog: subscription.start.override (BRANCH): sell past the start limits. The owner holds it;
--     other roles get it only from Roles.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'subscription.start.override';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'subscription.start.override';
--   3. ALTER TABLE "subscriptions" DROP COLUMN "awaiting_first_visit", DROP COLUMN "planned_start_date",
--      DROP COLUMN "first_visit_by", DROP COLUMN "run_days", DROP COLUMN "first_visit_lapse",
--      DROP COLUMN "first_visit_at", DROP COLUMN "no_show_follow_up_at";
--      a subscription that still waits for its first visit keeps its widest dates.
--   4. ALTER TABLE "plans" DROP COLUMN "first_visit_policy";
--   5. ALTER TABLE "subscription_settings" DROP COLUMN "start_future_max_days", DROP COLUMN "start_past_max_days",
--      DROP COLUMN "first_visit_start", DROP COLUMN "first_visit_wait_days", DROP COLUMN "first_visit_lapse",
--      DROP COLUMN "no_show_follow_up", DROP COLUMN "no_show_days";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

-- AlterTable
ALTER TABLE "subscription_settings"
  ADD COLUMN "start_future_max_days" SMALLINT,
  ADD COLUMN "start_past_max_days" SMALLINT NOT NULL DEFAULT 31,
  ADD COLUMN "first_visit_start" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "first_visit_wait_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "first_visit_lapse" VARCHAR(16) NOT NULL DEFAULT 'KEEP_ORIGINAL',
  ADD COLUMN "no_show_follow_up" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "no_show_days" SMALLINT NOT NULL DEFAULT 3,
  ADD CONSTRAINT "subscription_settings_start_days_chk" CHECK (
    ("start_future_max_days" IS NULL OR "start_future_max_days" BETWEEN 0 AND 365)
    AND "start_past_max_days" BETWEEN 0 AND 31
    AND "first_visit_wait_days" BETWEEN 1 AND 90
    AND "first_visit_lapse" IN ('KEEP_ORIGINAL', 'START_LAST_DAY')
    AND "no_show_days" BETWEEN 1 AND 60
  );

ALTER TABLE "plans"
  ADD COLUMN "first_visit_policy" VARCHAR(8) NOT NULL DEFAULT 'INHERIT',
  ADD CONSTRAINT "plans_first_visit_policy_chk" CHECK ("first_visit_policy" IN ('INHERIT', 'ON', 'OFF'));

ALTER TABLE "subscriptions"
  ADD COLUMN "awaiting_first_visit" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "planned_start_date" DATE,
  ADD COLUMN "first_visit_by" DATE,
  ADD COLUMN "run_days" SMALLINT,
  ADD COLUMN "first_visit_lapse" VARCHAR(16),
  ADD COLUMN "first_visit_at" TIMESTAMPTZ(6),
  ADD COLUMN "no_show_follow_up_at" TIMESTAMPTZ(6),
  ADD CONSTRAINT "subscriptions_first_visit_chk" CHECK (
    NOT "awaiting_first_visit" OR (
      "planned_start_date" IS NOT NULL AND "first_visit_by" IS NOT NULL AND "run_days" IS NOT NULL AND "run_days" > 0
      AND "first_visit_lapse" IN ('KEEP_ORIGINAL', 'START_LAST_DAY')
    )
  );

-- CreateIndex
CREATE INDEX "subscriptions_awaiting_first_visit_first_visit_by_idx" ON "subscriptions"("awaiting_first_visit", "first_visit_by");

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('subscription.start.override', 'BRANCH', false);
