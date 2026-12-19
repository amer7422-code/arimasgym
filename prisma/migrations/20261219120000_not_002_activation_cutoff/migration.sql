-- NOT-002: durable activation cutoff and explicit inbox outcome for pre-activation events.
CREATE TYPE "ConsumerInboxOutcome" AS ENUM ('PROCESSED', 'SKIPPED');

ALTER TABLE "consumer_inbox"
  ADD COLUMN "outcome" "ConsumerInboxOutcome" NOT NULL DEFAULT 'PROCESSED';

CREATE TABLE "feature_activations" (
  "key" VARCHAR(120) NOT NULL,
  "activated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "feature_activations_pkey" PRIMARY KEY ("key")
);
