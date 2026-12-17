-- MEM-ADD-001: the two-step "add member and subscription" flow (owner approval 2026-12-15 «Build phase 1»).
-- Additive only:
--   * members: identity document type/number and guardian name/phone/relation (personal data, all nullable);
--   * plans: max_discount_percent (null = no cap, the behaviour before this change);
--   * subscriptions: seller_id, trainer_id, source (nullable; existing rows keep created_by_id as their seller);
--   * subscription_settings: one organization-wide row, defaults keep today's behaviour;
--   * member_enrollment_drafts: unfinished add-member forms, deleted on save, expire after 30 days;
--   * five permission_catalog rows; member.contact.read also for branch managers and reception, the rest OWNER only.
--
-- Rollback (nothing else depends on these):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('member.identity.override', 'member.identity.read', 'member.contact.read', 'discount.unlimited', 'subscription.settings.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('member.identity.override', 'member.identity.read', 'member.contact.read', 'discount.unlimited', 'subscription.settings.manage');
--   3. DROP TABLE "member_enrollment_drafts"; DROP TABLE "subscription_settings";
--   4. ALTER TABLE "subscriptions" DROP COLUMN "seller_id", DROP COLUMN "trainer_id", DROP COLUMN "source";
--   5. ALTER TABLE "plans" DROP COLUMN "max_discount_percent";
--   6. DROP INDEX "members_identity_unique"; ALTER TABLE "members" DROP COLUMN "identity_type", DROP COLUMN "identity_number",
--      DROP COLUMN "guardian_name", DROP COLUMN "guardian_phone", DROP COLUMN "guardian_relation";
--   7. DROP TYPE "IdentityDocumentType";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

CREATE TYPE "IdentityDocumentType" AS ENUM ('NATIONAL_ID', 'PASSPORT', 'RESIDENCE_PERMIT', 'OTHER');

-- ---------- members ----------
ALTER TABLE "members"
  ADD COLUMN "identity_type" "IdentityDocumentType",
  ADD COLUMN "identity_number" VARCHAR(40),
  ADD COLUMN "guardian_name" VARCHAR(120),
  ADD COLUMN "guardian_phone" VARCHAR(30),
  ADD COLUMN "guardian_relation" VARCHAR(40);

ALTER TABLE "members"
  ADD CONSTRAINT "members_identity_pair_chk" CHECK (("identity_type" IS NULL) = ("identity_number" IS NULL));

-- One member per document; Prisma does not model partial indexes.
CREATE UNIQUE INDEX "members_identity_unique" ON "members" ("identity_type", "identity_number") WHERE "identity_number" IS NOT NULL;

-- ---------- plans ----------
ALTER TABLE "plans" ADD COLUMN "max_discount_percent" DECIMAL(5,2);

ALTER TABLE "plans"
  ADD CONSTRAINT "plans_max_discount_percent_chk" CHECK ("max_discount_percent" IS NULL OR ("max_discount_percent" >= 0 AND "max_discount_percent" <= 100));

-- ---------- subscriptions ----------
ALTER TABLE "subscriptions"
  ADD COLUMN "seller_id" UUID,
  ADD COLUMN "trainer_id" UUID,
  ADD COLUMN "source" VARCHAR(60);

CREATE INDEX "subscriptions_trainer_id_idx" ON "subscriptions"("trainer_id");

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------- subscription settings (singleton) ----------
CREATE TABLE "subscription_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "subscription_optional" BOOLEAN NOT NULL DEFAULT true,
    "require_identity" BOOLEAN NOT NULL DEFAULT false,
    "require_guardian_for_minors" BOOLEAN NOT NULL DEFAULT false,
    "pt_requires_gym_membership" BOOLEAN NOT NULL DEFAULT false,
    "pt_min_age" SMALLINT NOT NULL DEFAULT 16,
    "pt_plan_type_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "sources" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "subscription_settings_singleton_chk" CHECK ("id" = 1),
    CONSTRAINT "subscription_settings_pt_min_age_chk" CHECK ("pt_min_age" BETWEEN 0 AND 99),
    CONSTRAINT "subscription_settings_sources_count_chk" CHECK (CARDINALITY("sources") <= 30)
);

INSERT INTO "subscription_settings" ("id", "sources", "updated_at") VALUES
  (1, ARRAY['زيارة مباشرة', 'ترشيح من صديق', 'إنستغرام', 'فيسبوك', 'واتساب', 'تيك توك', 'جوجل', 'أخرى']::VARCHAR(60)[], CURRENT_TIMESTAMP);

-- ---------- drafts ----------
CREATE TABLE "member_enrollment_drafts" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "data" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_enrollment_drafts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_enrollment_drafts_data_size_chk" CHECK (pg_column_size("data") <= 65536)
);

CREATE INDEX "member_enrollment_drafts_branch_id_updated_at_idx" ON "member_enrollment_drafts"("branch_id", "updated_at");

CREATE INDEX "member_enrollment_drafts_expires_at_idx" ON "member_enrollment_drafts"("expires_at");

ALTER TABLE "member_enrollment_drafts" ADD CONSTRAINT "member_enrollment_drafts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_enrollment_drafts" ADD CONSTRAINT "member_enrollment_drafts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('member.identity.override', 'BRANCH', false),
  ('member.identity.read', 'BRANCH', false),
  ('member.contact.read', 'BRANCH', false),
  ('discount.unlimited', 'BRANCH', false),
  ('subscription.settings.manage', 'ORG', false);
