-- TRN-FILE-01: the trainer's file and schedule (owner asked for it on 2027-01-01, "ابنِ ملف المدرب", after being shown that
-- it adds tables in code only and that pushing and publishing wait for their approval).
--   * trainer_profiles: one row for a trainer with their specialities, a short introduction and the year they started.
--   * trainer_certificates: a trainer's certificates with the day they end. The paper itself stays in the staff documents.
--   * trainer_appointments: planned training sessions of a member with their trainer: planned, done, missed or cancelled.
--     It holds no balance. A done one names the trainer session recorded for it, when the package takes one that way.
--   * permission_catalog: trainer.profile.manage, trainer.schedule.manage and trainer.schedule.own (BRANCH).
-- No existing row changes.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('trainer.profile.manage', 'trainer.schedule.manage',
--      'trainer.schedule.own'); then the same codes FROM "permission_catalog" ("code").
--   2. DROP TABLE "trainer_appointments", "trainer_certificates", "trainer_profiles";
--      Trainer sessions already recorded, and the balances, stay as they are.
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "trainer_profiles" (
    "user_id" UUID NOT NULL,
    "specialities" VARCHAR(40)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(40)[],
    "bio" VARCHAR(600),
    "experience_since" SMALLINT,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trainer_profiles_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "trainer_profiles_specialities_chk" CHECK (cardinality("specialities") <= 10),
    CONSTRAINT "trainer_profiles_experience_chk" CHECK ("experience_since" IS NULL OR "experience_since" BETWEEN 1950 AND 2100)
);

ALTER TABLE "trainer_profiles" ADD CONSTRAINT "trainer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "trainer_certificates" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "issuer" VARCHAR(120),
    "issued_on" DATE,
    "expires_on" DATE,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trainer_certificates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trainer_certificates_dates_chk" CHECK ("issued_on" IS NULL OR "expires_on" IS NULL OR "expires_on" >= "issued_on")
);

CREATE INDEX "trainer_certificates_user_id_idx" ON "trainer_certificates"("user_id");

ALTER TABLE "trainer_certificates" ADD CONSTRAINT "trainer_certificates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "trainer_appointments" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(9) NOT NULL DEFAULT 'PLANNED',
    "note" VARCHAR(300),
    "session_id" UUID,
    "make_up_for_id" UUID,
    "created_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "trainer_appointments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trainer_appointments_status_chk" CHECK ("status" IN ('PLANNED', 'DONE', 'MISSED', 'CANCELLED')),
    CONSTRAINT "trainer_appointments_times_chk" CHECK ("ends_at" > "starts_at"),
    CONSTRAINT "trainer_appointments_decided_chk" CHECK (("status" = 'PLANNED') = ("decided_at" IS NULL)),
    -- Only a session that took place can have taken one from the package.
    CONSTRAINT "trainer_appointments_session_chk" CHECK ("session_id" IS NULL OR "status" = 'DONE'),
    CONSTRAINT "trainer_appointments_make_up_chk" CHECK ("make_up_for_id" IS NULL OR "make_up_for_id" <> "id")
);

CREATE UNIQUE INDEX "trainer_appointments_session_id_key" ON "trainer_appointments"("session_id");
CREATE UNIQUE INDEX "trainer_appointments_make_up_for_id_key" ON "trainer_appointments"("make_up_for_id");
CREATE INDEX "trainer_appointments_trainer_id_starts_at_idx" ON "trainer_appointments"("trainer_id", "starts_at");
CREATE INDEX "trainer_appointments_branch_id_starts_at_idx" ON "trainer_appointments"("branch_id", "starts_at");
CREATE INDEX "trainer_appointments_member_id_starts_at_idx" ON "trainer_appointments"("member_id", "starts_at");
CREATE INDEX "trainer_appointments_subscription_id_status_idx" ON "trainer_appointments"("subscription_id", "status");

ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "trainer_session_consumptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trainer_appointments" ADD CONSTRAINT "trainer_appointments_make_up_for_id_fkey" FOREIGN KEY ("make_up_for_id") REFERENCES "trainer_appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The permissions. Roles get them from the code's defaults; the owner changes them in Settings > Roles.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('trainer.profile.manage', 'BRANCH', false),
  ('trainer.schedule.manage', 'BRANCH', false),
  ('trainer.schedule.own', 'BRANCH', false);
