-- FIT-PLANS-01: workout and nutrition library, templates and member plans (owner approved the build on 2026-12-25,
-- "أجّل الدمج وابنِ التمارين", after being shown that it adds tables in code only and that nothing is pushed or merged
-- before they approve).
--   * exercises (thirty ready ones) and meals: one library for the club. Switched off, never deleted.
--   * fitness_templates and fitness_template_items: ready workout or meal plans of 1 to 7 repeating days.
--   * member_fitness_plans and member_fitness_plan_items: what one member was given, with its own copy of each name.
--     At most one ACTIVE plan of each kind per member.
--   * package_fitness_templates: the template of each kind that comes with a package.
--   * subscription_settings: assign_plan_templates (off) and member_app_fitness_plans (on: the owner asked on
--     2026-12-25 that plans show in the member app once it is built).
--   * permission_catalog: fitness.library.manage, fitness.plan.read, fitness.plan.manage and fitness.plan.own (BRANCH).
-- No existing row changes.
--
-- Rollback (what was recorded in these tables is lost):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('fitness.library.manage', 'fitness.plan.read',
--      'fitness.plan.manage', 'fitness.plan.own'); then the same codes FROM "permission_catalog" ("code").
--   2. ALTER TABLE "subscription_settings" DROP COLUMN "assign_plan_templates", DROP COLUMN "member_app_fitness_plans";
--   3. DROP TABLE "package_fitness_templates", "member_fitness_plan_items", "member_fitness_plans",
--      "fitness_template_items", "fitness_templates", "meals", "exercises";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "exercises" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "muscle_group" VARCHAR(12) NOT NULL,
    "equipment" VARCHAR(80),
    "instructions" VARCHAR(2000),
    "video_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "exercises_muscle_group_chk" CHECK ("muscle_group" IN ('CHEST', 'BACK', 'SHOULDERS', 'ARMS', 'LEGS', 'GLUTES', 'CORE', 'FULL_BODY', 'CARDIO', 'STRETCH'))
);

-- CreateTable
CREATE TABLE "meals" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slot" VARCHAR(10) NOT NULL DEFAULT 'ANY',
    "ingredients" VARCHAR(2000),
    "preparation" VARCHAR(2000),
    "allergens" VARCHAR(200),
    "calories" SMALLINT,
    "protein_g" SMALLINT,
    "carbs_g" SMALLINT,
    "fat_g" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "meals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "meals_slot_chk" CHECK ("slot" IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK', 'ANY')),
    CONSTRAINT "meals_figures_chk" CHECK (
      ("calories" IS NULL OR "calories" BETWEEN 0 AND 5000) AND ("protein_g" IS NULL OR "protein_g" BETWEEN 0 AND 500)
      AND ("carbs_g" IS NULL OR "carbs_g" BETWEEN 0 AND 1000) AND ("fat_g" IS NULL OR "fat_g" BETWEEN 0 AND 500)
    )
);

-- CreateTable
CREATE TABLE "fitness_templates" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "goal" VARCHAR(160),
    "note" VARCHAR(2000),
    "days" SMALLINT NOT NULL,
    "weeks" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fitness_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fitness_templates_kind_chk" CHECK ("kind" IN ('WORKOUT', 'MEAL')),
    CONSTRAINT "fitness_templates_length_chk" CHECK (
      "days" BETWEEN 1 AND 7 AND ("weeks" IS NULL OR "weeks" BETWEEN 1 AND 52)
    )
);

