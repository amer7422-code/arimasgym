-- ACC-01A: introduce a backward-compatible hierarchical chart of accounts.
-- Existing account codes and all historical journal/invoice references remain unchanged.
ALTER TABLE "ledger_accounts"
  ADD COLUMN "parent_code" TEXT,
  ADD COLUMN "is_posting" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "ledger_accounts"
  ADD CONSTRAINT "ledger_accounts_parent_code_fkey"
  FOREIGN KEY ("parent_code") REFERENCES "ledger_accounts"("code")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ledger_accounts"
  ADD CONSTRAINT "ledger_accounts_parent_not_self_chk"
  CHECK ("parent_code" IS NULL OR "parent_code" <> "code");

CREATE INDEX "ledger_accounts_parent_code_sort_order_idx"
  ON "ledger_accounts"("parent_code", "sort_order");
CREATE INDEX "ledger_accounts_type_is_active_idx"
  ON "ledger_accounts"("type", "is_active");

-- Five non-posting root groups. Existing leaf account codes stay stable for every integration.
INSERT INTO "ledger_accounts" ("code", "name", "type", "is_posting", "sort_order") VALUES
  ('1', 'Assets', 'ASSET', false, 10),
  ('2', 'Liabilities', 'LIABILITY', false, 20),
  ('3', 'Equity', 'EQUITY', false, 30),
  ('4', 'Revenue', 'REVENUE', false, 40),
  ('5', 'Expenses', 'EXPENSE', false, 50);

UPDATE "ledger_accounts"
SET "parent_code" = CASE
  WHEN "type" = 'ASSET' THEN '1'
  WHEN "type" = 'LIABILITY' THEN '2'
  WHEN "type" = 'EQUITY' THEN '3'
  WHEN "type" = 'REVENUE' THEN '4'
  WHEN "type" = 'EXPENSE' THEN '5'
END,
"sort_order" = CASE "code"
  WHEN '1000' THEN 10 WHEN '1010' THEN 20 WHEN '1020' THEN 30
  WHEN '1030' THEN 40 WHEN '1100' THEN 50 WHEN '2100' THEN 10
  WHEN '3000' THEN 10 WHEN '4000' THEN 10 WHEN '4100' THEN 20
  WHEN '4200' THEN 30 WHEN '5100' THEN 10 WHEN '5900' THEN 20
  ELSE 100
END
WHERE "code" NOT IN ('1', '2', '3', '4', '5');

-- A grouping node cannot be posted to; a posting account cannot have children.
-- The service validates this invariant before writes, and the database trigger protects direct SQL writes too.
CREATE OR REPLACE FUNCTION validate_ledger_account_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  parent_type "AccountType";
  parent_posting BOOLEAN;
  parent_active BOOLEAN;
BEGIN
  IF NEW."parent_code" IS NOT NULL THEN
    SELECT "type", "is_posting", "is_active" INTO parent_type, parent_posting, parent_active
      FROM "ledger_accounts" WHERE "code" = NEW."parent_code";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'parent ledger account does not exist' USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF parent_type <> NEW."type" THEN
      RAISE EXCEPTION 'parent and child ledger account types must match' USING ERRCODE = 'check_violation';
    END IF;
    IF parent_posting THEN
      RAISE EXCEPTION 'posting ledger account cannot have children' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."is_active" AND NOT parent_active THEN
      RAISE EXCEPTION 'active ledger account cannot have an inactive parent' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      WITH RECURSIVE ancestors("code", "parent_code") AS (
        SELECT "code", "parent_code" FROM "ledger_accounts" WHERE "code" = NEW."parent_code"
        UNION ALL
        SELECT account."code", account."parent_code"
        FROM "ledger_accounts" account
        JOIN ancestors ON account."code" = ancestors."parent_code"
      )
      SELECT 1 FROM ancestors WHERE "code" = NEW."code"
    ) THEN
      RAISE EXCEPTION 'ledger account hierarchy cannot contain cycles' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NOT NEW."is_active" AND EXISTS (
    SELECT 1 FROM "ledger_accounts" WHERE "parent_code" = NEW."code" AND "is_active"
  ) THEN
    RAISE EXCEPTION 'cannot deactivate a grouping account with active children' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."is_posting" AND EXISTS (
    SELECT 1 FROM "ledger_accounts" WHERE "parent_code" = NEW."code"
  ) THEN
    RAISE EXCEPTION 'ledger account with children cannot be posting' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_accounts_hierarchy_guard
  BEFORE INSERT OR UPDATE OF "parent_code", "type", "is_posting", "is_active"
  ON "ledger_accounts" FOR EACH ROW EXECUTE FUNCTION validate_ledger_account_hierarchy();

-- The database is the final guard: direct SQL cannot bypass the posting-account policy.
-- FOR SHARE serializes a journal-line insert against a concurrent account deactivation/type change.
CREATE OR REPLACE FUNCTION ensure_journal_line_postable_account() RETURNS trigger
LANGUAGE plpgsql AS $acc_guard$
DECLARE
  account_posting BOOLEAN;
  account_active BOOLEAN;
BEGIN
  SELECT "is_posting", "is_active" INTO account_posting, account_active
    FROM "ledger_accounts" WHERE "code" = NEW."account_code" FOR SHARE;
  IF NOT FOUND OR NOT account_active OR NOT account_posting THEN
    RAISE EXCEPTION 'journal line account must be active and postable: %', NEW."account_code"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$acc_guard$;
CREATE TRIGGER journal_lines_postable_account_guard
  BEFORE INSERT ON "journal_lines"
  FOR EACH ROW EXECUTE FUNCTION ensure_journal_line_postable_account();

-- Rollback (only if this ACC-01A schema is not yet used):
-- DROP TRIGGER IF EXISTS journal_lines_postable_account_guard ON "journal_lines";
-- DROP FUNCTION IF EXISTS ensure_journal_line_postable_account();
-- DROP TRIGGER IF EXISTS ledger_accounts_hierarchy_guard ON "ledger_accounts";
-- DROP FUNCTION IF EXISTS validate_ledger_account_hierarchy();
-- UPDATE "ledger_accounts" SET "parent_code" = NULL WHERE "parent_code" IN ('1','2','3','4','5');
-- DELETE FROM "ledger_accounts" WHERE "code" IN ('1','2','3','4','5');
-- ALTER TABLE "ledger_accounts" DROP CONSTRAINT IF EXISTS "ledger_accounts_parent_not_self_chk";
-- ALTER TABLE "ledger_accounts" DROP CONSTRAINT IF EXISTS "ledger_accounts_parent_code_fkey";
-- DROP INDEX IF EXISTS "ledger_accounts_parent_code_sort_order_idx";
-- DROP INDEX IF EXISTS "ledger_accounts_type_is_active_idx";
-- ALTER TABLE "ledger_accounts" DROP COLUMN IF EXISTS "parent_code", DROP COLUMN IF EXISTS "is_posting",
--   DROP COLUMN IF EXISTS "is_active", DROP COLUMN IF EXISTS "sort_order";
