-- EVT-002 lease fencing: a worker may acknowledge only before its lease expires.
ALTER TABLE "outbox_events"
  ADD COLUMN "lease_expires_at" TIMESTAMPTZ(6);

ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_lease_state" CHECK (
    ("status" = 'PROCESSING' AND "lease_expires_at" IS NOT NULL)
    OR ("status" <> 'PROCESSING' AND "lease_expires_at" IS NULL)
  );

CREATE INDEX "outbox_events_expired_lease_idx"
  ON "outbox_events" ("lease_expires_at")
  WHERE "status" = 'PROCESSING';
