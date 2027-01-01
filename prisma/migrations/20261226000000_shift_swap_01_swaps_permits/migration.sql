-- SHIFT-SWAP-01: shift swaps and time permits (owner approved the build on 2026-12-26, "ابنِ تبديل الورديات والأذونات",
-- after being shown that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * shift_swap_requests: a staff member asks a colleague to exchange one shift for another (SWAP) or to take one over
--     (COVER). The colleague answers first, then a manager decides. The names and times of the shifts are copied, so the
--     request still reads right after the plan changes; shift_id and colleague_shift_id go empty when the planner removes
--     the shift, and such a request can no longer be approved. expires_at: the start of the earlier shift.
--   * time_permits: a permit to arrive late, leave early or go out during a planned shift, from from_at to to_at.
--   * attendance_settings: the longest permit in minutes and the number of permits in a month (empty = no limit), and how
--     many hours before the shift a swap may still be asked for (0 = until it starts).
--   * permission_catalog: hr.requests.create, hr.swaps.approve, hr.permits.approve and notify.shifts (BRANCH).
--     staff_notification_preferences may hold 'shifts'.
-- No existing row changes, and lateness is counted as before until a permit is approved.
--
-- Rollback (the requests and permits are lost; shifts already exchanged stay exchanged):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.requests.create', 'hr.swaps.approve',
--      'hr.permits.approve', 'notify.shifts'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'shifts'; then put back the kind check without it.
--   3. DROP TABLE "shift_swap_requests", "time_permits";
--   4. ALTER TABLE "attendance_settings" DROP COLUMN "permit_max_minutes", DROP COLUMN "permits_per_month",
--      DROP COLUMN "swap_notice_hours";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterTable
ALTER TABLE "attendance_settings"
  ADD COLUMN "permit_max_minutes" SMALLINT,
  ADD COLUMN "permits_per_month" SMALLINT,
  ADD COLUMN "swap_notice_hours" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "attendance_settings_permit_max_chk" CHECK ("permit_max_minutes" IS NULL OR "permit_max_minutes" BETWEEN 5 AND 720),
  ADD CONSTRAINT "attendance_settings_permits_month_chk" CHECK ("permits_per_month" IS NULL OR "permits_per_month" BETWEEN 0 AND 31),
  ADD CONSTRAINT "attendance_settings_swap_notice_chk" CHECK ("swap_notice_hours" BETWEEN 0 AND 336);

-- CreateTable
CREATE TABLE "shift_swap_requests" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" VARCHAR(5) NOT NULL,
    "requester_id" UUID NOT NULL,
    "colleague_id" UUID NOT NULL,
    "shift_id" UUID,
    "shift_name" VARCHAR(80) NOT NULL,
    "shift_on" DATE NOT NULL,
    "shift_starts_at" TIMESTAMPTZ(6) NOT NULL,
    "shift_ends_at" TIMESTAMPTZ(6) NOT NULL,
    "colleague_shift_id" UUID,
    "colleague_shift_name" VARCHAR(80),
    "colleague_shift_on" DATE,
    "colleague_shift_starts_at" TIMESTAMPTZ(6),
    "colleague_shift_ends_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" VARCHAR(300),
    "status" VARCHAR(17) NOT NULL DEFAULT 'WAITING_COLLEAGUE',
    "requested_by_id" UUID NOT NULL,
    "answered_at" TIMESTAMPTZ(6),
    "answer_note" VARCHAR(300),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(300),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_swap_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shift_swap_requests_people_chk" CHECK ("requester_id" <> "colleague_id"),
    CONSTRAINT "shift_swap_requests_times_chk" CHECK (
      "shift_starts_at" < "shift_ends_at"
      AND ("colleague_shift_starts_at" IS NULL OR "colleague_shift_starts_at" < "colleague_shift_ends_at")
    ),
    -- An exchange names the colleague's shift; taking a shift over has none.
    CONSTRAINT "shift_swap_requests_kind_chk" CHECK (
      ("kind" = 'SWAP' AND "colleague_shift_name" IS NOT NULL AND "colleague_shift_on" IS NOT NULL
        AND "colleague_shift_starts_at" IS NOT NULL AND "colleague_shift_ends_at" IS NOT NULL)
      OR ("kind" = 'COVER' AND "colleague_shift_id" IS NULL AND "colleague_shift_name" IS NULL AND "colleague_shift_on" IS NULL
        AND "colleague_shift_starts_at" IS NULL AND "colleague_shift_ends_at" IS NULL)
    ),
    -- A manager decides only what the colleague accepted; the colleague may still step back until then.
    CONSTRAINT "shift_swap_requests_status_chk" CHECK (
      ("status" = 'WAITING_COLLEAGUE' AND "answered_at" IS NULL AND "decided_at" IS NULL AND "cancelled_at" IS NULL)
      OR ("status" IN ('WAITING_MANAGER', 'DECLINED') AND "answered_at" IS NOT NULL AND "decided_at" IS NULL AND "cancelled_at" IS NULL)
      OR ("status" IN ('APPROVED', 'REJECTED') AND "answered_at" IS NOT NULL AND "decided_at" IS NOT NULL AND "decided_by_id" IS NOT NULL AND "cancelled_at" IS NULL)
      OR ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND "decided_at" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "time_permits" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "kind" VARCHAR(5) NOT NULL,
    "work_date" DATE NOT NULL,
    "shift_name" VARCHAR(80) NOT NULL,
    "shift_starts_at" TIMESTAMPTZ(6) NOT NULL,
    "shift_ends_at" TIMESTAMPTZ(6) NOT NULL,
    "from_at" TIMESTAMPTZ(6) NOT NULL,
    "to_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" VARCHAR(300),
    "status" VARCHAR(9) NOT NULL DEFAULT 'PENDING',
    "requested_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" VARCHAR(300),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "time_permits_pkey" PRIMARY KEY ("id"),
    -- Inside the shift and never all of it: a whole day off is a leave.
    CONSTRAINT "time_permits_times_chk" CHECK (
      "shift_starts_at" <= "from_at" AND "from_at" < "to_at" AND "to_at" <= "shift_ends_at"
      AND NOT ("from_at" = "shift_starts_at" AND "to_at" = "shift_ends_at")
    ),
    CONSTRAINT "time_permits_kind_chk" CHECK (
      ("kind" = 'LATE' AND "from_at" = "shift_starts_at")
      OR ("kind" = 'EARLY' AND "to_at" = "shift_ends_at")
      OR ("kind" = 'OUT' AND "from_at" > "shift_starts_at" AND "to_at" < "shift_ends_at")
    ),
    CONSTRAINT "time_permits_status_chk" CHECK (
      ("status" = 'PENDING' AND "decided_at" IS NULL AND "cancelled_at" IS NULL)
      OR ("status" IN ('APPROVED', 'REJECTED') AND "decided_at" IS NOT NULL AND "decided_by_id" IS NOT NULL AND "cancelled_at" IS NULL)
      OR ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL AND "cancelled_by_id" IS NOT NULL)
    )
);

