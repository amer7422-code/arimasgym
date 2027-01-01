-- SMALL-01: the small pages that were missing (owner approved the rules on 2027-01-01, "ابنِها بهذه القواعد", after being
-- shown that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * members: merged_into_id, merged_at, merged_by_id and merge_reason. A duplicate member whose records moved to the kept
--     one stays as a closed file (INACTIVE) with its old payments, because payments and journal lines never change.
--   * member_duplicate_dismissals: two members somebody looked at and said are two different people.
--   * coupons: a code that takes a percent or an amount off a package, for a period, a number of uses, packages and branches.
--     subscriptions: coupon_id, coupon_code and coupon_discount, 0 for every sale made before.
--   * payment_method_settings: which ways of paying a branch takes, and which ask for a reference number. A branch without
--     rows takes all four as before.
--   * guides: articles and video links the owner writes and the team reads.
--   * permission_catalog: member.merge, member.export and payment.methods.manage (BRANCH), coupon.manage and guide.manage
--     (ORG). Only the owner has them until they are granted.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('member.merge', 'member.export', 'coupon.manage',
--      'payment.methods.manage', 'guide.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. DROP TABLE "guides", "payment_method_settings", "member_duplicate_dismissals";
--   3. ALTER TABLE "subscriptions" DROP COLUMN "coupon_id", "coupon_code", "coupon_discount"; then DROP TABLE "coupons".
--      The prices of sales made with a coupon stay as they were charged.
--   4. ALTER TABLE "members" DROP COLUMN "merged_into_id", "merged_at", "merged_by_id", "merge_reason"; the closed files stay
--      INACTIVE, and what moved to the kept member stays there.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterTable
ALTER TABLE "members"
  ADD COLUMN "merged_into_id" UUID,
  ADD COLUMN "merged_at" TIMESTAMPTZ(6),
  ADD COLUMN "merged_by_id" UUID,
  ADD COLUMN "merge_reason" VARCHAR(500),
  ADD CONSTRAINT "members_merged_chk" CHECK (
    ("merged_into_id" IS NULL AND "merged_at" IS NULL AND "merged_by_id" IS NULL AND "merge_reason" IS NULL)
    OR ("merged_into_id" IS NOT NULL AND "merged_into_id" <> "id" AND "merged_at" IS NOT NULL AND "merge_reason" IS NOT NULL AND "status" = 'INACTIVE')
  );

CREATE INDEX "members_merged_into_id_idx" ON "members"("merged_into_id");

ALTER TABLE "members" ADD CONSTRAINT "members_merged_into_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "members" ADD CONSTRAINT "members_merged_by_id_fkey" FOREIGN KEY ("merged_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "member_duplicate_dismissals" (
    "member_a_id" UUID NOT NULL,
    "member_b_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_duplicate_dismissals_pkey" PRIMARY KEY ("member_a_id", "member_b_id"),
    -- One row for a pair, whichever of the two was named first.
    CONSTRAINT "member_duplicate_dismissals_order_chk" CHECK ("member_a_id" < "member_b_id")
);

CREATE INDEX "member_duplicate_dismissals_member_b_id_idx" ON "member_duplicate_dismissals"("member_b_id");

ALTER TABLE "member_duplicate_dismissals" ADD CONSTRAINT "member_duplicate_dismissals_member_a_id_fkey" FOREIGN KEY ("member_a_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_duplicate_dismissals" ADD CONSTRAINT "member_duplicate_dismissals_member_b_id_fkey" FOREIGN KEY ("member_b_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "coupons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(7) NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3),
    "starts_on" DATE,
    "ends_on" DATE,
    "max_uses" INTEGER,
    "max_per_member" INTEGER,
    "plan_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "branch_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "combinable" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "note" VARCHAR(300),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coupons_code_chk" CHECK ("code" ~ '^[A-Z0-9_-]{3,24}$'),
    CONSTRAINT "coupons_kind_chk" CHECK ("kind" IN ('PERCENT', 'AMOUNT')),
    -- A percent has no currency; an amount is of one currency.
    CONSTRAINT "coupons_value_chk" CHECK (
      ("kind" = 'PERCENT' AND "value" > 0 AND "value" <= 100 AND "currency" IS NULL)
      OR ("kind" = 'AMOUNT' AND "value" > 0 AND "currency" IS NOT NULL)
    ),
    CONSTRAINT "coupons_period_chk" CHECK ("starts_on" IS NULL OR "ends_on" IS NULL OR "starts_on" <= "ends_on"),
    CONSTRAINT "coupons_uses_chk" CHECK (("max_uses" IS NULL OR "max_uses" > 0) AND ("max_per_member" IS NULL OR "max_per_member" > 0))
);

CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- AlterTable
ALTER TABLE "subscriptions"
  ADD COLUMN "coupon_id" UUID,
  ADD COLUMN "coupon_code" VARCHAR(24),
  ADD COLUMN "coupon_discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD CONSTRAINT "subscriptions_coupon_chk" CHECK (
    ("coupon_id" IS NULL AND "coupon_code" IS NULL AND "coupon_discount" = 0)
    OR ("coupon_id" IS NOT NULL AND "coupon_code" IS NOT NULL AND "coupon_discount" > 0)
  );

CREATE INDEX "subscriptions_coupon_id_idx" ON "subscriptions"("coupon_id");

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "payment_method_settings" (
    "branch_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reference_required" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_method_settings_pkey" PRIMARY KEY ("branch_id", "method"),
    -- Cash has no reference number.
    CONSTRAINT "payment_method_settings_reference_chk" CHECK ("method" <> 'CASH' OR NOT "reference_required")
);

ALTER TABLE "payment_method_settings" ADD CONSTRAINT "payment_method_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "guides" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "section" VARCHAR(60),
    "body" VARCHAR(20000),
    "video_url" VARCHAR(500),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "guides_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "guides_content_chk" CHECK ("body" IS NOT NULL OR "video_url" IS NOT NULL),
    CONSTRAINT "guides_video_url_chk" CHECK ("video_url" IS NULL OR "video_url" LIKE 'https://%')
);

CREATE INDEX "guides_is_published_sort_order_idx" ON "guides"("is_published", "sort_order");

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('member.merge', 'BRANCH', false),
  ('member.export', 'BRANCH', false),
  ('coupon.manage', 'ORG', false),
  ('payment.methods.manage', 'BRANCH', false),
  ('guide.manage', 'ORG', false);