-- CreateTable
CREATE TABLE "fitness_template_items" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "day_no" SMALLINT NOT NULL,
    "position" SMALLINT NOT NULL,
    "exercise_id" UUID,
    "meal_id" UUID,
    "slot" VARCHAR(10),
    "sets" SMALLINT,
    "reps" VARCHAR(20),
    "weight" VARCHAR(30),
    "minutes" SMALLINT,
    "rest_seconds" SMALLINT,
    "amount" VARCHAR(60),
    "note" VARCHAR(300),

    CONSTRAINT "fitness_template_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fitness_template_items_one_thing_chk" CHECK (("exercise_id" IS NULL) <> ("meal_id" IS NULL)),
    CONSTRAINT "fitness_template_items_day_chk" CHECK ("day_no" BETWEEN 1 AND 7 AND "position" >= 0),
    CONSTRAINT "fitness_template_items_slot_chk" CHECK ("slot" IS NULL OR ("meal_id" IS NOT NULL AND "slot" IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK', 'ANY'))),
    CONSTRAINT "fitness_template_items_figures_chk" CHECK (
      ("sets" IS NULL OR "sets" BETWEEN 1 AND 50) AND ("minutes" IS NULL OR "minutes" BETWEEN 1 AND 600)
      AND ("rest_seconds" IS NULL OR "rest_seconds" BETWEEN 0 AND 3600)
    )
);

-- CreateTable
CREATE TABLE "member_fitness_plans" (
    "id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "goal" VARCHAR(160),
    "note" VARCHAR(2000),
    "days" SMALLINT NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "status" VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    "template_id" UUID,
    "subscription_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_by_id" UUID,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "member_fitness_plans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_fitness_plans_kind_chk" CHECK ("kind" IN ('WORKOUT', 'MEAL')),
    CONSTRAINT "member_fitness_plans_dates_chk" CHECK (
      "days" BETWEEN 1 AND 7 AND ("ends_on" IS NULL OR "ends_on" >= "starts_on")
    ),
    CONSTRAINT "member_fitness_plans_status_chk" CHECK (
      "status" IN ('ACTIVE', 'ENDED') AND ("status" = 'ENDED') = ("ended_at" IS NOT NULL)
      AND ("ended_at" IS NULL) = ("ended_by_id" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "member_fitness_plan_items" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "day_no" SMALLINT NOT NULL,
    "position" SMALLINT NOT NULL,
    "exercise_id" UUID,
    "meal_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "slot" VARCHAR(10),
    "sets" SMALLINT,
    "reps" VARCHAR(20),
    "weight" VARCHAR(30),
    "minutes" SMALLINT,
    "rest_seconds" SMALLINT,
    "amount" VARCHAR(60),
    "note" VARCHAR(300),

    CONSTRAINT "member_fitness_plan_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_fitness_plan_items_one_thing_chk" CHECK (("exercise_id" IS NULL) <> ("meal_id" IS NULL)),
    CONSTRAINT "member_fitness_plan_items_day_chk" CHECK ("day_no" BETWEEN 1 AND 7 AND "position" >= 0),
    CONSTRAINT "member_fitness_plan_items_slot_chk" CHECK ("slot" IS NULL OR ("meal_id" IS NOT NULL AND "slot" IN ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK', 'ANY'))),
    CONSTRAINT "member_fitness_plan_items_figures_chk" CHECK (
      ("sets" IS NULL OR "sets" BETWEEN 1 AND 50) AND ("minutes" IS NULL OR "minutes" BETWEEN 1 AND 600)
      AND ("rest_seconds" IS NULL OR "rest_seconds" BETWEEN 0 AND 3600)
    )
);

-- CreateTable
CREATE TABLE "package_fitness_templates" (
    "plan_id" UUID NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "template_id" UUID NOT NULL,

    CONSTRAINT "package_fitness_templates_pkey" PRIMARY KEY ("plan_id", "kind"),
    CONSTRAINT "package_fitness_templates_kind_chk" CHECK ("kind" IN ('WORKOUT', 'MEAL'))
);

-- AlterTable
ALTER TABLE "subscription_settings" ADD COLUMN "assign_plan_templates" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "member_app_fitness_plans" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "exercises_muscle_group_idx" ON "exercises"("muscle_group");
CREATE INDEX "meals_slot_idx" ON "meals"("slot");
CREATE INDEX "fitness_templates_kind_is_active_idx" ON "fitness_templates"("kind", "is_active");
CREATE INDEX "fitness_template_items_exercise_id_idx" ON "fitness_template_items"("exercise_id");
CREATE INDEX "fitness_template_items_meal_id_idx" ON "fitness_template_items"("meal_id");
CREATE UNIQUE INDEX "fitness_template_items_template_id_position_key" ON "fitness_template_items"("template_id", "position");
CREATE INDEX "member_fitness_plans_member_id_kind_status_idx" ON "member_fitness_plans"("member_id", "kind", "status");
CREATE INDEX "member_fitness_plans_branch_id_idx" ON "member_fitness_plans"("branch_id");
CREATE INDEX "member_fitness_plans_template_id_idx" ON "member_fitness_plans"("template_id");
CREATE INDEX "member_fitness_plans_subscription_id_idx" ON "member_fitness_plans"("subscription_id");
CREATE INDEX "member_fitness_plan_items_exercise_id_idx" ON "member_fitness_plan_items"("exercise_id");
CREATE INDEX "member_fitness_plan_items_meal_id_idx" ON "member_fitness_plan_items"("meal_id");
CREATE UNIQUE INDEX "member_fitness_plan_items_plan_id_position_key" ON "member_fitness_plan_items"("plan_id", "position");
CREATE INDEX "package_fitness_templates_template_id_idx" ON "package_fitness_templates"("template_id");

-- One running plan of each kind per member.
CREATE UNIQUE INDEX "member_fitness_plans_one_active_key" ON "member_fitness_plans"("member_id", "kind") WHERE "status" = 'ACTIVE';

-- AddForeignKey
ALTER TABLE "fitness_template_items" ADD CONSTRAINT "fitness_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "fitness_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fitness_template_items" ADD CONSTRAINT "fitness_template_items_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fitness_template_items" ADD CONSTRAINT "fitness_template_items_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plans" ADD CONSTRAINT "member_fitness_plans_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plans" ADD CONSTRAINT "member_fitness_plans_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plans" ADD CONSTRAINT "member_fitness_plans_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "fitness_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plans" ADD CONSTRAINT "member_fitness_plans_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plan_items" ADD CONSTRAINT "member_fitness_plan_items_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "member_fitness_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plan_items" ADD CONSTRAINT "member_fitness_plan_items_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "member_fitness_plan_items" ADD CONSTRAINT "member_fitness_plan_items_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "package_fitness_templates" ADD CONSTRAINT "package_fitness_templates_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "package_fitness_templates" ADD CONSTRAINT "package_fitness_templates_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "fitness_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Common exercises to start from. The club renames them, adds its own or switches them off.
INSERT INTO "exercises" ("id", "name", "muscle_group", "equipment", "updated_at") VALUES
  (gen_random_uuid(), 'ضغط الصدر بالبار', 'CHEST', 'بار ومقعد', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ضغط الصدر المائل بالدمبل', 'CHEST', 'دمبل ومقعد', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تفتيح الصدر بالكابل', 'CHEST', 'كابل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تمرين الضغط', 'CHEST', NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'سحب أمامي واسع', 'BACK', 'جهاز سحب', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تجديف بالبار', 'BACK', 'بار', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تجديف جالس بالكابل', 'BACK', 'كابل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'العقلة', 'BACK', 'عقلة', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ضغط الكتف بالدمبل', 'SHOULDERS', 'دمبل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'رفرفة جانبية', 'SHOULDERS', 'دمبل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'رفرفة خلفية', 'SHOULDERS', 'دمبل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مرجحة البايسبس بالبار', 'ARMS', 'بار', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مرجحة المطرقة', 'ARMS', 'دمبل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ضغط الترايسبس بالكابل', 'ARMS', 'كابل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'المتوازي', 'ARMS', 'متوازي', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'القرفصاء بالبار', 'LEGS', 'بار وحامل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ضغط الأرجل', 'LEGS', 'جهاز ضغط الأرجل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تمديد الأرجل', 'LEGS', 'جهاز', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ثني الأرجل الخلفي', 'LEGS', 'جهاز', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'رفع السمانة واقفاً', 'LEGS', 'جهاز', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'الاندفاع بالدمبل', 'GLUTES', 'دمبل', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'دفع الورك', 'GLUTES', 'بار ومقعد', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'الرفعة الميتة', 'FULL_BODY', 'بار', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'البلانك', 'CORE', NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'تمرين البطن', 'CORE', NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'رفع الأرجل', 'CORE', NULL, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'المشي على السير', 'CARDIO', 'سير كهربائي', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'الدراجة الثابتة', 'CARDIO', 'دراجة', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'جهاز التجديف', 'CARDIO', 'جهاز تجديف', CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'إطالة عامة', 'STRETCH', NULL, CURRENT_TIMESTAMP);

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('fitness.library.manage', 'BRANCH', false),
  ('fitness.plan.read', 'BRANCH', false),
  ('fitness.plan.manage', 'BRANCH', false),
  ('fitness.plan.own', 'BRANCH', false);
