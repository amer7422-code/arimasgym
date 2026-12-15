-- WA-001 phase 1: WhatsApp template library and connection settings.
-- Additive only: two new tables, three enums and two permission_catalog rows. No existing table or row changes.
-- No message is sent by anything in this phase; no member, lead or staff personal data is stored here.
--
-- Rollback (no data outside these tables depends on them):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('whatsapp.template.manage', 'whatsapp.settings.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('whatsapp.template.manage', 'whatsapp.settings.manage');
--   3. DROP TABLE "whatsapp_settings"; DROP TABLE "whatsapp_templates";
--   4. DROP TYPE "WhatsappProvider"; DROP TYPE "WhatsappMediaType"; DROP TYPE "WhatsappTemplateCategory";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

CREATE TYPE "WhatsappTemplateCategory" AS ENUM ('WELCOME', 'PAYMENT_CONFIRMATION', 'RENEWAL_REMINDER', 'ATTENDANCE', 'TRAINING_SESSIONS', 'INVITATION', 'DAILY_SUMMARY', 'GENERAL');

CREATE TYPE "WhatsappMediaType" AS ENUM ('NONE', 'IMAGE', 'DOCUMENT', 'VIDEO');

CREATE TYPE "WhatsappProvider" AS ENUM ('META_CLOUD_API');

-- ---------- whatsapp_templates ----------
-- provider_template_name: PostgreSQL regex bounds stop at 255, so its 512-character limit comes from VARCHAR(512).
CREATE TABLE "whatsapp_templates" (
    "id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "category" "WhatsappTemplateCategory" NOT NULL,
    "body" VARCHAR(1024) NOT NULL,
    "default_key" VARCHAR(40),
    "provider_template_name" VARCHAR(512),
    "language" VARCHAR(15) NOT NULL DEFAULT 'ar',
    "media_type" "WhatsappMediaType" NOT NULL DEFAULT 'NONE',
    "header_variables" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "body_variables" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_templates_name_not_blank" CHECK (char_length(btrim("name")) >= 1),
    CONSTRAINT "whatsapp_templates_body_not_blank" CHECK (char_length(btrim("body")) >= 1),
    CONSTRAINT "whatsapp_templates_provider_name_format" CHECK ("provider_template_name" IS NULL OR "provider_template_name" ~ '^[a-z0-9_]+$'),
    CONSTRAINT "whatsapp_templates_header_variables_max" CHECK (cardinality("header_variables") <= 1)
);

CREATE UNIQUE INDEX "whatsapp_templates_default_key_key" ON "whatsapp_templates"("default_key");

CREATE INDEX "whatsapp_templates_archived_at_updated_at_idx" ON "whatsapp_templates"("archived_at", "updated_at");

-- Live names are unique without regard to case; an archived template frees its name.
CREATE UNIQUE INDEX "whatsapp_templates_live_name_key" ON "whatsapp_templates" (LOWER("name")) WHERE "archived_at" IS NULL;

-- ---------- whatsapp_settings ----------
-- One row at most. Holds only non-secret identifiers; the access token stays in the environment.
CREATE TABLE "whatsapp_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" "WhatsappProvider" NOT NULL DEFAULT 'META_CLOUD_API',
    "default_country_code" VARCHAR(4) NOT NULL DEFAULT '249',
    "phone_number_id" VARCHAR(32),
    "business_account_id" VARCHAR(32),
    "display_phone_number" VARCHAR(20),
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_settings_singleton" CHECK ("id" = 1),
    CONSTRAINT "whatsapp_settings_country_code_format" CHECK ("default_country_code" ~ '^[1-9][0-9]{0,3}$'),
    CONSTRAINT "whatsapp_settings_phone_number_id_format" CHECK ("phone_number_id" IS NULL OR "phone_number_id" ~ '^[0-9]{5,32}$'),
    CONSTRAINT "whatsapp_settings_business_account_id_format" CHECK ("business_account_id" IS NULL OR "business_account_id" ~ '^[0-9]{5,32}$')
);

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
-- Organization-level; held by OWNER only until the owner grants them on the roles screen.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('whatsapp.template.manage', 'ORG', false),
  ('whatsapp.settings.manage', 'ORG', false);
