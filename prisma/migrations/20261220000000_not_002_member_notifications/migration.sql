-- NOT-002: durable Member-owned in-app notification records.
-- source_event_id is intentionally not a foreign key to outbox_events.
CREATE TABLE "member_notifications" (
  "id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "source_event_id" UUID NOT NULL,
  "category" VARCHAR(32) NOT NULL,
  "content_key" VARCHAR(120) NOT NULL,
  -- Nullable event-time branch context; deliberately not coupled to branch-row lifecycle.
  "branch_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "read_at" TIMESTAMPTZ(6),
  CONSTRAINT "member_notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_notifications_member_id_fkey"
    FOREIGN KEY ("member_id") REFERENCES "members"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "member_notifications_category_check"
    CHECK ("category" IN ('MEMBERSHIP')),
  CONSTRAINT "member_notifications_content_key_check"
    CHECK ("content_key" IN ('membership.subscription.sold'))
);

CREATE UNIQUE INDEX "member_notifications_member_event_category_key"
  ON "member_notifications" ("member_id", "source_event_id", "category");
CREATE INDEX "member_notifications_member_created_idx"
  ON "member_notifications" ("member_id", "created_at", "id");
CREATE INDEX "member_notifications_member_read_idx"
  ON "member_notifications" ("member_id", "read_at", "created_at");
