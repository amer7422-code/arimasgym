-- ACC-01B: branch-scoped financial periods and database-enforced date/ledger guards.
CREATE TYPE "FinancialPeriodStatus" AS ENUM ('OPEN', 'REVIEW', 'CLOSED');

CREATE TABLE "financial_periods" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE NOT NULL,
  "status" "FinancialPeriodStatus" NOT NULL DEFAULT 'OPEN',
  "closed_at" TIMESTAMPTZ(6),
  "closed_by_id" UUID,
  "close_reason" VARCHAR(500),
  "reopened_at" TIMESTAMPTZ(6),
  "reopened_by_id" UUID,
  "reopen_reason" VARCHAR(500),
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_periods_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financial_periods_date_order_chk" CHECK ("ends_on" >= "starts_on"),
  CONSTRAINT "financial_periods_closed_metadata_chk" CHECK (
    ("status" <> 'CLOSED' OR ("closed_at" IS NOT NULL AND "closed_by_id" IS NOT NULL AND length(trim("close_reason")) >= 2))
  ),
  CONSTRAINT "financial_periods_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "financial_periods_branch_start_key" ON "financial_periods"("branch_id", "starts_on");
CREATE INDEX "financial_periods_branch_status_starts_idx" ON "financial_periods"("branch_id", "status", "starts_on");

-- Serialize period writes per branch, then reject any inclusive date-range overlap.
CREATE OR REPLACE FUNCTION "guard_financial_period_overlap"() RETURNS trigger
LANGUAGE plpgsql AS $acc_period$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."branch_id"::text, 71031));
  IF EXISTS (
    SELECT 1 FROM "financial_periods" p
    WHERE p."branch_id" = NEW."branch_id"
      AND p."id" <> NEW."id"
      AND daterange(p."starts_on", p."ends_on" + 1, '[)')
          && daterange(NEW."starts_on", NEW."ends_on" + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'financial periods cannot overlap within a branch' USING ERRCODE = 'exclusion_violation';
  END IF;
  RETURN NEW;
END;
$acc_period$;
CREATE TRIGGER "financial_periods_no_overlap"
BEFORE INSERT OR UPDATE OF "branch_id", "starts_on", "ends_on"
ON "financial_periods" FOR EACH ROW EXECUTE FUNCTION "guard_financial_period_overlap"();

-- A posted journal cannot be inserted into a closed period. Periods not yet configured
-- remain permissive, preserving existing business posting flows and historical compatibility.
CREATE OR REPLACE FUNCTION "guard_journal_entry_financial_period"() RETURNS trigger
LANGUAGE plpgsql AS $acc_journal_period$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."branch_id"::text, 71031));
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."branch_id"::text, 71031));
  IF EXISTS (
    SELECT 1 FROM "financial_periods" p
    JOIN "branches" b ON b."id" = p."branch_id"
    WHERE p."branch_id" = NEW."branch_id"
      AND (NEW."posted_at" AT TIME ZONE b."timezone")::date BETWEEN p."starts_on" AND p."ends_on"
      AND p."status" = 'CLOSED'
  ) THEN
    RAISE EXCEPTION 'cannot post a journal entry into a closed financial period' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$acc_journal_period$;
CREATE TRIGGER "journal_entries_financial_period_guard"
BEFORE INSERT ON "journal_entries"
FOR EACH ROW EXECUTE FUNCTION "guard_journal_entry_financial_period"();
