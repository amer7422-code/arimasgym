-- NOT-001A: durable internal notification content, recipient inbox state and in-app preferences.
-- No provider tokens, delivery attempts, FCM/WhatsApp fields, or external worker state are introduced.

CREATE TYPE "NotificationCategory" AS ENUM ('OPERATIONS', 'SECURITY', 'MEMBERSHIP', 'FINANCE', 'SYSTEM');
CREATE TYPE "NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'ACTION_REQUIRED');
CREATE TYPE "NotificationAudience" AS ENUM ('STAFF', 'MEMBER');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP');

CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "source_event_id" UUID NOT NULL,
  "notification_type" VARCHAR(120) NOT NULL,
  "category" "NotificationCategory" NOT NULL,
  "severity" "NotificationSeverity" NOT NULL DEFAULT 'INFO',
  "locale" VARCHAR(10) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" VARCHAR(1000) NOT NULL,
  "metadata" JSONB,
  "entity_type" VARCHAR(80),
  "entity_id" VARCHAR(128),
  "branch_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6),
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_source_event_fkey" FOREIGN KEY ("source_event_id")
    REFERENCES "outbox_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notifications_branch_fkey" FOREIGN KEY ("branch_id")
    REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notifications_content_nonempty" CHECK (
    length(trim("notification_type")) > 0 AND length(trim("locale")) > 0
    AND length(trim("title")) > 0 AND length(trim("body")) > 0
  ),
  CONSTRAINT "notifications_locale_supported" CHECK ("locale" IN ('ar', 'en')),
  CONSTRAINT "notifications_entity_reference_pair" CHECK (
    ("entity_type" IS NULL AND "entity_id" IS NULL)
    OR ("entity_type" IS NOT NULL AND "entity_id" IS NOT NULL)
  ),
  CONSTRAINT "notifications_metadata_object" CHECK (
    "metadata" IS NULL OR jsonb_typeof("metadata") = 'object'
  ),
  CONSTRAINT "notifications_expiry_after_creation" CHECK (
    "expires_at" IS NULL OR "expires_at" > "created_at"
  )
);
CREATE UNIQUE INDEX "notifications_event_type_locale_key"
  ON "notifications" ("source_event_id", "notification_type", "locale");
CREATE INDEX "notifications_branch_created_idx"
  ON "notifications" ("branch_id", "created_at" DESC);
CREATE INDEX "notifications_created_idx"
  ON "notifications" ("created_at" DESC);

CREATE TABLE "notification_recipients" (
  "id" UUID NOT NULL,
  "notification_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "audience" "NotificationAudience" NOT NULL,
  "branch_id" UUID,
  "read_at" TIMESTAMPTZ(6),
  "archived_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_recipients_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_recipients_notification_fkey" FOREIGN KEY ("notification_id")
    REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notification_recipients_user_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notification_recipients_branch_fkey" FOREIGN KEY ("branch_id")
    REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "notification_recipients_read_after_created" CHECK (
    "read_at" IS NULL OR "read_at" >= "created_at"
  ),
  CONSTRAINT "notification_recipients_archive_after_created" CHECK (
    "archived_at" IS NULL OR "archived_at" >= "created_at"
  )
);
CREATE UNIQUE INDEX "notification_recipients_notification_user_audience_key"
  ON "notification_recipients" ("notification_id", "user_id", "audience");
CREATE INDEX "notification_recipients_user_created_idx"
  ON "notification_recipients" ("user_id", "created_at" DESC, "id" DESC);
CREATE INDEX "notification_recipients_user_read_created_idx"
  ON "notification_recipients" ("user_id", "read_at", "created_at" DESC, "id" DESC);
CREATE INDEX "notification_recipients_branch_created_idx"
  ON "notification_recipients" ("branch_id", "created_at" DESC);

CREATE TABLE "notification_preferences" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
  "category" "NotificationCategory" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_preferences_user_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "notification_preferences_user_channel_category_key"
  ON "notification_preferences" ("user_id", "channel", "category");

-- Notification content is an immutable event-derived snapshot. Recipient state and preferences
-- remain mutable in their own tables. No deletion/retention job is enabled by this migration.
CREATE FUNCTION "reject_notification_content_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'notification content is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "notifications_immutable"
  BEFORE UPDATE OR DELETE ON "notifications"
  FOR EACH ROW EXECUTE FUNCTION "reject_notification_content_mutation"();
