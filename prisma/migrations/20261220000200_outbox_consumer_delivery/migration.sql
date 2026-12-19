-- Independent delivery lifecycle for each registered additional Outbox consumer.
-- Global outbox status remains owned by the primary handler path (e.g. WhatsApp).
CREATE TABLE "outbox_consumer_deliveries" (
  "consumer_name" VARCHAR(120) NOT NULL,
  "event_id" UUID NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_at" TIMESTAMPTZ(6),
  "lease_expires_at" TIMESTAMPTZ(6),
  "locked_by" VARCHAR(120),
  "delivered_at" TIMESTAMPTZ(6),
  "last_error" VARCHAR(1000),
  CONSTRAINT "outbox_consumer_deliveries_pkey" PRIMARY KEY ("consumer_name", "event_id"),
  CONSTRAINT "outbox_consumer_deliveries_event_fkey"
    FOREIGN KEY ("event_id") REFERENCES "outbox_events"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "outbox_consumer_deliveries_status_check"
    CHECK ("status" IN ('PENDING', 'PROCESSING', 'DELIVERED', 'DEAD_LETTER')),
  CONSTRAINT "outbox_consumer_deliveries_attempts_check"
    CHECK ("attempts" >= 0)
);
CREATE INDEX "outbox_consumer_deliveries_claim_idx"
  ON "outbox_consumer_deliveries" ("consumer_name", "status", "available_at");

CREATE INDEX "outbox_consumer_deliveries_event_idx"
  ON "outbox_consumer_deliveries" ("event_id");
