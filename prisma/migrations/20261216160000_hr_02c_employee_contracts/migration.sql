-- HR-02C: employment contracts and immutable contractual snapshots.
-- This migration is additive. It does not create payroll, finance, or ledger records.

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('hr.contracts.read', 'ORG', false),
  ('hr.contracts.create', 'ORG', false),
  ('hr.contracts.update', 'ORG', false),
  ('hr.contracts.submit', 'ORG', false),
  ('hr.contracts.approve', 'ORG', false),
  ('hr.contracts.terminate', 'ORG', false),
  ('hr.compensation.read', 'ORG', false),
  ('hr.compensation.manage', 'ORG', false);

CREATE TYPE "EmployeeContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'TERMINATED');
CREATE TYPE "EmployeeContractVersionStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'SUPERSEDED', 'EXPIRED');

CREATE TABLE "employee_contracts" (
  "id" UUID NOT NULL,
  "employee_profile_id" UUID NOT NULL,
  "employment_period_id" UUID NOT NULL,
  "contract_number" VARCHAR(64) NOT NULL,
  "contract_type" VARCHAR(40) NOT NULL,
  "status" "EmployeeContractStatus" NOT NULL DEFAULT 'DRAFT',
  "current_version" INTEGER NOT NULL DEFAULT 0,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "terminated_at" TIMESTAMPTZ(6),
  "terminated_by_id" UUID,
  "termination_reason" VARCHAR(500),
  CONSTRAINT "employee_contracts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_contracts_number_key" UNIQUE ("contract_number"),
  CONSTRAINT "employee_contracts_current_version_check" CHECK ("current_version" >= 0),
  CONSTRAINT "employee_contracts_number_check" CHECK (length(btrim("contract_number")) > 0),
  CONSTRAINT "employee_contracts_type_check" CHECK (length(btrim("contract_type")) > 0),
  CONSTRAINT "employee_contracts_termination_check" CHECK (
    ("status" = 'TERMINATED' AND "terminated_at" IS NOT NULL AND "terminated_by_id" IS NOT NULL)
    OR ("status" <> 'TERMINATED' AND "terminated_at" IS NULL AND "terminated_by_id" IS NULL AND "termination_reason" IS NULL)
  )
);
CREATE INDEX "employee_contracts_employee_profile_id_created_at_idx" ON "employee_contracts"("employee_profile_id", "created_at");
CREATE INDEX "employee_contracts_employment_period_id_idx" ON "employee_contracts"("employment_period_id");
ALTER TABLE "employee_contracts"
  ADD CONSTRAINT "employee_contracts_employee_profile_id_fkey"
  FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contracts"
  ADD CONSTRAINT "employee_contracts_period_employee_fkey"
  FOREIGN KEY ("employment_period_id", "employee_profile_id")
  REFERENCES "employment_periods"("id", "employee_profile_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contracts"
  ADD CONSTRAINT "employee_contracts_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contracts"
  ADD CONSTRAINT "employee_contracts_terminated_by_id_fkey"
  FOREIGN KEY ("terminated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "employee_contract_versions" (
  "id" UUID NOT NULL,
  "contract_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE,
  "employment_type" VARCHAR(40) NOT NULL,
  "compensation_type" VARCHAR(40),
  "compensation_amount" DECIMAL(18,2),
  "compensation_currency" CHAR(3),
  "compensation_frequency" VARCHAR(32),
  "benefits_snapshot" JSONB,
  "terms_snapshot" JSONB,
  "status" "EmployeeContractVersionStatus" NOT NULL DEFAULT 'DRAFT',
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submitted_by_id" UUID,
  "submitted_at" TIMESTAMPTZ(6),
  "approved_by_id" UUID,
  "approved_at" TIMESTAMPTZ(6),
  CONSTRAINT "employee_contract_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "employee_contract_versions_contract_version_key" UNIQUE ("contract_id", "version"),
  CONSTRAINT "employee_contract_versions_version_check" CHECK ("version" > 0),
  CONSTRAINT "employee_contract_versions_dates_check" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on"),
  CONSTRAINT "employee_contract_versions_employment_type_check" CHECK (length(btrim("employment_type")) > 0),
  CONSTRAINT "employee_contract_versions_compensation_group_check" CHECK (
    ("compensation_type" IS NULL AND "compensation_amount" IS NULL AND "compensation_currency" IS NULL AND "compensation_frequency" IS NULL)
    OR ("compensation_type" IS NOT NULL AND "compensation_amount" IS NOT NULL AND "compensation_currency" IS NOT NULL AND "compensation_frequency" IS NOT NULL)
  ),
  CONSTRAINT "employee_contract_versions_compensation_amount_check" CHECK ("compensation_amount" IS NULL OR "compensation_amount" >= 0),
  CONSTRAINT "employee_contract_versions_compensation_currency_check" CHECK ("compensation_currency" IS NULL OR "compensation_currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "employee_contract_versions_benefits_json_check" CHECK ("benefits_snapshot" IS NULL OR jsonb_typeof("benefits_snapshot") IN ('object', 'array')),
  CONSTRAINT "employee_contract_versions_terms_json_check" CHECK ("terms_snapshot" IS NULL OR jsonb_typeof("terms_snapshot") IN ('object', 'array')),
  CONSTRAINT "employee_contract_versions_submission_check" CHECK (
    ("status" NOT IN ('UNDER_REVIEW', 'APPROVED', 'SUPERSEDED', 'EXPIRED') OR ("submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL))
  ),
  CONSTRAINT "employee_contract_versions_approval_check" CHECK (
    ("status" NOT IN ('APPROVED', 'SUPERSEDED', 'EXPIRED') OR ("approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL))
  )
);
CREATE INDEX "employee_contract_versions_contract_id_status_starts_on_idx"
  ON "employee_contract_versions"("contract_id", "status", "starts_on");
ALTER TABLE "employee_contract_versions"
  ADD CONSTRAINT "employee_contract_versions_contract_id_fkey"
  FOREIGN KEY ("contract_id") REFERENCES "employee_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contract_versions"
  ADD CONSTRAINT "employee_contract_versions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contract_versions"
  ADD CONSTRAINT "employee_contract_versions_submitted_by_id_fkey"
  FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_contract_versions"
  ADD CONSTRAINT "employee_contract_versions_approved_by_id_fkey"
  FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Approved ranges are inclusive calendar dates and may not overlap for one contract.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "employee_contract_versions"
  ADD CONSTRAINT "employee_contract_versions_approved_no_overlap"
  EXCLUDE USING gist (
    "contract_id" WITH =,
    daterange("starts_on", "ends_on", '[]') WITH &&
  ) WHERE ("status" = 'APPROVED');

-- Lock and validate the parent employment period for every contract write.
CREATE FUNCTION employee_contract_within_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE period_start date; period_end date;
BEGIN
  SELECT "starts_on", "ends_on" INTO period_start, period_end
    FROM "employment_periods"
    WHERE "id" = NEW."employment_period_id" AND "employee_profile_id" = NEW."employee_profile_id"
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'contract employment period does not belong to employee' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW."employment_period_id" IS DISTINCT FROM OLD."employment_period_id"
       OR NEW."employee_profile_id" IS DISTINCT FROM OLD."employee_profile_id" THEN
      RAISE EXCEPTION 'a contract cannot be moved to another employee or employment period' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "employee_contracts_within_period"
  BEFORE INSERT OR UPDATE OF "employment_period_id", "employee_profile_id"
  ON "employee_contracts" FOR EACH ROW EXECUTE FUNCTION employee_contract_within_period();

-- Version numbers are allocated while the contract row is locked; this trigger is the database backstop.
CREATE FUNCTION employee_contract_version_validate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  period_id uuid;
  employee_id uuid;
  contract_status "EmployeeContractStatus";
  period_start date;
  period_end date;
BEGIN
  SELECT c."employment_period_id", c."employee_profile_id", c."status"
    INTO period_id, employee_id, contract_status
    FROM "employee_contracts" c WHERE c."id" = NEW."contract_id" FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'employee contract not found' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF contract_status = 'TERMINATED' THEN
    RAISE EXCEPTION 'a terminated contract cannot receive a new or changed version' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."version" <> (SELECT "current_version" + 1 FROM "employee_contracts" WHERE "id" = NEW."contract_id") THEN
      RAISE EXCEPTION 'contract version must be the next sequential version' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF NEW."contract_id" IS DISTINCT FROM OLD."contract_id" OR NEW."version" IS DISTINCT FROM OLD."version" THEN
      RAISE EXCEPTION 'contract version identity is immutable' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  SELECT "starts_on", "ends_on" INTO period_start, period_end
    FROM "employment_periods" WHERE "id" = period_id AND "employee_profile_id" = employee_id FOR UPDATE;
  IF NEW."starts_on" < period_start
     OR (period_end IS NOT NULL AND (NEW."ends_on" IS NULL OR NEW."ends_on" > period_end)) THEN
    RAISE EXCEPTION 'contract version dates must be contained within employment period' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "employee_contract_versions_validate"
  BEFORE INSERT OR UPDATE OF "contract_id", "version", "starts_on", "ends_on"
  ON "employee_contract_versions" FOR EACH ROW EXECUTE FUNCTION employee_contract_version_validate();

-- Keep the parent sequence authoritative even for writes outside the HTTP service.
CREATE FUNCTION employee_contract_version_advance_current() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "employee_contracts" SET "current_version" = NEW."version", "updated_at" = CURRENT_TIMESTAMP WHERE "id" = NEW."contract_id";
  RETURN NEW;
END $$;
CREATE TRIGGER "employee_contract_versions_advance_current"
  AFTER INSERT ON "employee_contract_versions"
  FOR EACH ROW EXECUTE FUNCTION employee_contract_version_advance_current();

-- Approved snapshots cannot be edited. The only allowed mutation is a lifecycle transition to SUPERSEDED/EXPIRED.
CREATE FUNCTION employee_contract_version_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'contract versions are historical records and cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" IN ('APPROVED', 'SUPERSEDED', 'EXPIRED') THEN
    IF (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
      RAISE EXCEPTION 'approved contract version snapshots are immutable' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."status" IS DISTINCT FROM OLD."status"
       AND NOT (OLD."status" = 'APPROVED' AND NEW."status" IN ('SUPERSEDED', 'EXPIRED')) THEN
      RAISE EXCEPTION 'invalid approved contract version lifecycle transition' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF OLD."status" = 'DRAFT' AND NEW."status" = 'UNDER_REVIEW' THEN
    IF (to_jsonb(NEW) - ARRAY['status', 'submitted_by_id', 'submitted_at']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status', 'submitted_by_id', 'submitted_at']) THEN
      RAISE EXCEPTION 'a draft cannot be edited while it is being submitted' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF OLD."status" = 'DRAFT' AND NEW."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'draft contract versions must be submitted before approval' USING ERRCODE = 'check_violation';
  ELSIF OLD."status" = 'UNDER_REVIEW' AND NEW."status" = 'APPROVED' THEN
    IF (to_jsonb(NEW) - ARRAY['status', 'approved_by_id', 'approved_at']) IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status', 'approved_by_id', 'approved_at']) THEN
      RAISE EXCEPTION 'a version under review cannot be edited during approval' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF OLD."status" = 'UNDER_REVIEW' THEN
    RAISE EXCEPTION 'a version under review is locked until approval' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "employee_contract_versions_immutable"
  BEFORE UPDATE OR DELETE ON "employee_contract_versions"
  FOR EACH ROW EXECUTE FUNCTION employee_contract_version_immutable();

CREATE FUNCTION employee_contract_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'employee contracts are historical records and cannot be deleted' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "employee_contracts_no_delete"
  BEFORE DELETE ON "employee_contracts"
  FOR EACH ROW EXECUTE FUNCTION employee_contract_no_delete();

-- Contract identity cannot be rewritten; current_version advances one step at a time.
CREATE FUNCTION employee_contract_identity_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."employee_profile_id" IS DISTINCT FROM OLD."employee_profile_id"
     OR NEW."employment_period_id" IS DISTINCT FROM OLD."employment_period_id"
     OR NEW."contract_number" IS DISTINCT FROM OLD."contract_number"
     OR NEW."contract_type" IS DISTINCT FROM OLD."contract_type"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'employee contract identity is immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."current_version" < OLD."current_version" OR NEW."current_version" > OLD."current_version" + 1 THEN
    RAISE EXCEPTION 'contract current_version must advance by exactly one' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."current_version" > OLD."current_version" AND NOT EXISTS (
    SELECT 1 FROM "employee_contract_versions"
    WHERE "contract_id" = NEW."id" AND "version" = NEW."current_version"
  ) THEN
    RAISE EXCEPTION 'contract current_version must reference an existing version' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'TERMINATED' THEN
    IF NEW."status" IS DISTINCT FROM OLD."status" THEN
      RAISE EXCEPTION 'a terminated contract cannot be reopened' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."terminated_at" IS DISTINCT FROM OLD."terminated_at"
       OR NEW."terminated_by_id" IS DISTINCT FROM OLD."terminated_by_id"
       OR NEW."termination_reason" IS DISTINCT FROM OLD."termination_reason" THEN
      RAISE EXCEPTION 'termination metadata is immutable after contract termination' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."status" <> 'TERMINATED'
     AND (NEW."terminated_at" IS NOT NULL OR NEW."terminated_by_id" IS NOT NULL OR NEW."termination_reason" IS NOT NULL) THEN
    RAISE EXCEPTION 'termination metadata may only be set when terminating a contract' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'ACTIVE' AND NEW."status" NOT IN ('ACTIVE', 'TERMINATED') THEN
    RAISE EXCEPTION 'invalid employee contract lifecycle transition' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'DRAFT' AND NEW."status" NOT IN ('DRAFT', 'ACTIVE', 'TERMINATED') THEN
    RAISE EXCEPTION 'invalid employee contract lifecycle transition' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."status" = 'ACTIVE' AND NOT EXISTS (
    SELECT 1 FROM "employee_contract_versions"
    WHERE "contract_id" = NEW."id" AND "status" = 'APPROVED'
  ) THEN
    RAISE EXCEPTION 'an employee contract cannot become active without an approved version' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "employee_contracts_identity_fixed"
  BEFORE UPDATE ON "employee_contracts"
  FOR EACH ROW EXECUTE FUNCTION employee_contract_identity_fixed();

-- A closed employment period may not be shortened past a contract or any of its versions.
CREATE FUNCTION employment_period_keep_contracts_in_bounds() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "employee_contracts" c
    WHERE c."employment_period_id" = NEW."id"
      AND EXISTS (
        SELECT 1 FROM "employee_contract_versions" v
        WHERE v."contract_id" = c."id"
          AND (v."starts_on" < NEW."starts_on"
            OR (NEW."ends_on" IS NOT NULL AND (v."ends_on" IS NULL OR v."ends_on" > NEW."ends_on")))
      )
  ) THEN
    RAISE EXCEPTION 'employment period dates cannot exclude an existing contract version' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "employment_periods_keep_contracts_in_bounds"
  BEFORE UPDATE OF "starts_on", "ends_on"
  ON "employment_periods" FOR EACH ROW EXECUTE FUNCTION employment_period_keep_contracts_in_bounds();

