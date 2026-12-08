-- EVT-002: durable transactional outbox and consumer inbox.
-- Event rows intentionally have no FK to business aggregates so retained messages survive source cleanup.
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'DEAD_LETTER');
CREATE TABLE "outbox_events" (
  "id" UUID NOT NULL,
  "event_type" VARCHAR(160) NOT NULL,
  "schema_version" INTEGER NOT NULL DEFAULT 1,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL,
  "aggregate_type" VARCHAR(80) NOT NULL,
  "aggregate_id" UUID NOT NULL,
  "aggregate_version" INTEGER NOT NULL,
  "branch_id" UUID,
  "actor_user_id" UUID,
  "actor_roles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "correlation_id" VARCHAR(64),
  "causation_id" VARCHAR(128),
  "currency" CHAR(3),
  "payload" JSONB NOT NULL,
  "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "replay_count" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_at" TIMESTAMPTZ(6),
  "locked_by" VARCHAR(120),
  "delivered_at" TIMESTAMPTZ(6),
  "last_error" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outbox_events_version_positive" CHECK ("schema_version" > 0 AND "aggregate_version" > 0),
  CONSTRAINT "outbox_events_attempts_non_negative" CHECK ("attempts" >= 0 AND "replay_count" >= 0),
  CONSTRAINT "outbox_events_delivery_state" CHECK (
    ("status" = 'DELIVERED' AND "delivered_at" IS NOT NULL AND "locked_at" IS NULL AND "locked_by" IS NULL)
    OR ("status" = 'PROCESSING' AND "locked_at" IS NOT NULL AND "locked_by" IS NOT NULL AND "delivered_at" IS NULL)
    OR ("status" IN ('PENDING', 'DEAD_LETTER') AND "locked_at" IS NULL AND "locked_by" IS NULL AND "delivered_at" IS NULL)
  )
);
CREATE UNIQUE INDEX "outbox_events_aggregate_version_key" ON "outbox_events" ("aggregate_type", "aggregate_id", "aggregate_version");
CREATE INDEX "outbox_events_dispatch_idx" ON "outbox_events" ("status", "available_at", "created_at");
CREATE INDEX "outbox_events_branch_created_idx" ON "outbox_events" ("branch_id", "created_at");
CREATE TABLE "consumer_inbox" (
  "id" UUID NOT NULL,
  "consumer_name" VARCHAR(120) NOT NULL,
  "event_id" UUID NOT NULL,
  "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "consumer_inbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "consumer_inbox_consumer_event_key" UNIQUE ("consumer_name", "event_id"),
  CONSTRAINT "consumer_inbox_event_fkey" FOREIGN KEY ("event_id") REFERENCES "outbox_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "consumer_inbox_event_idx" ON "consumer_inbox" ("event_id");
