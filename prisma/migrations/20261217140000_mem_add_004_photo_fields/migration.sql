-- MEM-ADD-004 (owner request 2026-12-17): member photo, required member details chosen in the subscription
-- settings, and packages that need a guardian.
--   subscription_settings  four switches; all off, so nothing changes until the owner turns one on.
--   plans.guardian_required  off for every existing package.
--   member_photos  one small image per member (personal data: the member's face). PNG, JPEG or WebP data URL
--                  only, at most 120,000 characters; removed with the member.
--
-- Rollback:
--   1. DROP TABLE "member_photos";   (loses saved photos)
--   2. ALTER TABLE "plans" DROP COLUMN "guardian_required";
--   3. ALTER TABLE "subscription_settings" DROP COLUMN "require_photo", DROP COLUMN "require_gender",
--      DROP COLUMN "require_birth_date", DROP COLUMN "require_emergency_contact";
-- The previous release does not read any of these, so the rollback can run before or after the code rollback.

ALTER TABLE "subscription_settings"
  ADD COLUMN "require_photo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "require_gender" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "require_birth_date" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "require_emergency_contact" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "plans" ADD COLUMN "guardian_required" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "member_photos" (
    "member_id" UUID NOT NULL,
    "image" TEXT NOT NULL,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_photos_pkey" PRIMARY KEY ("member_id"),
    CONSTRAINT "member_photos_image_format" CHECK ("image" ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
    CONSTRAINT "member_photos_image_size" CHECK (length("image") <= 120000)
);

ALTER TABLE "member_photos" ADD CONSTRAINT "member_photos_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
