-- HR-02B: immutable employment history with database-enforced date and concurrency invariants.
-- btree_gist supplies GiST equality operator classes for UUID columns used by exclusion constraints.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "employment_periods" (
    "id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "employment_periods_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employment_periods_dates_check" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on"),
    CONSTRAINT "employment_periods_id_employee_profile_id_key" UNIQUE ("id", "employee_profile_id")
);

CREATE INDEX "employment_periods_employee_profile_id_starts_on_idx"
    ON "employment_periods"("employee_profile_id", "starts_on");

ALTER TABLE "employment_periods"
    ADD CONSTRAINT "employment_periods_employee_profile_id_fkey"
    FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Inclusive calendar-day ranges: adjacent periods (end on Jan 31, next starts Feb 1) do not overlap.
-- PostgreSQL's exclusion constraint also serializes conflicting concurrent inserts.
ALTER TABLE "employment_periods"
    ADD CONSTRAINT "employment_periods_no_overlap"
    EXCLUDE USING gist (
      "employee_profile_id" WITH =,
      daterange("starts_on", "ends_on", '[]') WITH &&
    );

CREATE TABLE "employment_placements" (
    "id" UUID NOT NULL,
    "employment_period_id" UUID NOT NULL,
    "employee_profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "employment_placements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "employment_placements_dates_check" CHECK ("ends_on" IS NULL OR "ends_on" >= "starts_on"),
    CONSTRAINT "employment_placements_title_check" CHECK (length(btrim("title")) > 0)
);

CREATE INDEX "employment_placements_employee_profile_id_starts_on_idx"
    ON "employment_placements"("employee_profile_id", "starts_on");
CREATE INDEX "employment_placements_employment_period_id_starts_on_idx"
    ON "employment_placements"("employment_period_id", "starts_on");
CREATE INDEX "employment_placements_branch_id_starts_on_idx"
    ON "employment_placements"("branch_id", "starts_on");

ALTER TABLE "employment_placements"
    ADD CONSTRAINT "employment_placements_employee_profile_id_fkey"
    FOREIGN KEY ("employee_profile_id") REFERENCES "employee_profiles"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
-- The composite FK guarantees that the selected period belongs to the same employee profile.
ALTER TABLE "employment_placements"
    ADD CONSTRAINT "employment_placements_period_employee_fkey"
    FOREIGN KEY ("employment_period_id", "employee_profile_id")
    REFERENCES "employment_periods"("id", "employee_profile_id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employment_placements"
    ADD CONSTRAINT "employment_placements_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- A person may have many concurrent secondary placements, but never overlapping primary placements,
-- even when they are in different branches or attached to different employment periods.
ALTER TABLE "employment_placements"
    ADD CONSTRAINT "employment_placements_primary_no_overlap"
    EXCLUDE USING gist (
      "employee_profile_id" WITH =,
      daterange("starts_on", "ends_on", '[]') WITH &&
    ) WHERE ("is_primary");

-- Lock the parent period before validating the child range. This serializes a placement write against
-- a concurrent attempt to close or shorten its employment period.
CREATE FUNCTION employment_placement_within_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  period_starts_on date;
  period_ends_on date;
BEGIN
  SELECT "starts_on", "ends_on"
    INTO period_starts_on, period_ends_on
    FROM "employment_periods"
    WHERE "id" = NEW."employment_period_id"
      AND "employee_profile_id" = NEW."employee_profile_id"
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'employment placement period does not belong to the selected employee'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF NEW."starts_on" < period_starts_on
     OR (period_ends_on IS NOT NULL AND
         (NEW."ends_on" IS NULL OR NEW."ends_on" > period_ends_on)) THEN
    RAISE EXCEPTION 'employment placement dates must be contained within its employment period'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER "employment_placements_within_period"
  BEFORE INSERT OR UPDATE OF "employment_period_id", "employee_profile_id", "starts_on", "ends_on"
  ON "employment_placements"
  FOR EACH ROW EXECUTE FUNCTION employment_placement_within_period();

-- A period cannot be shortened past any placement already recorded within it.
CREATE FUNCTION employment_period_keep_placements_within_bounds() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "employment_placements" p
      WHERE p."employment_period_id" = NEW."id"
        AND (p."starts_on" < NEW."starts_on"
          OR (NEW."ends_on" IS NOT NULL AND
              (p."ends_on" IS NULL OR p."ends_on" > NEW."ends_on")))
  ) THEN
    RAISE EXCEPTION 'employment period dates cannot exclude an existing placement'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "employment_periods_keep_placements_in_bounds"
  BEFORE UPDATE OF "starts_on", "ends_on"
  ON "employment_periods"
  FOR EACH ROW EXECUTE FUNCTION employment_period_keep_placements_within_bounds();

-- Employment periods and placements are historical records. End an open record once; do not rewrite
-- its identity or delete it. A transfer or promotion is represented by a new placement.
CREATE FUNCTION employment_period_close_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."employee_profile_id" IS DISTINCT FROM OLD."employee_profile_id"
     OR NEW."starts_on" IS DISTINCT FROM OLD."starts_on" THEN
    RAISE EXCEPTION 'employment period identity and start date are immutable'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."ends_on" IS NOT NULL AND NEW."ends_on" IS DISTINCT FROM OLD."ends_on" THEN
    RAISE EXCEPTION 'a closed employment period cannot be reopened or rewritten'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "employment_periods_close_only"
  BEFORE UPDATE ON "employment_periods"
  FOR EACH ROW EXECUTE FUNCTION employment_period_close_only();

CREATE FUNCTION employment_placement_close_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."employment_period_id" IS DISTINCT FROM OLD."employment_period_id"
     OR NEW."employee_profile_id" IS DISTINCT FROM OLD."employee_profile_id"
     OR NEW."branch_id" IS DISTINCT FROM OLD."branch_id"
     OR NEW."title" IS DISTINCT FROM OLD."title"
     OR NEW."is_primary" IS DISTINCT FROM OLD."is_primary"
     OR NEW."starts_on" IS DISTINCT FROM OLD."starts_on" THEN
    RAISE EXCEPTION 'employment placement identity is immutable; create a new placement for a change'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."ends_on" IS NOT NULL AND NEW."ends_on" IS DISTINCT FROM OLD."ends_on" THEN
    RAISE EXCEPTION 'a closed employment placement cannot be reopened or rewritten'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "employment_placements_close_only"
  BEFORE UPDATE ON "employment_placements"
  FOR EACH ROW EXECUTE FUNCTION employment_placement_close_only();

CREATE FUNCTION employment_period_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'employment periods are historical records and cannot be deleted'
    USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "employment_periods_no_delete"
  BEFORE DELETE ON "employment_periods"
  FOR EACH ROW EXECUTE FUNCTION employment_period_no_delete();

CREATE FUNCTION employment_placement_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'employment placements are historical records and cannot be deleted'
    USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "employment_placements_no_delete"
  BEFORE DELETE ON "employment_placements"
  FOR EACH ROW EXECUTE FUNCTION employment_placement_no_delete();
