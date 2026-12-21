-- ACC-01D: branch-scoped financial period mode. Missing rows are interpreted as MANUAL by the service.
CREATE TYPE "FinancialPeriodMode" AS ENUM ('AUTO_DAILY', 'MANUAL', 'DISABLED');

-- Automated closes have no human actor; their worker identity is recorded in the immutable audit log.
ALTER TABLE "financial_periods" DROP CONSTRAINT "financial_periods_closed_metadata_chk";
ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_closed_metadata_chk" CHECK (
  ("status" <> 'CLOSED' OR (
    "closed_at" IS NOT NULL
    AND "close_reason" IS NOT NULL
    AND length(trim("close_reason")) >= 2
    AND ("closed_by_id" IS NOT NULL OR "close_reason" LIKE 'Automatic close%')
  ))
);

CREATE TABLE "financial_period_settings" (
  "branch_id" UUID NOT NULL,
  "mode" "FinancialPeriodMode" NOT NULL DEFAULT 'MANUAL',
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "financial_period_settings_pkey" PRIMARY KEY ("branch_id"),
  CONSTRAINT "financial_period_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);


-- DISABLED is a true bypass, including the database trigger inherited from ACC-01B.
CREATE OR REPLACE FUNCTION "guard_journal_entry_financial_period"() RETURNS trigger
LANGUAGE plpgsql AS $acc_journal_period$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."branch_id"::text, 71031));
  IF EXISTS (
    SELECT 1 FROM "financial_periods" p
    JOIN "branches" b ON b."id" = p."branch_id"
    LEFT JOIN "financial_period_settings" s ON s."branch_id" = b."id"
    WHERE p."branch_id" = NEW."branch_id"
      AND (NEW."posted_at" AT TIME ZONE b."timezone")::date BETWEEN p."starts_on" AND p."ends_on"
      AND p."status" IN ('REVIEW', 'CLOSED')
      AND COALESCE(s."mode"::text, 'MANUAL') <> 'DISABLED'
  ) THEN
    RAISE EXCEPTION 'cannot post a journal entry into a review or closed financial period' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$acc_journal_period$;

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
 ('finance.period.read', 'BRANCH', false),
 ('finance.period.settings.manage', 'BRANCH', false),
 ('finance.period.create', 'BRANCH', false),
 ('finance.period.review', 'BRANCH', false),
 ('finance.period.close', 'BRANCH', false),
 ('finance.period.reopen', 'BRANCH', false);
