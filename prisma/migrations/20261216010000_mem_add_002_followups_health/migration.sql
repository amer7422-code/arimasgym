-- MEM-ADD-002: member follow-ups, the sport and health profile, subscription preferences for the trainer,
-- four more subscription settings and three permissions.
--   * member_follow_ups: planned contacts with a member.
--   * member_health_profiles: eleven health and training answers per member (sensitive; own permissions).
--   * subscriptions.preferred_time, subscriptions.trainer_note.
--   * subscription_settings: health_profile_mode, default_follow_up_days, help_video_url, trainer_capacity.
--   * permission_catalog: member.followup.manage, member.health.read, member.health.write.
--
-- Rollback (nothing else depends on these):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('member.followup.manage', 'member.health.read', 'member.health.write');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('member.followup.manage', 'member.health.read', 'member.health.write');
--   3. DROP TABLE "member_health_profiles"; DROP TABLE "member_follow_ups"; DROP TYPE "MemberFollowUpStatus";
--   4. ALTER TABLE "subscription_settings" DROP COLUMN "health_profile_mode", DROP COLUMN "default_follow_up_days",
--      DROP COLUMN "help_video_url", DROP COLUMN "trainer_capacity";
--   5. ALTER TABLE "subscriptions" DROP COLUMN "preferred_time", DROP COLUMN "trainer_note";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

CREATE TYPE "MemberFollowUpStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- ---------- subscriptions ----------
ALTER TABLE "subscriptions"
  ADD COLUMN "preferred_time" VARCHAR(10),
  ADD COLUMN "trainer_note" VARCHAR(500);

ALTER TABLE "subscriptions"
  ADD CONSTRAINT "subscriptions_preferred_time_chk" CHECK ("preferred_time" IS NULL OR "preferred_time" IN ('MORNING', 'AFTERNOON', 'EVENING'));

-- ---------- subscription settings ----------
ALTER TABLE "subscription_settings"
  ADD COLUMN "health_profile_mode" VARCHAR(10) NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN "default_follow_up_days" SMALLINT,
  ADD COLUMN "help_video_url" VARCHAR(500),
  ADD COLUMN "trainer_capacity" SMALLINT NOT NULL DEFAULT 40;

ALTER TABLE "subscription_settings"
  ADD CONSTRAINT "subscription_settings_health_profile_mode_chk" CHECK ("health_profile_mode" IN ('OFF', 'OPTIONAL', 'REQUIRED')),
  ADD CONSTRAINT "subscription_settings_follow_up_days_chk" CHECK ("default_follow_up_days" IS NULL OR "default_follow_up_days" BETWEEN 0 AND 365),
  ADD CONSTRAINT "subscription_settings_help_video_url_chk" CHECK ("help_video_url" IS NULL OR "help_video_url" LIKE 'https://%'),
  ADD CONSTRAINT "subscription_settings_trainer_capacity_chk" CHECK ("trainer_capacity" BETWEEN 1 AND 1000);

-- ---------- follow-ups ----------
CREATE TABLE "member_follow_ups" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "channel" VARCHAR(16) NOT NULL,
    "note" VARCHAR(500),
    "assigned_to_id" UUID,
    "status" "MemberFollowUpStatus" NOT NULL DEFAULT 'OPEN',
    "outcome" VARCHAR(500),
    "done_at" TIMESTAMPTZ(6),
    "done_by_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_follow_ups_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_follow_ups_channel_chk" CHECK ("channel" IN ('CALL', 'WHATSAPP', 'VISIT', 'OTHER')),
    CONSTRAINT "member_follow_ups_done_chk" CHECK (("status" = 'OPEN') = ("done_at" IS NULL))
);

CREATE INDEX "member_follow_ups_branch_id_status_due_at_idx" ON "member_follow_ups"("branch_id", "status", "due_at");

CREATE INDEX "member_follow_ups_member_id_created_at_idx" ON "member_follow_ups"("member_id", "created_at");

CREATE INDEX "member_follow_ups_assigned_to_id_status_idx" ON "member_follow_ups"("assigned_to_id", "status");

ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_done_by_id_fkey" FOREIGN KEY ("done_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- sport and health profile ----------
CREATE TABLE "member_health_profiles" (
    "member_id" UUID NOT NULL,
    "goal" VARCHAR(20),
    "fitness_level" VARCHAR(12),
    "preferred_time" VARCHAR(10),
    "days_per_week" SMALLINT,
    "height_cm" SMALLINT,
    "weight_kg" DECIMAL(5,1),
    "injuries" VARCHAR(500),
    "medical_conditions" VARCHAR(500),
    "medications" VARCHAR(500),
    "allergies" VARCHAR(500),
    "doctor_clearance" BOOLEAN,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_health_profiles_pkey" PRIMARY KEY ("member_id"),
    CONSTRAINT "member_health_profiles_goal_chk" CHECK ("goal" IS NULL OR "goal" IN ('LOSE_WEIGHT', 'BUILD_MUSCLE', 'FITNESS', 'ENDURANCE', 'REHAB', 'OTHER')),
    CONSTRAINT "member_health_profiles_level_chk" CHECK ("fitness_level" IS NULL OR "fitness_level" IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')),
    CONSTRAINT "member_health_profiles_time_chk" CHECK ("preferred_time" IS NULL OR "preferred_time" IN ('MORNING', 'AFTERNOON', 'EVENING')),
    CONSTRAINT "member_health_profiles_days_chk" CHECK ("days_per_week" IS NULL OR "days_per_week" BETWEEN 1 AND 7),
    CONSTRAINT "member_health_profiles_height_chk" CHECK ("height_cm" IS NULL OR "height_cm" BETWEEN 50 AND 260),
    CONSTRAINT "member_health_profiles_weight_chk" CHECK ("weight_kg" IS NULL OR "weight_kg" BETWEEN 20 AND 400)
);

ALTER TABLE "member_health_profiles" ADD CONSTRAINT "member_health_profiles_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "member_health_profiles" ADD CONSTRAINT "member_health_profiles_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('member.followup.manage', 'BRANCH', false),
  ('member.health.read', 'BRANCH', false),
  ('member.health.write', 'BRANCH', false);
