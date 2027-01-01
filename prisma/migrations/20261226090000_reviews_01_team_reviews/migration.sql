-- REVIEWS-01: monthly reviews of the team (owner approved the build on 2026-12-26, "ابنِ تقييمات الفريق", after being shown
-- that it adds tables in code only and that nothing is pushed or merged before they approve).
--   * staff_review_criteria: the items every review scores, one list for the club, with five to start from. An item is
--     switched off and never deleted, so old reviews keep it.
--   * staff_reviews: one review of one employee at one branch for one calendar month. A draft until it is shared; the
--     employee then reads it, confirms once and may answer. facts holds the month's figures as they were when it was shared.
--   * staff_review_scores: 1 to 5 for each item, with the item's name as it was that day.
--   * permission_catalog: hr.reviews.own, hr.reviews.read, hr.reviews.write and notify.reviews (BRANCH), and
--     hr.reviews.criteria (ORG). staff_notification_preferences may hold 'reviews'.
-- A review changes no pay, and no existing row changes.
--
-- Rollback (the reviews are lost, nothing else is):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('hr.reviews.own', 'hr.reviews.read',
--      'hr.reviews.write', 'hr.reviews.criteria', 'notify.reviews'); then the same codes FROM "permission_catalog" ("code").
--   2. DELETE FROM "staff_notification_preferences" WHERE "kind" = 'reviews'; then put back the kind check without it.
--   3. DROP TABLE "staff_review_scores", "staff_reviews", "staff_review_criteria";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "staff_review_criteria" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "name_en" VARCHAR(80),
    "help" VARCHAR(200),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_review_criteria_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_reviews" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "status" VARCHAR(6) NOT NULL DEFAULT 'DRAFT',
    "strengths" VARCHAR(1000),
    "improvements" VARCHAR(1000),
    "private_note" VARCHAR(1000),
    "facts" JSONB,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "shared_by_id" UUID,
    "shared_at" TIMESTAMPTZ(6),
    "acknowledged_at" TIMESTAMPTZ(6),
    "employee_reply" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "staff_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_reviews_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "staff_reviews_status_chk" CHECK ("status" IN ('DRAFT', 'SHARED')),
    -- Shared: who, when and with which figures. A draft has none of them, and nobody has read it.
    CONSTRAINT "staff_reviews_shared_chk" CHECK (
      ("status" = 'SHARED' AND "shared_by_id" IS NOT NULL AND "shared_at" IS NOT NULL AND "facts" IS NOT NULL)
      OR ("status" = 'DRAFT' AND "shared_by_id" IS NULL AND "shared_at" IS NULL AND "facts" IS NULL AND "acknowledged_at" IS NULL)
    ),
    CONSTRAINT "staff_reviews_reply_chk" CHECK ("employee_reply" IS NULL OR "acknowledged_at" IS NOT NULL)
);

CREATE TABLE "staff_review_scores" (
    "id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "criterion_id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "name_en" VARCHAR(80),
    "score" SMALLINT NOT NULL,
    "note" VARCHAR(300),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "staff_review_scores_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_review_scores_score_chk" CHECK ("score" BETWEEN 1 AND 5)
);

-- CreateIndex
-- Two items that are asked for never have the same name.
CREATE UNIQUE INDEX "staff_review_criteria_name_key" ON "staff_review_criteria"("name_ar") WHERE "is_active";
CREATE INDEX "staff_reviews_branch_id_month_idx" ON "staff_reviews"("branch_id", "month");
CREATE INDEX "staff_reviews_employee_profile_id_month_idx" ON "staff_reviews"("employee_profile_id", "month");
CREATE UNIQUE INDEX "staff_reviews_branch_id_employee_profile_id_month_key" ON "staff_reviews"("branch_id", "employee_profile_id", "month");
CREATE INDEX "staff_review_scores_criterion_id_idx" ON "staff_review_scores"("criterion_id");
CREATE UNIQUE INDEX "staff_review_scores_review_id_criterion_id_key" ON "staff_review_scores"("review_id", "criterion_id");

-- AddForeignKey
ALTER TABLE "staff_reviews" ADD CONSTRAINT "staff_reviews_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_reviews" ADD CONSTRAINT "staff_reviews_employee_profile_id_fkey" FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_review_scores" ADD CONSTRAINT "staff_review_scores_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "staff_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_review_scores" ADD CONSTRAINT "staff_review_scores_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "staff_review_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The five items a club starts from; the owner changes them on the page.
INSERT INTO "staff_review_criteria" ("id", "name_ar", "name_en", "help", "sort_order", "updated_at") VALUES
  (gen_random_uuid(), 'الالتزام بالمواعيد', 'Punctuality', 'الحضور في وقت الوردية وإبلاغ المدير قبل الغياب', 0, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'جودة العمل', 'Quality of work', 'إنهاء العمل كاملاً وبلا أخطاء متكررة', 1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'التعامل مع العملاء', 'Care for members', 'الترحيب بالأعضاء والرد عليهم وحل ما يطلبونه', 2, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'التعاون مع الفريق', 'Teamwork', 'مساعدة الزملاء وتسليم العمل بوضوح', 3, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'المظهر والنظافة', 'Appearance and tidiness', 'الزي ونظافة مكان العمل', 4, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.reviews.own', 'BRANCH', false),
  ('hr.reviews.read', 'BRANCH', false),
  ('hr.reviews.write', 'BRANCH', false),
  ('hr.reviews.criteria', 'ORG', false),
  ('notify.reviews', 'BRANCH', false);

ALTER TABLE "staff_notification_preferences" DROP CONSTRAINT "staff_notification_preferences_kind_chk";
ALTER TABLE "staff_notification_preferences" ADD CONSTRAINT "staff_notification_preferences_kind_chk"
  CHECK ("kind" IN ('subscriptions', 'leads', 'cash', 'whatsapp', 'attendance', 'leaves', 'followups', 'stock', 'payroll', 'contracts', 'bookings', 'expenses', 'people', 'feedback', 'tasks', 'shifts', 'targets', 'reviews'));