-- CreateIndex
CREATE INDEX "shift_swap_requests_branch_id_status_expires_at_idx" ON "shift_swap_requests"("branch_id", "status", "expires_at");
CREATE INDEX "shift_swap_requests_requester_id_created_at_idx" ON "shift_swap_requests"("requester_id", "created_at");
CREATE INDEX "shift_swap_requests_colleague_id_status_expires_at_idx" ON "shift_swap_requests"("colleague_id", "status", "expires_at");
CREATE INDEX "shift_swap_requests_shift_id_idx" ON "shift_swap_requests"("shift_id");
CREATE INDEX "shift_swap_requests_colleague_shift_id_idx" ON "shift_swap_requests"("colleague_shift_id");
CREATE INDEX "time_permits_branch_id_status_work_date_idx" ON "time_permits"("branch_id", "status", "work_date");
CREATE INDEX "time_permits_employee_profile_id_work_date_idx" ON "time_permits"("employee_profile_id", "work_date");

-- AddForeignKey
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_colleague_id_fkey" FOREIGN KEY ("colleague_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "employee_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "shift_swap_requests" ADD CONSTRAINT "shift_swap_requests_colleague_shift_id_fkey" FOREIGN KEY ("colleague_shift_id") REFERENCES "employee_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "time_permits" ADD CONSTRAINT "time_permits_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "time_permits" ADD CONSTRAINT "time_permits_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.requests.create', 'BRANCH', false),
  ('hr.swaps.approve', 'BRANCH', false),
  ('hr.permits.approve', 'BRANCH', false),
  ('notify.shifts', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts'));
