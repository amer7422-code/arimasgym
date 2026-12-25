-- CARE-01: complaints and suggestions (owner approved the build on 2026-12-25, "ابنِ الشكاوى والمقترحات", after being
-- shown that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * member_feedback: one complaint or suggestion at one branch, from a member, a visitor or nobody named. Written by
--     staff, or by the member in the member app once it is built. A closed one keeps how it was answered.
--   * member_feedback_events: what happened to it, in order. Never changed or deleted.
--   * permission_catalog: feedback.create, feedback.read, feedback.manage and notify.feedback (BRANCH).
--     staff_notification_preferences may hold 'feedback'.
-- No existing row changes.
--
-- Rollback (what was recorded in these tables is lost):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('feedback.create', 'feedback.read',
--      'feedback.manage', 'notify.feedback'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'feedback'; then put back the kind check without it.
--   3. DROP TABLE "member_feedback_events", "member_feedback";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "member_feedback" (
    "id" UUID NOT NULL,
    "feedback_no" SERIAL NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "source" VARCHAR(10) NOT NULL,
    "category" VARCHAR(12) NOT NULL,
    "priority" VARCHAR(6) NOT NULL DEFAULT 'NORMAL',
    "details" VARCHAR(2000) NOT NULL,
    "member_id" UUID,
    "contact_name" VARCHAR(120),
    "contact_phone" VARCHAR(20),
    "about_user_id" UUID,
    "status" VARCHAR(11) NOT NULL DEFAULT 'NEW',
    "assigned_to_id" UUID,
    "assigned_at" TIMESTAMPTZ(6),
    "due_on" DATE,
    "resolution" VARCHAR(2000),
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_id" UUID,
    "rating" SMALLINT,
    "rating_note" VARCHAR(500),
    "rated_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_feedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_feedback_kind_chk" CHECK ("kind" IN ('COMPLAINT', 'SUGGESTION')),
    CONSTRAINT "member_feedback_category_chk" CHECK ("category" IN ('CLEANLINESS', 'EQUIPMENT', 'CROWDING', 'TRAINING', 'STAFF', 'SUBSCRIPTION', 'PAYMENT', 'SERVICES', 'OTHER')),
    CONSTRAINT "member_feedback_priority_chk" CHECK ("priority" IN ('NORMAL', 'URGENT')),
    -- Staff write for the member, or the member writes in their app; the second always has a member and no staff writer.
    CONSTRAINT "member_feedback_source_chk" CHECK (
      ("source" = 'STAFF' AND "created_by_id" IS NOT NULL)
      OR ("source" = 'MEMBER_APP' AND "created_by_id" IS NULL AND "member_id" IS NOT NULL)
    ),
    -- A member is reached through their file, so a name and phone belong to a visitor only.
    CONSTRAINT "member_feedback_contact_chk" CHECK ("member_id" IS NULL OR ("contact_name" IS NULL AND "contact_phone" IS NULL)),
    CONSTRAINT "member_feedback_assigned_chk" CHECK (("assigned_to_id" IS NULL) = ("assigned_at" IS NULL)),
    -- The staff member a case is about never handles it.
    CONSTRAINT "member_feedback_about_chk" CHECK ("about_user_id" IS NULL OR "assigned_to_id" IS NULL OR "about_user_id" <> "assigned_to_id"),
    CONSTRAINT "member_feedback_closed_chk" CHECK (
      ("status" IN ('NEW', 'IN_PROGRESS') AND "closed_at" IS NULL AND "closed_by_id" IS NULL AND "resolution" IS NULL)
      OR ("status" IN ('RESOLVED', 'DECLINED') AND "closed_at" IS NOT NULL AND "closed_by_id" IS NOT NULL AND "resolution" IS NOT NULL)
    ),
    CONSTRAINT "member_feedback_rating_chk" CHECK (
      ("rating" IS NULL) = ("rated_at" IS NULL) AND ("rating" IS NOT NULL OR "rating_note" IS NULL)
      AND ("rating" IS NULL OR ("rating" BETWEEN 1 AND 5 AND "closed_at" IS NOT NULL))
    )
);

-- CreateTable
CREATE TABLE "member_feedback_events" (
    "id" UUID NOT NULL,
    "feedback_id" UUID NOT NULL,
    "type" VARCHAR(10) NOT NULL,
    "body" VARCHAR(2000),
    "status" VARCHAR(11),
    "person_id" UUID,
    "rating" SMALLINT,
    "author_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_feedback_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_feedback_events_type_chk" CHECK ("type" IN ('CREATED', 'EDITED', 'NOTE', 'STATUS', 'ASSIGNED', 'RATED')),
    CONSTRAINT "member_feedback_events_note_chk" CHECK ("type" <> 'NOTE' OR "body" IS NOT NULL),
    CONSTRAINT "member_feedback_events_status_chk" CHECK (("type" = 'STATUS') = ("status" IS NOT NULL)),
    CONSTRAINT "member_feedback_events_rating_chk" CHECK (("type" = 'RATED') = ("rating" IS NOT NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "member_feedback_feedback_no_key" ON "member_feedback"("feedback_no");
CREATE INDEX "member_feedback_branch_id_status_created_at_idx" ON "member_feedback"("branch_id", "status", "created_at");
CREATE INDEX "member_feedback_branch_id_created_at_idx" ON "member_feedback"("branch_id", "created_at");
CREATE INDEX "member_feedback_member_id_created_at_idx" ON "member_feedback"("member_id", "created_at");
CREATE INDEX "member_feedback_assigned_to_id_status_idx" ON "member_feedback"("assigned_to_id", "status");
CREATE INDEX "member_feedback_about_user_id_idx" ON "member_feedback"("about_user_id");
CREATE INDEX "member_feedback_events_feedback_id_created_at_idx" ON "member_feedback_events"("feedback_id", "created_at");

-- AddForeignKey
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_about_user_id_fkey" FOREIGN KEY ("about_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback" ADD CONSTRAINT "member_feedback_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_feedback_events" ADD CONSTRAINT "member_feedback_events_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "member_feedback"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('feedback.create', 'BRANCH', false),
  ('feedback.read', 'BRANCH', false),
  ('feedback.manage', 'BRANCH', false),
  ('notify.feedback', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback'));
