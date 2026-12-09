-- EVT-002 worker heartbeat. Operational metadata only; no domain or member data.
CREATE TABLE "worker_heartbeats" (
  "worker_id" VARCHAR(120) NOT NULL,
  "host" VARCHAR(255) NOT NULL,
  "process_id" INTEGER NOT NULL,
  "started_at" TIMESTAMPTZ(6) NOT NULL,
  "last_poll_at" TIMESTAMPTZ(6),
  "last_successful_poll_at" TIMESTAMPTZ(6),
  "last_failure_at" TIMESTAMPTZ(6),
  "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
  "last_batch_claimed" INTEGER NOT NULL DEFAULT 0,
  "last_batch_delivered" INTEGER NOT NULL DEFAULT 0,
  "last_batch_failed" INTEGER NOT NULL DEFAULT 0,
  "last_batch_lease_lost" INTEGER NOT NULL DEFAULT 0,
  "stopped_at" TIMESTAMPTZ(6),
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "worker_heartbeats_pkey" PRIMARY KEY ("worker_id"),
  CONSTRAINT "worker_heartbeats_counters_non_negative" CHECK (
    "process_id" >= 0 AND "consecutive_failures" >= 0
    AND "last_batch_claimed" >= 0 AND "last_batch_delivered" >= 0
    AND "last_batch_failed" >= 0 AND "last_batch_lease_lost" >= 0
  )
);
CREATE INDEX "worker_heartbeats_last_poll_at_idx" ON "worker_heartbeats" ("last_poll_at");
CREATE INDEX "worker_heartbeats_last_successful_poll_at_idx" ON "worker_heartbeats" ("last_successful_poll_at");
