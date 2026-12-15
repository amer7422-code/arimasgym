-- WA-005 step 2 of 2: timing of scheduled automatic messages, and a key so each one is queued once.
-- Additive only: four columns with defaults on the single whatsapp_settings row, one nullable column and its
-- unique index on whatsapp_messages. No personal data is added.
--
-- Rollback:
--   1. DROP INDEX "whatsapp_messages_automation_key_key";
--      ALTER TABLE "whatsapp_messages" DROP COLUMN "automation_key";
--   2. ALTER TABLE "whatsapp_settings" DROP CONSTRAINT "whatsapp_settings_automation_timing",
--        DROP COLUMN "expiry_reminder_days", DROP COLUMN "win_back_days", DROP COLUMN "inactive_days",
--        DROP COLUMN "automation_hour";

ALTER TABLE "whatsapp_messages" ADD COLUMN "automation_key" VARCHAR(160);

CREATE UNIQUE INDEX "whatsapp_messages_automation_key_key" ON "whatsapp_messages"("automation_key");

ALTER TABLE "whatsapp_settings" ADD COLUMN "expiry_reminder_days" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN "win_back_days" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN "inactive_days" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN "automation_hour" INTEGER NOT NULL DEFAULT 10;

ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_automation_timing" CHECK (
  "expiry_reminder_days" BETWEEN 1 AND 30
  AND "win_back_days" BETWEEN 1 AND 90
  AND "inactive_days" BETWEEN 3 AND 90
  AND "automation_hour" BETWEEN 0 AND 23
);
