-- FOLLOW-UP-01: calls and follow-up (owner picked this batch on 2027-01-01, "ابنِ المكالمات أولاً", after being shown that it
-- adds tables in code only and that nothing is pushed or merged before they approve).
--   * lead_follow_ups and member_follow_ups stay the one record of every contact. They gain how it was made (leads), what
--     came of it, and for a lead the day it was due, so that "done on time" can be told. member_follow_ups.planned is false
--     for a contact that nobody had planned.
--   * leads gain the time they first reached each stage. A trigger writes it, because six places change a lead's status.
--     Existing leads are filled from the audit log, the recorded follow-ups and the used invitation passes; where none of
--     them says, the time stays empty and the funnel goes by the lead's status alone.
--   * follow_up_templates: ready texts. follow_up_sequences: steps with days. follow_up_runs: one person going through the
--     steps, with a copy of them, so that changing the steps never changes what has started. All start empty.
--   * follow_up_settings: per branch, the days of grace and the goal of the on-time report.
--   * permission_catalog: followup.log.view and followup.report.view (BRANCH), followup.template.manage and
--     followup.settings.manage (ORG).
-- No message is ever sent by this migration or by the steps.
--
-- Rollback:
--   1. DELETE FROM "role_permission_settings" WHERE "permission" IN ('followup.log.view', 'followup.report.view',
--      'followup.template.manage', 'followup.settings.manage'); then the same codes FROM "permission_catalog" ("code").
--   2. ALTER TABLE "member_follow_ups" DROP COLUMN "result", DROP COLUMN "planned", DROP COLUMN "run_id", DROP COLUMN "run_step";
--      ALTER TABLE "lead_follow_ups" DROP COLUMN "channel", DROP COLUMN "result", DROP COLUMN "due_at";
--   3. DROP TABLE "follow_up_runs", "follow_up_sequences", "follow_up_templates", "follow_up_settings";
--   4. DROP TRIGGER "leads_stage_times" ON "leads"; DROP FUNCTION "leads_stage_times"(); ALTER TABLE "leads"
--      DROP COLUMN "contacted_at", DROP COLUMN "trial_at", DROP COLUMN "converted_at", DROP COLUMN "lost_at";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 1 comes before
-- the code rollback is deployed.

-- CreateTable
CREATE TABLE "follow_up_templates" (
    "id" UUID NOT NULL,
    "situation" VARCHAR(20) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "follow_up_templates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "follow_up_templates_situation_chk" CHECK ("situation" IN ('NEW_LEAD', 'NO_ANSWER', 'TRIAL', 'EXPIRING', 'ENDED', 'ABSENT', 'GENERAL'))
);

-- CreateTable
CREATE TABLE "follow_up_sequences" (
    "id" UUID NOT NULL,
    "branch_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "audience" VARCHAR(10) NOT NULL,
    "starts" VARCHAR(10) NOT NULL DEFAULT 'MANUAL',
    "steps" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "follow_up_sequences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "follow_up_sequences_audience_chk" CHECK ("audience" IN ('LEAD', 'MEMBER')),
    CONSTRAINT "follow_up_sequences_starts_chk" CHECK ("starts" = 'MANUAL' OR ("starts" = 'NEW_LEAD' AND "audience" = 'LEAD')),
    CONSTRAINT "follow_up_sequences_steps_chk" CHECK (jsonb_typeof("steps") = 'array')
);

-- CreateTable
CREATE TABLE "follow_up_runs" (
    "id" UUID NOT NULL,
    "sequence_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "lead_id" UUID,
    "member_id" UUID,
    "steps" JSONB NOT NULL,
    "step_index" INTEGER NOT NULL DEFAULT 0,
    "started_on" DATE NOT NULL,
    "assigned_to_id" UUID,
    "status" VARCHAR(10) NOT NULL DEFAULT 'RUNNING',
    "stop_reason" VARCHAR(20),
    "started_by_id" UUID,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_by_id" UUID,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "follow_up_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "follow_up_runs_person_chk" CHECK (num_nonnulls("lead_id", "member_id") = 1),
    CONSTRAINT "follow_up_runs_step_chk" CHECK ("step_index" >= 0),
    CONSTRAINT "follow_up_runs_status_chk" CHECK ("status" IN ('RUNNING', 'FINISHED', 'STOPPED')),
    CONSTRAINT "follow_up_runs_end_chk" CHECK (("status" = 'RUNNING') = ("ended_at" IS NULL)),
    CONSTRAINT "follow_up_runs_reason_chk" CHECK (("status" = 'STOPPED') = ("stop_reason" IS NOT NULL)
      AND ("stop_reason" IS NULL OR "stop_reason" IN ('SUBSCRIBED', 'CONVERTED', 'LOST', 'STAFF', 'MERGED')))
);

