-- Settings (owner decision 2026-12-16): two permissions and one club_branding table.
--   settings.view   opens the settings screen (branch-level; code default OWNER and BRANCH_MANAGER).
--   branding.manage changes the club name, logo, colours and the colour style every staff member sees
--                   (organization-level; OWNER only by default).
--   club_branding   one row for the organization, read by every staff member, so every device shows the
--                   same identity. The logo is a small PNG, WebP or JPEG data URL (no SVG). No personal data.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('settings.view', 'branding.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('settings.view', 'branding.manage');
--   3. DROP TABLE "club_branding";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Step 3 loses the saved identity; nothing else depends on it.

-- ---------- club_branding ----------
CREATE TABLE "club_branding" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "club_name" VARCHAR(60),
    "logo" TEXT,
    "primary_color" VARCHAR(7),
    "secondary_color" VARCHAR(7),
    "accent_mode" VARCHAR(16),
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "club_branding_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "club_branding_singleton" CHECK ("id" = 1),
    CONSTRAINT "club_branding_colours_format" CHECK (
      ("primary_color" IS NULL AND "secondary_color" IS NULL)
      OR ("primary_color" ~ '^#[0-9a-f]{6}$' AND "secondary_color" ~ '^#[0-9a-f]{6}$')
    ),
    CONSTRAINT "club_branding_logo_format" CHECK (
      "logo" IS NULL OR ("logo" ~ '^data:image/(png|webp|jpeg);base64,' AND length("logo") <= 80000)
    ),
    CONSTRAINT "club_branding_accent_mode" CHECK ("accent_mode" IS NULL OR "accent_mode" IN ('current', 'functional', 'liquid', 'club'))
);

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('settings.view', 'BRANCH', false),
  ('branding.manage', 'ORG', false);
