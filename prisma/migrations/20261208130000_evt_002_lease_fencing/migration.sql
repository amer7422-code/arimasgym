-- EVT-002 lease fencing: a worker may acknowledge only before its lease expires.
ALTER TABLE "outbox_events"
  ADD COLUMN "lease_expires_at" TIMESTAMPTZ(6);

-- Preserve existing in-flight claims while assigning their original 60-second lease window.
-- Expired legacy claims become immediately reclaimable by the dispatcher.
UPDATE "outbox_events"
SET "lease_expires_at" = COALESCE("locked_at", NOW()) + INTERVAL '60 seconds'
WHERE "status" = 'PROCESSING';

ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_lease_state" CHECK (
    ("status" = 'PROCESSING' AND "lease_expires_at" IS NOT NULL)
    OR ("status" <> 'PROCESSING' AND "lease_expires_at" IS NULL)
  );

CREATE INDEX "outbox_events_expired_lease_idx"
  ON "outbox_events" ("lease_expires_at")
  WHERE "status" = 'PROCESSING';
