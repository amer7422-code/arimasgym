-- WA-003 phase 3: the WhatsApp send queue.
-- Additive only: one new table, two enums, sending rules on whatsapp_settings, next_send_at on whatsapp_accounts,
-- one permission_catalog row.
-- Personal data: whatsapp_messages holds the phone number and text of each outgoing message.
--
-- Rollback (no other table depends on these):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'whatsapp.message.manage';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'whatsapp.message.manage';
--   3. DROP TABLE "whatsapp_messages";
--   4. ALTER TABLE "whatsapp_accounts" DROP COLUMN "next_send_at";
--   5. ALTER TABLE "whatsapp_settings" DROP CONSTRAINT "whatsapp_settings_quiet_hours_range", DROP CONSTRAINT "whatsapp_settings_gap_range",
--      DROP COLUMN "timezone", DROP COLUMN "quiet_start_hour", DROP COLUMN "quiet_end_hour", DROP COLUMN "min_gap_seconds", DROP COLUMN "max_gap_seconds";
--   6. DROP TYPE "WhatsappMessageSource"; DROP TYPE "WhatsappMessageStatus";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

CREATE TYPE "WhatsappMessageStatus" AS ENUM ('QUEUED', 'HELD', 'SENDING', 'SENT', 'FAILED', 'CANCELLED');

CREATE TYPE "WhatsappMessageSource" AS ENUM ('MANUAL', 'TEST');

-- ---------- whatsapp_settings: sending rules ----------
-- No message leaves between quiet_start_hour and quiet_end_hour in timezone. Each number waits a random
-- min_gap_seconds to max_gap_seconds between two messages.
ALTER TABLE "whatsapp_settings"
  ADD COLUMN "timezone" VARCHAR(64) NOT NULL DEFAULT 'Africa/Khartoum',
  ADD COLUMN "quiet_start_hour" INTEGER NOT NULL DEFAULT 22,
  ADD COLUMN "quiet_end_hour" INTEGER NOT NULL DEFAULT 8,
  ADD COLUMN "min_gap_seconds" INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN "max_gap_seconds" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_quiet_hours_range"
  CHECK ("quiet_start_hour" BETWEEN 0 AND 23 AND "quiet_end_hour" BETWEEN 0 AND 23);
ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_gap_range"
  CHECK ("min_gap_seconds" BETWEEN 5 AND 600 AND "max_gap_seconds" BETWEEN 5 AND 600 AND "min_gap_seconds" <= "max_gap_seconds");

-- ---------- whatsapp_accounts ----------
-- The earliest time this number may send its next queued message.
ALTER TABLE "whatsapp_accounts" ADD COLUMN "next_send_at" TIMESTAMPTZ(6);

-- ---------- whatsapp_messages ----------
CREATE TABLE "whatsapp_messages" (
    "id" UUID NOT NULL,
    "account_id" UUID,
    "to_phone" VARCHAR(16) NOT NULL,
    "consent_kind" "WhatsappConsentKind" NOT NULL,
    "source" "WhatsappMessageSource" NOT NULL,
    "template_id" UUID,
    "body" VARCHAR(4096) NOT NULL,
    "status" "WhatsappMessageStatus" NOT NULL DEFAULT 'QUEUED',
    "reason" VARCHAR(40),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "not_before" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimed_by" VARCHAR(64),
    "claimed_until" TIMESTAMPTZ(6),
    "provider_message_id" VARCHAR(128),
    "created_by_id" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "whatsapp_messages_to_phone_e164" CHECK ("to_phone" ~ '^\+[1-9][0-9]{7,14}$'),
    CONSTRAINT "whatsapp_messages_body_not_blank" CHECK (length(btrim("body")) > 0),
    CONSTRAINT "whatsapp_messages_attempts_range" CHECK ("attempts" BETWEEN 0 AND 10),
    CONSTRAINT "whatsapp_messages_sent_has_time" CHECK ("status" <> 'SENT' OR "sent_at" IS NOT NULL)
);

CREATE INDEX "whatsapp_messages_status_not_before_idx" ON "whatsapp_messages"("status", "not_before");

CREATE INDEX "whatsapp_messages_account_id_sent_at_idx" ON "whatsapp_messages"("account_id", "sent_at");

CREATE INDEX "whatsapp_messages_created_at_idx" ON "whatsapp_messages"("created_at");

ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "whatsapp_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------- permissions (SEC-RBAC-01 catalog) ----------
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('whatsapp.message.manage', 'ORG', false);
