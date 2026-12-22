-- ACC-01F: effective-dated operating calendar evidence.
CREATE TABLE "operating_calendar_revisions" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "effective_from" DATE NOT NULL,
  "effective_to" DATE,
  "timezone" VARCHAR(100) NOT NULL,
  "weekly_hours" JSONB NOT NULL,
  "closures" JSONB NOT NULL,
  "source" VARCHAR(40) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "evidence_reference" VARCHAR(300),
  "actor_id" UUID,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operating_calendar_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "operating_calendar_revisions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operating_calendar_revisions_date_check" CHECK ("effective_to" IS NULL OR "effective_to" >= "effective_from"),
  CONSTRAINT "operating_calendar_revisions_timezone_check" CHECK (length(trim("timezone")) > 0),
  CONSTRAINT "operating_calendar_revisions_reason_check" CHECK (length(trim("reason")) > 0),
  CONSTRAINT "operating_calendar_revisions_source_check" CHECK ("source" IN ('AUTO_DAILY_ACTIVATION', 'BRANCH_HOURS_UPDATED', 'BRANCH_CLOSURE_CREATED', 'BRANCH_CLOSURE_DELETED', 'BRANCH_TIMEZONE_UPDATED', 'LEGACY_RECONCILIATION')),
  CONSTRAINT "operating_calendar_revisions_evidence_check" CHECK (
    ("source" = 'LEGACY_RECONCILIATION' AND "actor_id" IS NOT NULL AND "evidence_reference" IS NOT NULL AND length(trim("evidence_reference")) > 0)
    OR ("source" <> 'LEGACY_RECONCILIATION' AND "evidence_reference" IS NULL)
  )
);
CREATE INDEX "operating_calendar_revisions_branch_effective_idx"
  ON "operating_calendar_revisions"("branch_id", "effective_from", "recorded_at");

-- Snapshot content is immutable. The only permitted update is the one-time
-- transition of effective_to from NULL to a date when a successor is appended.
CREATE OR REPLACE FUNCTION guard_operating_calendar_revision_update()
RETURNS trigger LANGUAGE plpgsql AS $calendar$
BEGIN
  IF (to_jsonb(NEW) - 'effective_to') IS DISTINCT FROM (to_jsonb(OLD) - 'effective_to') THEN
    RAISE EXCEPTION 'operating calendar revision snapshots are immutable';
  END IF;
  IF OLD.effective_to IS NOT NULL OR NEW.effective_to IS NULL THEN
    RAISE EXCEPTION 'operating calendar revision may only be superseded once';
  END IF;
  RETURN NEW;
END;
$calendar$;
CREATE TRIGGER "operating_calendar_revisions_immutable_update"
  BEFORE UPDATE ON "operating_calendar_revisions"
  FOR EACH ROW EXECUTE FUNCTION guard_operating_calendar_revision_update();

CREATE OR REPLACE FUNCTION guard_operating_calendar_revision_delete()
RETURNS trigger LANGUAGE plpgsql AS $calendar$
BEGIN
  RAISE EXCEPTION 'operating calendar revisions cannot be deleted';
END;
$calendar$;
CREATE TRIGGER "operating_calendar_revisions_immutable_delete"
  BEFORE DELETE ON "operating_calendar_revisions"
  FOR EACH ROW EXECUTE FUNCTION guard_operating_calendar_revision_delete();

CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "operating_calendar_revisions"
  ADD CONSTRAINT "operating_calendar_revisions_no_overlap"
  EXCLUDE USING gist (
    "branch_id" WITH =,
    daterange("effective_from", COALESCE("effective_to", 'infinity'::date), '[)') WITH &&
  );
ALTER TABLE "financial_period_settings"
  ADD COLUMN "auto_daily_effective_from" DATE;
