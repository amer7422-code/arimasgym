-- HR-PEOPLE-09: hiring, staff documents, warnings, training and announcements (owner approved the build on 2026-12-25,
-- "ابنِ الموارد البشرية", after being shown that it adds tables and that nothing is pushed or merged before they approve).
--   * hr_files: the bytes of a CV or a staff document, kept apart so no list loads them.
--   * job_openings, job_applicants and job_applicant_events: a branch's vacancies, who applied and each step.
--   * employee_document_types (seven ready ones) and employee_documents: what the club keeps for each employee, and
--     when it runs out. Removing one deletes its file and keeps the row.
--   * employee_warnings: warnings and what the employee answered. Withdrawn, never deleted. They change no pay.
--   * training_courses and training_assignments: courses, who takes them, by when, and when a certificate runs out.
--   * staff_announcements and staff_announcement_reads: news for the staff and who has read it.
--   * staff_screen_settings: three switches for the new tabs of the employee file, all on.
--   * permission_catalog: nine hr.* permissions and notify.people (BRANCH). staff_notification_preferences may hold
--     'people'.
-- No existing row changes.
--
-- Rollback (what was recorded in these tables is lost):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.hiring.read', 'hr.hiring.manage',
--      'hr.documents.read', 'hr.documents.manage', 'hr.warnings.read', 'hr.warnings.manage', 'hr.training.read',
--      'hr.training.manage', 'hr.announcements.manage', 'notify.people'); then the same codes FROM "permission_catalog"
--      ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'people'; then put back the kind check without it.
--   3. ALTER TABLE "staff_screen_settings" DROP COLUMN "tab_documents", DROP COLUMN "tab_warnings",
--      DROP COLUMN "tab_training";
--   4. DROP TABLE "staff_announcement_reads", "staff_announcements", "training_assignments", "training_courses",
--      "employee_warnings", "employee_documents", "employee_document_types", "job_applicant_events", "job_applicants",
--      "job_openings", "hr_files";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "hr_files" (
    "id" UUID NOT NULL,
    "file_name" VARCHAR(160) NOT NULL,
    "content_type" VARCHAR(60) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploaded_by_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "hr_files_type_chk" CHECK ("content_type" IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT "hr_files_size_chk" CHECK ("byte_size" > 0 AND "byte_size" <= 3000000)
);

-- CreateTable
CREATE TABLE "job_openings" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "classification" "StaffClassification",
    "positions" SMALLINT NOT NULL DEFAULT 1,
    "description" VARCHAR(2000),
    "closes_on" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'OPEN',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "job_openings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "job_openings_positions_chk" CHECK ("positions" BETWEEN 1 AND 99),
    CONSTRAINT "job_openings_status_chk" CHECK ("status" IN ('OPEN', 'CLOSED')),
    CONSTRAINT "job_openings_closed_chk" CHECK (("status" = 'CLOSED') = ("closed_at" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "job_applicants" (
    "id" UUID NOT NULL,
    "opening_id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(40) NOT NULL,
    "email" VARCHAR(160),
    "source" VARCHAR(80),
    "note" VARCHAR(1000),
    "stage" VARCHAR(10) NOT NULL DEFAULT 'NEW',
    "interview_at" TIMESTAMPTZ(6),
    "rating" SMALLINT,
    "cv_file_id" UUID,
    "employee_profile_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stage_changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "job_applicants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "job_applicants_stage_chk" CHECK ("stage" IN ('NEW', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED', 'WITHDRAWN')),
    CONSTRAINT "job_applicants_rating_chk" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5),
    CONSTRAINT "job_applicants_employee_chk" CHECK ("employee_profile_id" IS NULL OR "stage" = 'HIRED')
);

-- CreateTable
CREATE TABLE "job_applicant_events" (
    "id" UUID NOT NULL,
    "applicant_id" UUID NOT NULL,
    "from_stage" VARCHAR(10),
    "to_stage" VARCHAR(10) NOT NULL,
    "note" VARCHAR(500),
    "by_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_applicant_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_document_types" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "name_en" VARCHAR(80) NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "has_expiry" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" SMALLINT NOT NULL DEFAULT 100,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employee_document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_documents" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "type_id" UUID NOT NULL,
    "issued_on" DATE,
    "expires_on" DATE,
    "note" VARCHAR(500),
    "file_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_by_id" UUID,
    "removed_at" TIMESTAMPTZ(6),
    "removed_reason" VARCHAR(300),

    CONSTRAINT "employee_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_documents_dates_chk" CHECK ("issued_on" IS NULL OR "expires_on" IS NULL OR "expires_on" >= "issued_on"),
    CONSTRAINT "employee_documents_removed_chk" CHECK (
      ("removed_at" IS NULL) = ("removed_by_id" IS NULL) AND ("removed_at" IS NULL OR "file_id" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "employee_warnings" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "level" VARCHAR(10) NOT NULL,
    "happened_on" DATE NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "required_action" VARCHAR(1000),
    "ends_on" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'ISSUED',
    "issued_by_id" UUID NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_at" TIMESTAMPTZ(6),
    "employee_reply" VARCHAR(1000),
    "withdrawn_by_id" UUID,
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawn_reason" VARCHAR(500),

    CONSTRAINT "employee_warnings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employee_warnings_level_chk" CHECK ("level" IN ('VERBAL', 'WRITTEN', 'FINAL')),
    CONSTRAINT "employee_warnings_status_chk" CHECK ("status" IN ('ISSUED', 'WITHDRAWN')),
    CONSTRAINT "employee_warnings_dates_chk" CHECK ("ends_on" IS NULL OR "ends_on" >= "happened_on"),
    CONSTRAINT "employee_warnings_reply_chk" CHECK ("employee_reply" IS NULL OR "acknowledged_at" IS NOT NULL),
    CONSTRAINT "employee_warnings_withdrawn_chk" CHECK (
      ("status" = 'WITHDRAWN') = ("withdrawn_at" IS NOT NULL)
      AND ("withdrawn_at" IS NULL) = ("withdrawn_by_id" IS NULL)
      AND ("withdrawn_at" IS NULL) = ("withdrawn_reason" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "training_courses" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "link" VARCHAR(500),
    "valid_months" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "training_courses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "training_courses_valid_chk" CHECK ("valid_months" IS NULL OR "valid_months" BETWEEN 1 AND 120)
);

-- CreateTable
CREATE TABLE "training_assignments" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "due_on" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'ASSIGNED',
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reported_at" TIMESTAMPTZ(6),
    "completed_on" DATE,
    "score" SMALLINT,
    "note" VARCHAR(500),
    "valid_until" DATE,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "training_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "training_assignments_status_chk" CHECK ("status" IN ('ASSIGNED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT "training_assignments_score_chk" CHECK ("score" IS NULL OR "score" BETWEEN 0 AND 100),
    CONSTRAINT "training_assignments_decided_chk" CHECK (
      ("status" = 'ASSIGNED') = ("decided_at" IS NULL)
      AND ("decided_at" IS NULL) = ("decided_by_id" IS NULL)
      AND ("status" = 'COMPLETED') = ("completed_on" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "staff_announcements" (
    "id" UUID NOT NULL,
    "branch_id" UUID,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "audience" "StaffClassification"[] NOT NULL DEFAULT ARRAY[]::"StaffClassification"[],
    "must_read" BOOLEAN NOT NULL DEFAULT false,
    "ends_on" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PUBLISHED',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_by_id" UUID,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "staff_announcements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_announcements_status_chk" CHECK ("status" IN ('PUBLISHED', 'ARCHIVED')),
    CONSTRAINT "staff_announcements_archived_chk" CHECK (
      ("status" = 'ARCHIVED') = ("archived_at" IS NOT NULL) AND ("archived_at" IS NULL) = ("archived_by_id" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "staff_announcement_reads" (
    "announcement_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_announcement_reads_pkey" PRIMARY KEY ("announcement_id", "user_id")
);

-- AlterTable
ALTER TABLE "staff_screen_settings" ADD COLUMN "tab_documents" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "tab_training" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "tab_warnings" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "job_openings_branch_id_status_idx" ON "job_openings"("branch_id", "status");
CREATE UNIQUE INDEX "job_applicants_cv_file_id_key" ON "job_applicants"("cv_file_id");
CREATE INDEX "job_applicants_opening_id_stage_idx" ON "job_applicants"("opening_id", "stage");
CREATE INDEX "job_applicants_employee_profile_id_idx" ON "job_applicants"("employee_profile_id");
CREATE INDEX "job_applicant_events_applicant_id_at_idx" ON "job_applicant_events"("applicant_id", "at");
CREATE UNIQUE INDEX "employee_documents_file_id_key" ON "employee_documents"("file_id");
CREATE INDEX "employee_documents_employee_profile_id_type_id_idx" ON "employee_documents"("employee_profile_id", "type_id");
CREATE INDEX "employee_documents_type_id_idx" ON "employee_documents"("type_id");
CREATE INDEX "employee_documents_expires_on_idx" ON "employee_documents"("expires_on");
CREATE INDEX "employee_warnings_employee_profile_id_happened_on_idx" ON "employee_warnings"("employee_profile_id", "happened_on");
CREATE INDEX "employee_warnings_branch_id_happened_on_idx" ON "employee_warnings"("branch_id", "happened_on");
CREATE INDEX "training_assignments_employee_profile_id_status_idx" ON "training_assignments"("employee_profile_id", "status");
CREATE INDEX "training_assignments_branch_id_status_idx" ON "training_assignments"("branch_id", "status");
CREATE INDEX "training_assignments_course_id_idx" ON "training_assignments"("course_id");
CREATE INDEX "staff_announcements_status_created_at_idx" ON "staff_announcements"("status", "created_at");
CREATE INDEX "staff_announcements_branch_id_idx" ON "staff_announcements"("branch_id");
CREATE INDEX "staff_announcement_reads_user_id_idx" ON "staff_announcement_reads"("user_id");

-- AddForeignKey
ALTER TABLE "job_openings" ADD CONSTRAINT "job_openings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_applicants" ADD CONSTRAINT "job_applicants_opening_id_fkey" FOREIGN KEY ("opening_id") REFERENCES "job_openings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_applicants" ADD CONSTRAINT "job_applicants_cv_file_id_fkey" FOREIGN KEY ("cv_file_id") REFERENCES "hr_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "job_applicants" ADD CONSTRAINT "job_applicants_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_applicant_events" ADD CONSTRAINT "job_applicant_events_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "job_applicants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "employee_document_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_documents" ADD CONSTRAINT "employee_documents_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "hr_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "employee_warnings" ADD CONSTRAINT "employee_warnings_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_warnings" ADD CONSTRAINT "employee_warnings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "training_assignments" ADD CONSTRAINT "training_assignments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "training_courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "training_assignments" ADD CONSTRAINT "training_assignments_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "training_assignments" ADD CONSTRAINT "training_assignments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_announcements" ADD CONSTRAINT "staff_announcements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_announcement_reads" ADD CONSTRAINT "staff_announcement_reads_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "staff_announcements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_announcement_reads" ADD CONSTRAINT "staff_announcement_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Warnings are withdrawn and documents removed with a reason; an applicant's history is never rewritten.
CREATE TRIGGER employee_warnings_no_delete BEFORE DELETE ON "employee_warnings" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER employee_documents_no_delete BEFORE DELETE ON "employee_documents" FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER job_applicant_events_immutable BEFORE UPDATE OR DELETE ON "job_applicant_events" FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- The ready kinds of document. The owner renames, adds or switches them off, and says which every employee must have.
INSERT INTO "employee_document_types" ("id", "name_ar", "name_en", "is_required", "has_expiry", "sort_order", "updated_at") VALUES
  (gen_random_uuid(), 'بطاقة الهوية', 'ID card', false, true, 10, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'جواز السفر', 'Passport', false, true, 20, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تصريح العمل أو الإقامة', 'Work or residence permit', false, true, 30, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'عقد موقّع', 'Signed contract', false, false, 40, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'شهادة صحية', 'Health certificate', false, true, 50, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'شهادة مهنية', 'Professional certificate', false, true, 60, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مستند آخر', 'Other document', false, false, 70, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.hiring.read', 'BRANCH', false),
  ('hr.hiring.manage', 'BRANCH', false),
  ('hr.documents.read', 'BRANCH', false),
  ('hr.documents.manage', 'BRANCH', false),
  ('hr.warnings.read', 'BRANCH', false),
  ('hr.warnings.manage', 'BRANCH', false),
  ('hr.training.read', 'BRANCH', false),
  ('hr.training.manage', 'BRANCH', false),
  ('hr.announcements.manage', 'BRANCH', false),
  ('notify.people', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people'));
