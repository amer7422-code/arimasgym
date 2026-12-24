-- SUB-POINTS-01: Subscription settings → 12. Rewards and points (owner approved the seven proposed decisions on
-- 2026-12-24: «ابنِها بالاقتراحات»). Everything starts off or at zero:
--   * subscription_settings: points off; 0 points for an allowed visit; 100 points buy one free day; points expire
--     365 days after they are earned (0 = never).
--   * plans.points: the points a paid sale of the package earns. 0 on every package until the owner sets it.
--   * members.points_balance: the member's points now, never below 0. Kept with member_point_entries in one
--     transaction, under the member's row lock.
--   * member_point_entries: one line per change. kind SALE, VISIT or ADJUST (a positive manual change) earn points and
--     keep what is left of them in "remaining"; REDEEM, EXPIRE, REVERSE and a negative ADJUST spend them, oldest to
--     expire first. One VISIT line per member per local day.
--   * permission_catalog: member.points.redeem (BRANCH: swap points for free days on the member's subscription) and
--     member.points.adjust (BRANCH: add or take away points by hand, with a reason). The owner holds both; other
--     roles get them only from Roles.
--
-- Rollback (owner's yes first):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('member.points.redeem', 'member.points.adjust');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('member.points.redeem', 'member.points.adjust');
--   3. DROP TABLE "member_point_entries";
--   4. ALTER TABLE "members" DROP CONSTRAINT "members_points_balance_chk", DROP COLUMN "points_balance";
--   5. ALTER TABLE "plans" DROP CONSTRAINT "plans_points_chk", DROP COLUMN "points";
--   6. ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_points_chk",
--      DROP COLUMN "points_enabled", DROP COLUMN "points_per_visit", DROP COLUMN "points_per_free_day",
--      DROP COLUMN "points_expiry_days";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

ALTER TABLE "subscription_settings"
  ADD COLUMN "points_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "points_per_visit" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "points_per_free_day" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "points_expiry_days" SMALLINT NOT NULL DEFAULT 365,
  ADD CONSTRAINT "subscription_settings_points_chk" CHECK (
    "points_per_visit" BETWEEN 0 AND 1000
    AND "points_per_free_day" BETWEEN 1 AND 100000
    AND "points_expiry_days" BETWEEN 0 AND 3650
  );

ALTER TABLE "plans"
  ADD COLUMN "points" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "plans_points_chk" CHECK ("points" BETWEEN 0 AND 100000);

ALTER TABLE "members"
  ADD COLUMN "points_balance" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "members_points_balance_chk" CHECK ("points_balance" >= 0);

CREATE TABLE "member_point_entries" (
  "id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "kind" VARCHAR(8) NOT NULL,
  "points" INTEGER NOT NULL,
  "remaining" INTEGER NOT NULL DEFAULT 0,
  "earned_on" DATE NOT NULL,
  "expires_on" DATE,
  "subscription_id" UUID,
  "reason" VARCHAR(300),
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_point_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_point_entries_chk" CHECK (
    "kind" IN ('SALE', 'VISIT', 'ADJUST', 'REDEEM', 'EXPIRE', 'REVERSE')
    AND "points" <> 0
    AND "remaining" >= 0
    AND "remaining" <= GREATEST("points", 0)
    AND ("points" > 0 OR "kind" IN ('ADJUST', 'REDEEM', 'EXPIRE', 'REVERSE'))
    AND ("points" < 0 OR "kind" IN ('SALE', 'VISIT', 'ADJUST'))
  )
);

CREATE INDEX "member_point_entries_member_id_created_at_idx" ON "member_point_entries"("member_id", "created_at");
CREATE INDEX "member_point_entries_subscription_id_idx" ON "member_point_entries"("subscription_id");
CREATE INDEX "member_point_entries_expiring_idx" ON "member_point_entries"("expires_on") WHERE "remaining" > 0;
CREATE UNIQUE INDEX "member_point_entries_one_visit_a_day_key" ON "member_point_entries"("member_id", "earned_on") WHERE "kind" = 'VISIT';

ALTER TABLE "member_point_entries" ADD CONSTRAINT "member_point_entries_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_point_entries" ADD CONSTRAINT "member_point_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_point_entries" ADD CONSTRAINT "member_point_entries_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('member.points.redeem', 'BRANCH', false),
  ('member.points.adjust', 'BRANCH', false);
