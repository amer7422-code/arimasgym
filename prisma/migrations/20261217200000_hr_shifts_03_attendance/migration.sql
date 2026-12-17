-- HR-SHIFTS-03 (owner approval 2026-12-17, "نعم يمكنك الاستفادة من الصور", answering "build phase 3 with this
-- design and these three choices?"): staff shifts and staff attendance, apart from member check-in.
--   * shift_templates: reusable shifts of one branch (minutes after local midnight; an end at or before the start
--     ends the next day), with a break, a kind (STRICT or FLEXIBLE), overtime allowed and the usual weekdays.
--   * employee_shifts: one employee's shift on one working day, with the template's times copied in.
--   * employee_attendance_events: clock-ins and clock-outs (personal data: when a person worked). Never updated
--     except voided_at; a correction voids a row and adds a new one.
--   * employee_attendance_corrections: requests to add, move or void an event, with reason and decision.
--   * attendance_settings: per branch, the late and early-leave grace minutes and the planner's first weekday.
--   * permission_catalog: hr.shifts.read, hr.shifts.manage, hr.attendance.read, hr.attendance.record,
--     hr.attendance.correct (BRANCH, never the kiosk) and hr.attendance.scan (BRANCH; the kiosk may hold it, owner's
--     choice: the kiosk scans a staff member's code to record their attendance and nothing else), and
--     notify.attendance (BRANCH): the bell's attendance alerts. staff_notification_preferences may hold 'attendance'.
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.shifts.read', 'hr.shifts.manage',
--      'hr.attendance.read', 'hr.attendance.record', 'hr.attendance.correct', 'hr.attendance.scan', 'notify.attendance');
--      DELETE FROM "staff_notification_preferences" WHERE "kind" = 'attendance'; then put back the kind check without it.
--   2. DELETE FROM "permission_catalog" WHERE "code" IN (the same seven codes);
--   3. DROP TABLE "attendance_settings", "employee_attendance_corrections", "employee_attendance_events",
--      "employee_shifts", "shift_templates";   (loses shifts and attendance)
--   4. DROP TYPE "AttendanceCorrectionStatus", "AttendanceCorrectionAction", "AttendanceSource",
--      "AttendanceEventType", "ShiftKind";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed. Steps 3 and 4 can run after it.

CREATE TYPE "ShiftKind" AS ENUM ('STRICT', 'FLEXIBLE');

CREATE TYPE "AttendanceEventType" AS ENUM ('IN', 'OUT');

CREATE TYPE "AttendanceSource" AS ENUM ('MANUAL', 'QR', 'CORRECTION', 'IMPORT');

CREATE TYPE "AttendanceCorrectionAction" AS ENUM ('ADD', 'MOVE', 'VOID');

CREATE TYPE "AttendanceCorrectionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "shift_templates" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "start_minute" SMALLINT NOT NULL,
    "end_minute" SMALLINT NOT NULL,
    "break_minutes" SMALLINT NOT NULL DEFAULT 0,
    "kind" "ShiftKind" NOT NULL DEFAULT 'STRICT',
    "overtime_allowed" BOOLEAN NOT NULL DEFAULT false,
    "weekdays" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shift_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shift_templates_minutes" CHECK ("start_minute" BETWEEN 0 AND 1439 AND "end_minute" BETWEEN 0 AND 1439 AND "start_minute" <> "end_minute"),
    CONSTRAINT "shift_templates_break" CHECK ("break_minutes" BETWEEN 0 AND 240),
    CONSTRAINT "shift_templates_color" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$')
);

CREATE TABLE "employee_shifts" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "template_id" UUID,
    "work_date" DATE NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "color" VARCHAR(7) NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "break_minutes" SMALLINT NOT NULL DEFAULT 0,
    "kind" "ShiftKind" NOT NULL DEFAULT 'STRICT',
    "overtime_allowed" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_shifts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_shifts_order" CHECK ("ends_at" > "starts_at")
);

