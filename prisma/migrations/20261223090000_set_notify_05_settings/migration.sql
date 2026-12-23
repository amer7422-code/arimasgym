-- SET-NOTIFY-05: club-wide settings of the notification centre (owner's "ابدأ البناء", 2026-12-23). Adds one table:
--   * notification_settings: one row (id 1). disabled_kinds lists the alert kinds the club turned off for everyone
--     (empty: every kind stays as today); ended_lookback_days is how long an ended subscription stays in the bell
--     (was fixed at 3); whatsapp_failed_hours is how far back failed WhatsApp messages are counted (was fixed at 24).
-- No permission is added: the switches belong to role.manage, which already decides who receives each kind.
-- No existing row changes, so every bell shows exactly what it showed before.
--
-- Rollback: DROP TABLE "notification_settings"; the previous release does not read it.

-- CreateTable
CREATE TABLE "notification_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "disabled_kinds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "ended_lookback_days" SMALLINT NOT NULL DEFAULT 3,
    "whatsapp_failed_hours" SMALLINT NOT NULL DEFAULT 24,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_single_row" CHECK ("id" = 1);
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_ended_days_chk" CHECK ("ended_lookback_days" BETWEEN 1 AND 30);
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_whatsapp_hours_chk" CHECK ("whatsapp_failed_hours" BETWEEN 1 AND 168);

INSERT INTO "notification_settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP);
