-- POINTS-01: performance points and badges for the staff (owner picked them from the plan of the remaining pages on
-- 2027-01-02, after being shown that they are built in code only, change no pay, and are not pushed before they approve).
--   * staff_point_rules: what each thing is worth, one row per month in which the rules were changed. A month is counted with
--     the last row of it or before it, so a month that is over keeps its points. No row means that the points are off.
--   * staff_point_awards: a badge that a manager gave, with a few points and the reason. What else the points come from
--     (attendance, team tasks, targets, shared reviews) stays where it is and is counted each time; no total is stored.
--   * permission_catalog: hr.points.own, hr.points.read and hr.points.give (BRANCH), hr.points.rules (ORG).
-- Both tables start empty and no existing row changes, so nothing shows until the owner starts the points.
--
-- Rollback (loses the badges that were given; nothing else reads them):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" LIKE 'hr.points.%'; then the same codes FROM
--      "permission_catalog" ("code").
--   2. DROP TABLE "staff_point_awards", "staff_point_rules";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before the
-- code rollback is deployed.

-- CreateTable
CREATE TABLE "staff_point_rules" (
    "id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL,
    "on_time_day" SMALLINT NOT NULL,
    "task" SMALLINT NOT NULL,
    "target" SMALLINT NOT NULL,
    "review" SMALLINT NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_point_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_point_rules_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "staff_point_rules_values_chk" CHECK (
      "on_time_day" BETWEEN 0 AND 50 AND "task" BETWEEN 0 AND 50 AND "target" BETWEEN 0 AND 500 AND "review" BETWEEN 0 AND 500
    )
);

-- CreateTable
CREATE TABLE "staff_point_awards" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "badge" VARCHAR(10) NOT NULL,
    "points" SMALLINT NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "given_by_id" UUID NOT NULL,
    "given_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),

    CONSTRAINT "staff_point_awards_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_point_awards_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "staff_point_awards_badge_chk" CHECK ("badge" IN ('TEAMWORK', 'CARE', 'INITIATIVE', 'THANKS')),
    CONSTRAINT "staff_point_awards_points_chk" CHECK ("points" BETWEEN 0 AND 50),
    CONSTRAINT "staff_point_awards_cancel_chk" CHECK (("cancelled_at" IS NULL) = ("cancelled_by_id" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_point_rules_month_key" ON "staff_point_rules"("month");
CREATE INDEX "staff_point_awards_branch_id_month_idx" ON "staff_point_awards"("branch_id", "month");
CREATE INDEX "staff_point_awards_employee_profile_id_month_idx" ON "staff_point_awards"("employee_profile_id", "month");
-- One badge of a kind for a person in a month, so a second press never gives it twice. One taken back can be given again.
CREATE UNIQUE INDEX "staff_point_awards_once" ON "staff_point_awards"("branch_id", "employee_profile_id", "month", "badge") WHERE "cancelled_at" IS NULL;

-- AddForeignKey
ALTER TABLE "staff_point_awards" ADD CONSTRAINT "staff_point_awards_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_point_awards" ADD CONSTRAINT "staff_point_awards_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.points.own', 'BRANCH', false),
  ('hr.points.read', 'BRANCH', false),
  ('hr.points.give', 'BRANCH', false),
  ('hr.points.rules', 'ORG', false);
