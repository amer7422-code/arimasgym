-- Notification centre (owner choice 2026-12-17): the bell shows alerts computed from live data
-- (subscriptions ending soon or just ended, lead follow-ups due, cash drawers left open).
-- This table only remembers which alert each staff member has read. An alert's key names its kind,
-- branch and local day, so tomorrow's alert is new and unread again.
CREATE TABLE "staff_notification_reads" (
  "user_id"  UUID NOT NULL,
  "item_key" VARCHAR(200) NOT NULL,
  "read_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_notification_reads_pkey" PRIMARY KEY ("user_id", "item_key"),
  CONSTRAINT "staff_notification_reads_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "staff_notification_reads_user_read_idx" ON "staff_notification_reads" ("user_id", "read_at");

-- Rollback: DROP TABLE "staff_notification_reads";