-- CreateTable
CREATE TABLE "follow_up_settings" (
    "branch_id" UUID NOT NULL,
    "grace_days" SMALLINT NOT NULL DEFAULT 0,
    "goal_percent" SMALLINT,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "follow_up_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "follow_up_settings_grace_chk" CHECK ("grace_days" BETWEEN 0 AND 7),
    CONSTRAINT "follow_up_settings_goal_chk" CHECK ("goal_percent" IS NULL OR "goal_percent" BETWEEN 1 AND 100)
);

-- AlterTable
ALTER TABLE "lead_follow_ups"
  ADD COLUMN "channel" VARCHAR(16),
  ADD COLUMN "result" VARCHAR(20),
  ADD COLUMN "due_at" TIMESTAMPTZ(6),
  ADD CONSTRAINT "lead_follow_ups_channel_chk" CHECK ("channel" IS NULL OR "channel" IN ('CALL', 'WHATSAPP', 'VISIT', 'OTHER')),
  ADD CONSTRAINT "lead_follow_ups_result_chk" CHECK ("result" IS NULL OR "result" IN ('ANSWERED', 'INTERESTED', 'CALL_LATER', 'VISIT_BOOKED', 'NOT_INTERESTED', 'MESSAGE_SENT', 'NO_ANSWER', 'WRONG_NUMBER'));

-- AlterTable
ALTER TABLE "member_follow_ups"
  ADD COLUMN "result" VARCHAR(20),
  ADD COLUMN "planned" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "run_id" UUID,
  ADD COLUMN "run_step" INTEGER,
  ADD CONSTRAINT "member_follow_ups_result_chk" CHECK ("result" IS NULL OR "result" IN ('ANSWERED', 'INTERESTED', 'CALL_LATER', 'VISIT_BOOKED', 'NOT_INTERESTED', 'MESSAGE_SENT', 'NO_ANSWER', 'WRONG_NUMBER'));

-- AlterTable
ALTER TABLE "leads"
  ADD COLUMN "contacted_at" TIMESTAMPTZ(6),
  ADD COLUMN "trial_at" TIMESTAMPTZ(6),
  ADD COLUMN "converted_at" TIMESTAMPTZ(6),
  ADD COLUMN "lost_at" TIMESTAMPTZ(6);

