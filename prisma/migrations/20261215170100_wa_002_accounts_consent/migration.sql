-- WA-002 phase 2, step 2 of 2: linked WhatsApp numbers, their encrypted session data, contact consent,
-- stop keywords and two permission_catalog rows.
-- Additive only: three new tables, four enums, one new column with a default on whatsapp_settings.
-- Personal data: whatsapp_consents holds phone numbers and an optional member id; whatsapp_accounts holds the
-- gym's own linked numbers. whatsapp_session_entries holds device keys encrypted with WHATSAPP_SESSION_KEY.
--
-- Rollback (no other table depends on these):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('whatsapp.account.manage', 'whatsapp.consent.manage');
--   2. DELETE FROM "permission_catalog" WHERE "code" IN ('whatsapp.account.manage', 'whatsapp.consent.manage');
--   3. DROP TABLE "whatsapp_session_entries"; DROP TABLE "whatsapp_accounts"; DROP TABLE "whatsapp_consents";
--   4. ALTER TABLE "whatsapp_settings" DROP COLUMN "stop_keywords";
--   5. DROP TYPE "WhatsappConsentSource"; DROP TYPE "WhatsappConsentStatus"; DROP TYPE "WhatsappConsentKind"; DROP TYPE "WhatsappAccountStatus";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

CREATE TYPE "WhatsappAccountStatus" AS ENUM ('NOT_LINKED', 'LINKING', 'CONNECTED', 'DISCONNECTED', 'LOGGED_OUT');

CREATE TYPE "WhatsappConsentKind" AS ENUM ('SERVICE', 'MARKETING');

CREATE TYPE "WhatsappConsentStatus" AS ENUM ('GRANTED', 'REVOKED');

CREATE TYPE "WhatsappConsentSource" AS ENUM ('STAFF', 'STOP_WORD');

-- ---------- whatsapp_settings ----------
-- An incoming message that is exactly one of these words withdraws both consents for the sender.
ALTER TABLE "whatsapp_settings" ADD COLUMN "stop_keywords" TEXT[] NOT NULL DEFAULT ARRAY['إيقاف', 'ايقاف', 'الغاء', 'إلغاء', 'stop']::TEXT[];
ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_stop_keywords_max" CHECK (cardinality("stop_keywords") <= 20);

-- ---------- whatsapp_accounts ----------
CREATE TABLE "whatsapp_accounts" (
    "id" UUID NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "provider" "WhatsappProvider" NOT NULL DEFAULT 'WEB_QR',
    "phone_number" VARCHAR(16),
    "status" "WhatsappAccountStatus" NOT NULL DEFAULT 'NOT_LINKED',
    "is_auto_send" BOOLEAN NOT NULL DEFAULT false,
    "daily_limit" INTEGER NOT NULL DEFAULT 30,
    "last_connected_at" TIMESTAMPTZ(6),
    "last_disconnect_reason" VARCHAR(40),
    "lease_owner" VARCHAR(64),
    "lease_expires_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_accounts_label_not_blank" CHECK (length(btrim("label")) > 0),
    CONSTRAINT "whatsapp_accounts_phone_e164" CHECK ("phone_number" IS NULL OR "phone_number" ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT "whatsapp_accounts_daily_limit_range" CHECK ("daily_limit" BETWEEN 1 AND 1000)
);

CREATE INDEX "whatsapp_accounts_archived_at_status_idx" ON "whatsapp_accounts"("archived_at", "status");

-- At most one live account sends automatic messages: every such row indexes the same constant.
CREATE UNIQUE INDEX "whatsapp_accounts_one_auto_send_key" ON "whatsapp_accounts" ((true)) WHERE "is_auto_send" AND "archived_at" IS NULL;

-- ---------- whatsapp_session_entries ----------
CREATE TABLE "whatsapp_session_entries" (
    "account_id" UUID NOT NULL,
    "key" VARCHAR(200) NOT NULL,
    "value" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_session_entries_pkey" PRIMARY KEY ("account_id","key"),
    CONSTRAINT "whatsapp_session_entries_value_min" CHECK (octet_length("value") > 28)
);

ALTER TABLE "whatsapp_session_entries" ADD CONSTRAINT "whatsapp_session_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "whatsapp_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------- whatsapp_consents ----------
CREATE TABLE "whatsapp_consents" (
    "id" UUID NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "kind" "WhatsappConsentKind" NOT NULL,
    "status" "WhatsappConsentStatus" NOT NULL,
    "source" "WhatsappConsentSource" NOT NULL,
    "member_id" UUID,
    "note" VARCHAR(200),
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_consents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_consents_phone_e164" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$')
);

CREATE INDEX "whatsapp_consents_member_id_idx" ON "whatsapp_consents"("member_id");

CREATE UNIQUE INDEX "whatsapp_consents_phone_kind_key" ON "whatsapp_consents"("phone", "kind");

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('whatsapp.account.manage', 'ORG', false),
  ('whatsapp.consent.manage', 'ORG', false);