CREATE TABLE "employee_attendance_events" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "type" "AttendanceEventType" NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "source" "AttendanceSource" NOT NULL,
    "recorded_by_id" UUID,
    "voided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_attendance_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "employee_attendance_corrections" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "action" "AttendanceCorrectionAction" NOT NULL,
    "event_id" UUID,
    "type" "AttendanceEventType",
    "occurred_at" TIMESTAMPTZ(6),
    "reason" VARCHAR(300) NOT NULL,
    "status" "AttendanceCorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(300),
    "result_event_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_attendance_corrections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_attendance_corrections_shape" CHECK (
      ("action" = 'ADD' AND "event_id" IS NULL AND "type" IS NOT NULL AND "occurred_at" IS NOT NULL)
      OR ("action" = 'MOVE' AND "event_id" IS NOT NULL AND "occurred_at" IS NOT NULL)
      OR ("action" = 'VOID' AND "event_id" IS NOT NULL AND "occurred_at" IS NULL)
    ),
    CONSTRAINT "employee_attendance_corrections_decision" CHECK (
      ("status" = 'PENDING' AND "decided_by_id" IS NULL AND "decided_at" IS NULL)
      OR ("status" <> 'PENDING' AND "decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL)
    )
);

CREATE TABLE "attendance_settings" (
    "branch_id" UUID NOT NULL,
    "late_grace_minutes" SMALLINT NOT NULL DEFAULT 10,
    "early_leave_grace_minutes" SMALLINT NOT NULL DEFAULT 10,
    "week_starts_on" SMALLINT NOT NULL DEFAULT 6,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "attendance_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "attendance_settings_ranges" CHECK ("late_grace_minutes" BETWEEN 0 AND 120 AND "early_leave_grace_minutes" BETWEEN 0 AND 120 AND "week_starts_on" BETWEEN 0 AND 6)
);

CREATE INDEX "shift_templates_branch_id_idx" ON "shift_templates"("branch_id");

CREATE INDEX "employee_shifts_employee_profile_id_starts_at_idx" ON "employee_shifts"("employee_profile_id", "starts_at");

CREATE INDEX "employee_shifts_branch_id_work_date_idx" ON "employee_shifts"("branch_id", "work_date");

CREATE INDEX "employee_shifts_template_id_idx" ON "employee_shifts"("template_id");

CREATE INDEX "employee_attendance_events_employee_profile_id_occurred_at_idx" ON "employee_attendance_events"("employee_profile_id", "occurred_at");

CREATE INDEX "employee_attendance_events_branch_id_occurred_at_idx" ON "employee_attendance_events"("branch_id", "occurred_at");

CREATE INDEX "employee_attendance_corrections_branch_id_status_idx" ON "employee_attendance_corrections"("branch_id", "status");

CREATE INDEX "employee_attendance_corrections_employee_profile_id_created_at_idx" ON "employee_attendance_corrections"("employee_profile_id", "created_at");

ALTER TABLE "shift_templates" ADD CONSTRAINT "shift_templates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_shifts" ADD CONSTRAINT "employee_shifts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shift_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "employee_attendance_events" ADD CONSTRAINT "employee_attendance_events_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_attendance_events" ADD CONSTRAINT "employee_attendance_events_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_attendance_corrections" ADD CONSTRAINT "employee_attendance_corrections_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_attendance_corrections" ADD CONSTRAINT "employee_attendance_corrections_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendance_settings" ADD CONSTRAINT "attendance_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.shifts.read', 'BRANCH', false),
  ('hr.shifts.manage', 'BRANCH', false),
  ('hr.attendance.read', 'BRANCH', false),
  ('hr.attendance.record', 'BRANCH', false),
  ('hr.attendance.correct', 'BRANCH', false),
  ('hr.attendance.scan', 'BRANCH', true),
  ('notify.attendance', 'BRANCH', false);

-- The bell's new alert kind "attendance" (late or absent staff today, corrections waiting), with the employee
-- exceptions of NOTIF-RBAC-01. No setting rows exist for hr.attendance.read yet, so there is nothing to copy.
ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance'));
