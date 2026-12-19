-- NOT-002: durable activation cutoff and explicit inbox outcome for pre-activation events.
CREATE TYPE "ConsumerInboxOutcome" AS ENUM ('PROCESSED', 'SKIPPED');

ALTER TABLE "consumer_inbox"
  ADD COLUMN "outcome" "ConsumerInboxOutcome" NOT NULL DEFAULT 'PROCESSED';

CREATE TABLE "feature_activations" (
  "key" VARCHAR(120) NOT NULL,
  "activated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "feature_activations_pkey" PRIMARY KEY ("key")
);

-- The migration application is the NOT-002 activation boundary. Seed it once so
-- events emitted after deployment are not lost while the worker is waiting to poll.
INSERT INTO "feature_activations" ("key", "activated_at")
VALUES ('NOT-002', CURRENT_TIMESTAMP);

INSERT INTO "audit_logs" (
  "id", "actor_roles", "action", "entity", "entity_id", "data", "created_at"
) VALUES (
  gen_random_uuid(),
  ARRAY['SYSTEM']::TEXT[],
  'MEMBER_NOTIFICATIONS_ACTIVATED',
  'feature_activation',
  'NOT-002',
  jsonb_build_object(
    'consumerName', 'member-in-app-subscription-sold-v1',
    'activatedAt', CURRENT_TIMESTAMP,
    'cutoffField', 'OutboxEvent.occurredAt',
    'source', 'database_migration'
  ),
  CURRENT_TIMESTAMP
);
