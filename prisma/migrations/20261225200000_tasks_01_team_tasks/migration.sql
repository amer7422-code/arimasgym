-- TASKS-01: team tasks (owner approved the build on 2026-12-25, "ابنِ مهام الفريق", after being shown that it adds tables
-- in code only and that nothing is pushed or merged before they approve).
--   * staff_tasks: one task at one branch, for one staff member or for whoever takes it. It may repeat, and it may be
--     about a member or a complaint. previous_id: the finished task that this one repeats, so each is repeated once.
--   * staff_task_steps: its steps, ticked one by one.
--   * staff_task_events: what happened to it, in order. Never changed or deleted.
--   * permission_catalog: task.create, task.read, task.manage and notify.tasks (BRANCH).
--     staff_notification_preferences may hold 'tasks'.
-- No existing row changes.
--
-- Rollback (what was recorded in these tables is lost):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('task.create', 'task.read', 'task.manage',
--      'notify.tasks'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'tasks'; then put back the kind check without it.
--   3. DROP TABLE "staff_task_events", "staff_task_steps", "staff_tasks";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "staff_tasks" (
    "id" UUID NOT NULL,
    "task_no" SERIAL NOT NULL,
    "branch_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "details" VARCHAR(2000),
    "priority" VARCHAR(6) NOT NULL DEFAULT 'NORMAL',
    "status" VARCHAR(11) NOT NULL DEFAULT 'TODO',
    "assigned_to_id" UUID,
    "assigned_at" TIMESTAMPTZ(6),
    "due_on" DATE,
    "repeat" VARCHAR(7) NOT NULL DEFAULT 'NONE',
    "repeat_day" SMALLINT,
    "previous_id" UUID,
    "member_id" UUID,
    "feedback_id" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_tasks_priority_chk" CHECK ("priority" IN ('NORMAL', 'URGENT')),
    CONSTRAINT "staff_tasks_repeat_chk" CHECK ("repeat" IN ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY')),
    -- A task repeats from its own day; a monthly one keeps the day of the month it began on.
    CONSTRAINT "staff_tasks_repeat_day_chk" CHECK (
      ("repeat" = 'NONE' OR "due_on" IS NOT NULL)
      AND ("repeat" = 'MONTHLY') = ("repeat_day" IS NOT NULL)
      AND ("repeat_day" IS NULL OR "repeat_day" BETWEEN 1 AND 31)
    ),
    CONSTRAINT "staff_tasks_previous_chk" CHECK ("previous_id" IS NULL OR "previous_id" <> "id"),
    CONSTRAINT "staff_tasks_about_chk" CHECK ("member_id" IS NULL OR "feedback_id" IS NULL),
    CONSTRAINT "staff_tasks_assigned_chk" CHECK (("assigned_to_id" IS NULL) = ("assigned_at" IS NULL)),
    CONSTRAINT "staff_tasks_closed_chk" CHECK (
      ("status" IN ('TODO', 'IN_PROGRESS') AND "closed_at" IS NULL AND "closed_by_id" IS NULL)
      OR ("status" IN ('DONE', 'CANCELLED') AND "closed_at" IS NOT NULL AND "closed_by_id" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "staff_task_steps" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "done_at" TIMESTAMPTZ(6),
    "done_by_id" UUID,

    CONSTRAINT "staff_task_steps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_task_steps_done_chk" CHECK (("done_at" IS NULL) = ("done_by_id" IS NULL))
);

-- CreateTable
CREATE TABLE "staff_task_events" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "type" VARCHAR(8) NOT NULL,
    "body" VARCHAR(2000),
    "status" VARCHAR(11),
    "person_id" UUID,
    "author_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_task_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_task_events_type_chk" CHECK ("type" IN ('CREATED', 'EDITED', 'NOTE', 'STATUS', 'ASSIGNED')),
    CONSTRAINT "staff_task_events_note_chk" CHECK ("type" <> 'NOTE' OR "body" IS NOT NULL),
    CONSTRAINT "staff_task_events_status_chk" CHECK (("type" = 'STATUS') = ("status" IS NOT NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_tasks_task_no_key" ON "staff_tasks"("task_no");
CREATE UNIQUE INDEX "staff_tasks_previous_id_key" ON "staff_tasks"("previous_id");
CREATE INDEX "staff_tasks_branch_id_status_due_on_idx" ON "staff_tasks"("branch_id", "status", "due_on");
CREATE INDEX "staff_tasks_branch_id_closed_at_idx" ON "staff_tasks"("branch_id", "closed_at");
CREATE INDEX "staff_tasks_assigned_to_id_status_due_on_idx" ON "staff_tasks"("assigned_to_id", "status", "due_on");
CREATE INDEX "staff_tasks_member_id_idx" ON "staff_tasks"("member_id");
CREATE INDEX "staff_tasks_feedback_id_idx" ON "staff_tasks"("feedback_id");
CREATE INDEX "staff_task_steps_task_id_position_idx" ON "staff_task_steps"("task_id", "position");
CREATE INDEX "staff_task_events_task_id_created_at_idx" ON "staff_task_events"("task_id", "created_at");

-- AddForeignKey
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_previous_id_fkey" FOREIGN KEY ("previous_id") REFERENCES "staff_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "member_feedback"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_task_steps" ADD CONSTRAINT "staff_task_steps_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "staff_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_task_events" ADD CONSTRAINT "staff_task_events_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "staff_tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('task.create', 'BRANCH', false),
  ('task.read', 'BRANCH', false),
  ('task.manage', 'BRANCH', false),
  ('notify.tasks', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks'));
