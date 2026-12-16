-- HR-02D: closed employment periods are immutable; no new or modified placements may be attached.
CREATE OR REPLACE FUNCTION employment_placement_within_period() RETURNS trigger LANGUAGE plpgsql AS $$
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

  IF period_ends_on IS NOT NULL
     AND NOT (TG_OP = 'INSERT' AND COALESCE(current_setting('arimas.allow_initial_closed_period_placement', true), 'off') = 'on') THEN
    RAISE EXCEPTION 'cannot add or modify placements in a closed employment period'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."starts_on" < period_starts_on
     OR (period_ends_on IS NOT NULL AND
         (NEW."ends_on" IS NULL OR NEW."ends_on" > period_ends_on)) THEN
    RAISE EXCEPTION 'employment placement dates must be contained within its employment period'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
