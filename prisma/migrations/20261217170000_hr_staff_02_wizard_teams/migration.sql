-- HR-STAFF-02 (owner approval 2026-12-17, "ابنِ المرحلة الثانية"): the add-staff screen and the staff list.
--   * users: gender (optional, personal data), staff_classifications (which staff lists the person appears in;
--     no permission comes from them) and default_home_page (a screen key opened after sign-in).
--   * staff_photos: one small image per staff member (personal data: their face). PNG, JPEG or WebP data URL only,
--     at most 120,000 characters; removed with the user.
--   * staff_teams and staff_team_members: teams inside one branch, with team leads.
--   * permission_catalog: hr.teams.read and hr.teams.manage (BRANCH level, never the kiosk). The code defaults give
--     them to OWNER and BRANCH_MANAGER.
-- No existing row changes: every new column is empty or empty-list for today's staff.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.teams.read', 'hr.teams.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('hr.teams.read', 'hr.teams.manage');
--   3. DROP TABLE "staff_team_members"; DROP TABLE "staff_teams"; DROP TABLE "staff_photos";   (loses teams and photos)
--   4. ALTER TABLE "users" DROP COLUMN "gender", DROP COLUMN "staff_classifications", DROP COLUMN "default_home_page";
--   5. DROP TYPE "StaffClassification";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Steps 3 to 5 can run after it.

CREATE TYPE "StaffClassification" AS ENUM ('TRAINER', 'SALES', 'ADMIN', 'TEAM_LEAD', 'OTHER');

ALTER TABLE "users"
  ADD COLUMN "gender" "Gender",
  ADD COLUMN "staff_classifications" "StaffClassification"[] DEFAULT ARRAY[]::"StaffClassification"[],
  ADD COLUMN "default_home_page" VARCHAR(40);

CREATE TABLE "staff_photos" (
    "user_id" UUID NOT NULL,
    "image" TEXT NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_photos_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "staff_photos_image_format" CHECK ("image" ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
    CONSTRAINT "staff_photos_image_size" CHECK (length("image") <= 120000)
);

CREATE TABLE "staff_teams" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_teams_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_team_members" (
    "team_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "is_lead" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_team_members_pkey" PRIMARY KEY ("team_id","user_id")
);

CREATE INDEX "staff_teams_branch_id_idx" ON "staff_teams"("branch_id");

CREATE INDEX "staff_team_members_user_id_idx" ON "staff_team_members"("user_id");

ALTER TABLE "staff_photos" ADD CONSTRAINT "staff_photos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_teams" ADD CONSTRAINT "staff_teams_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "staff_team_members" ADD CONSTRAINT "staff_team_members_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "staff_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "staff_team_members" ADD CONSTRAINT "staff_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.teams.read', 'BRANCH', false),
  ('hr.teams.manage', 'BRANCH', false);