-- Existing leads: when they first reached each stage, as far as it was written down.
WITH moves AS (
  SELECT a."entity_id" AS lead_id,
         min(a."created_at") FILTER (WHERE a."action" = 'LEAD_UPDATED' AND a."data" #>> '{after,status}' = 'CONTACTED') AS contacted,
         min(a."created_at") FILTER (WHERE a."action" = 'LEAD_UPDATED' AND a."data" #>> '{after,status}' = 'TRIAL') AS trial,
         max(a."created_at") FILTER (WHERE a."action" = 'LEAD_UPDATED' AND a."data" #>> '{after,status}' = 'LOST' AND a."data" #>> '{before,status}' <> 'LOST') AS lost,
         min(a."created_at") FILTER (WHERE a."action" = 'LEAD_CONVERTED') AS converted
    FROM "audit_logs" a
   WHERE a."entity" = 'lead' AND a."action" IN ('LEAD_UPDATED', 'LEAD_CONVERTED')
   GROUP BY a."entity_id"
), contacts AS (
  SELECT f."lead_id", min(f."created_at") AS contacted FROM "lead_follow_ups" f GROUP BY f."lead_id"
)
UPDATE "leads" l
   SET "contacted_at" = LEAST(m.contacted, c.contacted),
       "trial_at" = LEAST(m.trial, l."invite_used_at"),
       "converted_at" = CASE WHEN l."status" = 'CONVERTED' THEN m.converted END,
       "lost_at" = CASE WHEN l."status" = 'LOST' THEN m.lost END
  FROM "leads" x
  LEFT JOIN moves m ON m.lead_id = x."id"::text
  LEFT JOIN contacts c ON c."lead_id" = x."id"
 WHERE x."id" = l."id";

-- CreateIndex
CREATE INDEX "follow_up_templates_is_active_sort_order_idx" ON "follow_up_templates"("is_active", "sort_order");
CREATE INDEX "follow_up_sequences_audience_is_active_idx" ON "follow_up_sequences"("audience", "is_active");
-- One sequence starts by itself for the new leads of a branch, and one for the branches that have none of their own.
CREATE UNIQUE INDEX "follow_up_sequences_one_for_new_leads" ON "follow_up_sequences"(COALESCE("branch_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "starts" = 'NEW_LEAD' AND "is_active";
CREATE INDEX "follow_up_runs_branch_id_status_idx" ON "follow_up_runs"("branch_id", "status");
CREATE INDEX "follow_up_runs_lead_id_idx" ON "follow_up_runs"("lead_id");
CREATE INDEX "follow_up_runs_member_id_idx" ON "follow_up_runs"("member_id");
CREATE INDEX "follow_up_runs_sequence_id_idx" ON "follow_up_runs"("sequence_id");
-- Nobody goes through two sequences at once.
CREATE UNIQUE INDEX "follow_up_runs_one_running_per_lead" ON "follow_up_runs"("lead_id") WHERE "status" = 'RUNNING' AND "lead_id" IS NOT NULL;
CREATE UNIQUE INDEX "follow_up_runs_one_running_per_member" ON "follow_up_runs"("member_id") WHERE "status" = 'RUNNING' AND "member_id" IS NOT NULL;
CREATE INDEX "lead_follow_ups_created_at_idx" ON "lead_follow_ups"("created_at");
CREATE INDEX "member_follow_ups_branch_id_done_at_idx" ON "member_follow_ups"("branch_id", "done_at");
CREATE INDEX "member_follow_ups_run_id_idx" ON "member_follow_ups"("run_id");
CREATE INDEX "leads_branch_id_created_at_idx" ON "leads"("branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "follow_up_sequences" ADD CONSTRAINT "follow_up_sequences_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "follow_up_runs" ADD CONSTRAINT "follow_up_runs_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "follow_up_sequences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "follow_up_runs" ADD CONSTRAINT "follow_up_runs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "follow_up_runs" ADD CONSTRAINT "follow_up_runs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "follow_up_runs" ADD CONSTRAINT "follow_up_runs_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "follow_up_runs" ADD CONSTRAINT "follow_up_runs_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "follow_up_settings" ADD CONSTRAINT "follow_up_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "follow_up_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The time a lead first reaches each stage, whichever part of the app moves it. A lead that is opened again is not lost.
CREATE FUNCTION "leads_stage_times"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."status" = OLD."status" THEN RETURN NEW; END IF;
  END IF;
  IF NEW."status" = 'CONTACTED' THEN NEW."contacted_at" := COALESCE(NEW."contacted_at", now()); END IF;
  IF NEW."status" = 'TRIAL' THEN NEW."trial_at" := COALESCE(NEW."trial_at", now()); END IF;
  IF NEW."status" = 'CONVERTED' THEN NEW."converted_at" := COALESCE(NEW."converted_at", now()); END IF;
  IF NEW."status" = 'LOST' THEN NEW."lost_at" := now(); ELSE NEW."lost_at" := NULL; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "leads_stage_times" BEFORE INSERT OR UPDATE OF "status" ON "leads"
  FOR EACH ROW EXECUTE FUNCTION "leads_stage_times"();

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('followup.log.view', 'BRANCH', false),
  ('followup.report.view', 'BRANCH', false),
  ('followup.template.manage', 'ORG', false),
  ('followup.settings.manage', 'ORG', false);
