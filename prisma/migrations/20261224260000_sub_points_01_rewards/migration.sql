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
--   * Matched to the owner's reference picture («طابق الصورة», 24 Dec), all off as well:
--     - renewals: a sale while the member still has a running or coming subscription earns the package's points only
--       with points_renewal_enabled, and only within points_renewal_days of that subscription's end (0 = any time);
--     - reminders: the renewal reminder messages add the member's points when points_reminder_enabled;
--     - invitations: the inviter earns points_per_invite when the invited friend buys a first paid subscription, with
--       points_invite_enabled;
--     - point_discount_rates: "N points = an amount" for one currency. A sale may take points off its price at the
--       active rate of its currency (permission member.points.redeem); subscriptions keep points_used and
--       points_discount, and a cancel gives those points back (RETURN).
--   * permission_catalog: member.points.redeem (BRANCH: swap points for free days on the member's subscription) and
--     member.points.adjust (BRANCH: add or take away points by hand, with a reason). The owner holds both; other
--     roles get them only from Roles.
--
-- Rollback (owner's yes first):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('member.points.redeem', 'member.points.adjust');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('member.points.redeem', 'member.points.adjust');
--   3. DROP TABLE "member_point_entries"; DROP TABLE "point_discount_rates";
--      ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_points_used_chk", DROP COLUMN "points_used",
--      DROP COLUMN "points_discount";
--   4. ALTER TABLE "members" DROP CONSTRAINT "members_points_balance_chk", DROP COLUMN "points_balance";
--   5. ALTER TABLE "plans" DROP CONSTRAINT "plans_points_chk", DROP COLUMN "points";
--   6. ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_points_chk",
--      DROP COLUMN "points_enabled", DROP COLUMN "points_per_visit", DROP COLUMN "points_per_free_day",
--      DROP COLUMN "points_expiry_days", DROP COLUMN "points_renewal_enabled", DROP COLUMN "points_renewal_days",
--      DROP COLUMN "points_reminder_enabled", DROP COLUMN "points_invite_enabled", DROP COLUMN "points_per_invite";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

ALTER TABLE "subscription_settings"
  ADD COLUMN "points_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "points_per_visit" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "points_per_free_day" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN "points_expiry_days" SMALLINT NOT NULL DEFAULT 365,
  ADD COLUMN "points_renewal_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "points_renewal_days" SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN "points_reminder_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "points_invite_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "points_per_invite" INTEGER NOT NULL DEFAULT 100,
  ADD CONSTRAINT "subscription_settings_points_chk" CHECK (
    "points_per_visit" BETWEEN 0 AND 1000
    AND "points_per_free_day" BETWEEN 1 AND 100000
    AND "points_expiry_days" BETWEEN 0 AND 3650
    AND "points_renewal_days" BETWEEN 0 AND 90
    AND "points_per_invite" BETWEEN 1 AND 100000
  );

ALTER TABLE "subscriptions"
  ADD COLUMN "points_used" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "points_discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT "subscriptions_points_used_chk" CHECK ("points_used" >= 0 AND "points_discount" >= 0);

CREATE TABLE "point_discount_rates" (
  "id" UUID NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "points" INTEGER NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "point_discount_rates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "point_discount_rates_chk" CHECK ("amount" > 0 AND "points" BETWEEN 1 AND 100000 AND "currency" ~ '^[A-Z]{3}$')
);

-- One active rate a currency.
CREATE UNIQUE INDEX "point_discount_rates_one_active_key" ON "point_discount_rates"("currency") WHERE "is_active";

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
    "kind" IN ('SALE', 'VISIT', 'ADJUST', 'INVITE', 'RETURN', 'REDEEM', 'DISCOUNT', 'EXPIRE', 'REVERSE')
    AND "points" <> 0
    AND "remaining" >= 0
    AND "remaining" <= GREATEST("points", 0)
    AND ("points" > 0 OR "kind" IN ('ADJUST', 'REDEEM', 'DISCOUNT', 'EXPIRE', 'REVERSE'))
    AND ("points" < 0 OR "kind" IN ('SALE', 'VISIT', 'ADJUST', 'INVITE', 'RETURN'))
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
