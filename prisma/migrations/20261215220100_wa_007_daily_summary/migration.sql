-- WA-007 step 2 of 2: the club's daily summary on WhatsApp. Additive only: three columns with defaults on the
-- single whatsapp_settings row. The summary is off by default and goes to no one until the owner picks staff.
-- daily_summary_user_ids holds user ids only; phone numbers stay in users.
--
-- Rollback:
--   ALTER TABLE "whatsapp_settings" DROP CONSTRAINT "whatsapp_settings_daily_summary_hour",
--     DROP COLUMN "daily_summary_enabled", DROP COLUMN "daily_summary_hour", DROP COLUMN "daily_summary_user_ids";

ALTER TABLE "whatsapp_settings" ADD COLUMN "daily_summary_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "daily_summary_hour" INTEGER NOT NULL DEFAULT 9,
ADD COLUMN "daily_summary_user_ids" UUID[] DEFAULT ARRAY[]::UUID[];

ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_daily_summary_hour" CHECK (
  "daily_summary_hour" BETWEEN 0 AND 23
  AND cardinality("daily_summary_user_ids") <= 20
);
