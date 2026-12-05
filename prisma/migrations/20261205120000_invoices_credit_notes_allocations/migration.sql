-- P1 invoices, credit notes and payment allocations. Expansion only: no legacy rows are backfilled here.
CREATE TYPE "InvoiceSource" AS ENUM ('SUBSCRIPTION_SALE', 'MANUAL', 'OPENING_BALANCE');
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED');
CREATE TYPE "InvoiceLineKind" AS ENUM ('SUBSCRIPTION', 'FEE', 'OPENING_BALANCE', 'PRODUCT', 'SERVICE');

CREATE TABLE "invoices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "invoice_no" TEXT NOT NULL,
  "branch_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "source" "InvoiceSource" NOT NULL,
  "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
  "issue_date" DATE NOT NULL,
  "due_date" DATE NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "subtotal" NUMERIC(12,2) NOT NULL,
  "discount_total" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "total" NUMERIC(12,2) NOT NULL,
  "journal_entry_id" UUID NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "invoices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invoices_invoice_no_key" UNIQUE ("invoice_no"),
  CONSTRAINT "invoices_journal_entry_id_key" UNIQUE ("journal_entry_id"),
  CONSTRAINT "invoices_amounts_check" CHECK (
    "subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" > 0
    AND "discount_total" <= "subtotal"
    AND "total" = "subtotal" - "discount_total" + "tax_total"
  ),
  CONSTRAINT "invoices_dates_check" CHECK ("due_date" >= "issue_date")
);

CREATE TABLE "invoice_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "invoice_id" UUID NOT NULL,
  "line_no" INTEGER NOT NULL,
  "kind" "InvoiceLineKind" NOT NULL,
  "description" TEXT NOT NULL,
  "subscription_id" UUID,
  "quantity" NUMERIC(10,3) NOT NULL,
  "unit_price" NUMERIC(12,2) NOT NULL,
  "discount" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "net_amount" NUMERIC(12,2) NOT NULL,
  "tax_code" TEXT,
  "tax_rate" NUMERIC(5,2) NOT NULL DEFAULT 0,
  "tax_amount" NUMERIC(12,2) NOT NULL DEFAULT 0,
  "line_total" NUMERIC(12,2) NOT NULL,
  "revenue_account" TEXT NOT NULL,
  CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invoice_lines_invoice_id_line_no_key" UNIQUE ("invoice_id", "line_no"),
  CONSTRAINT "invoice_lines_amounts_check" CHECK (
    "quantity" > 0 AND "unit_price" >= 0 AND "discount" >= 0
    AND "tax_rate" >= 0 AND "tax_rate" <= 100 AND "tax_amount" >= 0
    AND "discount" <= ROUND("quantity" * "unit_price", 2)
    AND "net_amount" = ROUND("quantity" * "unit_price", 2) - "discount"
    AND "line_total" = "net_amount" + "tax_amount"
  ),
  CONSTRAINT "invoice_lines_subscription_kind_check" CHECK (
    ("kind" = 'SUBSCRIPTION' AND "subscription_id" IS NOT NULL)
    OR ("kind" <> 'SUBSCRIPTION' AND "subscription_id" IS NULL)
  )
);

CREATE TABLE "credit_notes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "credit_note_no" TEXT NOT NULL,
  "invoice_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "total" NUMERIC(12,2) NOT NULL,
  "journal_entry_id" UUID NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "credit_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credit_notes_credit_note_no_key" UNIQUE ("credit_note_no"),
  CONSTRAINT "credit_notes_journal_entry_id_key" UNIQUE ("journal_entry_id"),
  CONSTRAINT "credit_notes_total_check" CHECK ("total" > 0)
);

CREATE TABLE "credit_note_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "credit_note_id" UUID NOT NULL,
  "invoice_line_id" UUID NOT NULL,
  "amount" NUMERIC(12,2) NOT NULL,
  CONSTRAINT "credit_note_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credit_note_lines_credit_note_id_invoice_line_id_key" UNIQUE ("credit_note_id", "invoice_line_id"),
  CONSTRAINT "credit_note_lines_amount_check" CHECK ("amount" > 0)
);

CREATE TABLE "payment_allocations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "payment_id" UUID NOT NULL,
  "invoice_id" UUID NOT NULL,
  "amount" NUMERIC(12,2) NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reversed_at" TIMESTAMPTZ(6),
  "reversed_by_id" UUID,
  CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_allocations_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "payment_allocations_reversal_check" CHECK (
    ("reversed_at" IS NULL AND "reversed_by_id" IS NULL)
    OR ("reversed_at" IS NOT NULL AND "reversed_by_id" IS NOT NULL)
  )
);

ALTER TABLE "payments" ADD COLUMN "invoice_id" UUID;

ALTER TABLE "invoices" ADD CONSTRAINT "invoices_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_journal_entry_id_fkey"
  FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_revenue_account_fkey"
  FOREIGN KEY ("revenue_account") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_journal_entry_id_fkey"
  FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_credit_note_id_fkey"
  FOREIGN KEY ("credit_note_id") REFERENCES "credit_notes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "credit_note_lines" ADD CONSTRAINT "credit_note_lines_invoice_line_id_fkey"
  FOREIGN KEY ("invoice_line_id") REFERENCES "invoice_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey"
  FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_invoice_id_fkey"
  FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "invoices_branch_id_issue_date_idx" ON "invoices"("branch_id", "issue_date");
CREATE INDEX "invoices_member_id_issue_date_idx" ON "invoices"("member_id", "issue_date");
CREATE INDEX "invoice_lines_subscription_id_idx" ON "invoice_lines"("subscription_id");
CREATE INDEX "credit_notes_invoice_id_created_at_idx" ON "credit_notes"("invoice_id", "created_at");
CREATE INDEX "credit_note_lines_invoice_line_id_idx" ON "credit_note_lines"("invoice_line_id");
CREATE INDEX "payment_allocations_payment_id_reversed_at_idx" ON "payment_allocations"("payment_id", "reversed_at");
CREATE INDEX "payment_allocations_invoice_id_reversed_at_idx" ON "payment_allocations"("invoice_id", "reversed_at");
CREATE INDEX "payments_invoice_id_idx" ON "payments"("invoice_id");

-- Issued documents and their lines are append-only. Correct them with a credit note.
CREATE OR REPLACE FUNCTION reject_issued_document_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is immutable; issue a correcting document instead', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER invoices_immutable BEFORE UPDATE OR DELETE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION reject_issued_document_mutation();
CREATE TRIGGER invoice_lines_immutable BEFORE UPDATE OR DELETE ON "invoice_lines"
  FOR EACH ROW EXECUTE FUNCTION reject_issued_document_mutation();
CREATE TRIGGER credit_notes_immutable BEFORE UPDATE OR DELETE ON "credit_notes"
  FOR EACH ROW EXECUTE FUNCTION reject_issued_document_mutation();
CREATE TRIGGER credit_note_lines_immutable BEFORE UPDATE OR DELETE ON "credit_note_lines"
  FOR EACH ROW EXECUTE FUNCTION reject_issued_document_mutation();

-- Allocation insertion locks both source rows and enforces member/currency and remaining balances.
CREATE OR REPLACE FUNCTION validate_payment_allocation() RETURNS trigger AS $$
DECLARE
  p payments%ROWTYPE;
  i invoices%ROWTYPE;
  payment_allocated NUMERIC(12,2);
  payment_refunded NUMERIC(12,2);
  invoice_allocated NUMERIC(12,2);
  invoice_credited NUMERIC(12,2);
BEGIN
  SELECT * INTO p FROM "payments" WHERE "id" = NEW."payment_id" FOR UPDATE;
  IF NOT FOUND OR p."kind" <> 'PAYMENT' THEN
    RAISE EXCEPTION 'only a payment can be allocated' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO i FROM "invoices" WHERE "id" = NEW."invoice_id" FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found' USING ERRCODE = '23503'; END IF;
  IF p."member_id" <> i."member_id" OR p."currency" <> i."currency" THEN
    RAISE EXCEPTION 'payment and invoice must belong to the same member and currency' USING ERRCODE = '23514';
  END IF;
  IF p."invoice_id" IS NOT NULL AND p."invoice_id" <> i."id" THEN
    RAISE EXCEPTION 'payment target invoice does not match allocation' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM("amount"), 0) INTO payment_allocated FROM "payment_allocations"
    WHERE "payment_id" = p."id" AND "reversed_at" IS NULL;
  SELECT COALESCE(SUM("amount"), 0) INTO payment_refunded FROM "payments"
    WHERE "refund_of_id" = p."id" AND "kind" = 'REFUND';
  IF payment_allocated + NEW."amount" > p."amount" - payment_refunded THEN
    RAISE EXCEPTION 'payment allocation exceeds unrefunded payment amount' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM("amount"), 0) INTO invoice_allocated FROM "payment_allocations"
    WHERE "invoice_id" = i."id" AND "reversed_at" IS NULL;
  SELECT COALESCE(SUM("total"), 0) INTO invoice_credited FROM "credit_notes" WHERE "invoice_id" = i."id";
  IF invoice_allocated + NEW."amount" > i."total" - invoice_credited THEN
    RAISE EXCEPTION 'invoice allocation exceeds invoice balance' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payment_allocations_validate BEFORE INSERT ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION validate_payment_allocation();

-- Allocations cannot be edited or deleted; they can only be reversed once.
CREATE OR REPLACE FUNCTION protect_payment_allocation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payment allocations cannot be deleted; reverse them instead' USING ERRCODE = '55000';
  END IF;
  IF OLD."reversed_at" IS NOT NULL OR NEW."payment_id" <> OLD."payment_id"
     OR NEW."invoice_id" <> OLD."invoice_id" OR NEW."amount" <> OLD."amount"
     OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" <> OLD."created_at"
     OR NEW."reversed_at" IS NULL OR NEW."reversed_by_id" IS NULL THEN
    RAISE EXCEPTION 'allocation may only be reversed once' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER payment_allocations_immutable BEFORE UPDATE OR DELETE ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION protect_payment_allocation();

-- A refund is permitted only against the unallocated portion of the original payment.
CREATE OR REPLACE FUNCTION validate_payment_refund_unallocated() RETURNS trigger AS $$
DECLARE
  p payments%ROWTYPE;
  refunded NUMERIC(12,2);
  allocated NUMERIC(12,2);
BEGIN
  IF NEW."kind" <> 'REFUND' THEN RETURN NEW; END IF;
  SELECT * INTO p FROM "payments" WHERE "id" = NEW."refund_of_id" FOR UPDATE;
  IF NOT FOUND OR p."kind" <> 'PAYMENT' THEN
    RAISE EXCEPTION 'refund must reference an original payment' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM("amount"), 0) INTO refunded FROM "payments"
    WHERE "refund_of_id" = p."id" AND "kind" = 'REFUND';
  SELECT COALESCE(SUM("amount"), 0) INTO allocated FROM "payment_allocations"
    WHERE "payment_id" = p."id" AND "reversed_at" IS NULL;
  IF refunded + allocated + NEW."amount" > p."amount" THEN
    RAISE EXCEPTION 'refund exceeds unallocated payment balance; release allocations first' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER payments_refund_unallocated BEFORE INSERT ON "payments"
  FOR EACH ROW EXECUTE FUNCTION validate_payment_refund_unallocated();

-- Credit notes may not exceed the source invoice line, even under concurrent requests.
CREATE OR REPLACE FUNCTION validate_credit_note_line_limit() RETURNS trigger AS $$
DECLARE
  line_invoice_id UUID;
  note_invoice_id UUID;
  line_total NUMERIC(12,2);
  credited NUMERIC(12,2);
BEGIN
  SELECT "invoice_id", "line_total" INTO line_invoice_id, line_total
    FROM "invoice_lines" WHERE "id" = NEW."invoice_line_id" FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice line not found' USING ERRCODE = '23503'; END IF;
  SELECT "invoice_id" INTO note_invoice_id FROM "credit_notes" WHERE "id" = NEW."credit_note_id";
  IF NOT FOUND OR note_invoice_id <> line_invoice_id THEN
    RAISE EXCEPTION 'credit note line must reference a line from its invoice' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM(cnl."amount"), 0) INTO credited
    FROM "credit_note_lines" cnl
    JOIN "credit_notes" cn ON cn."id" = cnl."credit_note_id"
    WHERE cnl."invoice_line_id" = NEW."invoice_line_id";
  IF credited + NEW."amount" > line_total THEN
    RAISE EXCEPTION 'credit note exceeds source invoice line total' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER credit_note_lines_limit BEFORE INSERT ON "credit_note_lines"
  FOR EACH ROW EXECUTE FUNCTION validate_credit_note_line_limit();

-- Deferred totals checks run after the header and all lines are inserted in one transaction.
CREATE OR REPLACE FUNCTION validate_invoice_header_totals() RETURNS trigger AS $$
DECLARE
  target_id UUID;
  header invoices%ROWTYPE;
  line_subtotal NUMERIC(12,2);
  line_discount NUMERIC(12,2);
  line_tax NUMERIC(12,2);
  line_total NUMERIC(12,2);
  line_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN target_id := NEW."id"; ELSE target_id := NEW."invoice_id"; END IF;
  SELECT * INTO header FROM "invoices" WHERE "id" = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COUNT(*), COALESCE(SUM(ROUND("quantity" * "unit_price", 2)), 0),
         COALESCE(SUM("discount"), 0), COALESCE(SUM("tax_amount"), 0), COALESCE(SUM("line_total"), 0)
    INTO line_count, line_subtotal, line_discount, line_tax, line_total
    FROM "invoice_lines" WHERE "invoice_id" = target_id;
  IF line_count = 0 OR header."subtotal" <> line_subtotal OR header."discount_total" <> line_discount
     OR header."tax_total" <> line_tax OR header."total" <> line_total THEN
    RAISE EXCEPTION 'invoice header totals do not match invoice lines' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER invoices_totals_match AFTER INSERT ON "invoices"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_invoice_header_totals();
CREATE CONSTRAINT TRIGGER invoice_lines_totals_match AFTER INSERT ON "invoice_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_invoice_header_totals();

CREATE OR REPLACE FUNCTION validate_credit_note_header_total() RETURNS trigger AS $$
DECLARE
  target_id UUID;
  header credit_notes%ROWTYPE;
  line_total NUMERIC(12,2);
  line_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'credit_notes' THEN target_id := NEW."id"; ELSE target_id := NEW."credit_note_id"; END IF;
  SELECT * INTO header FROM "credit_notes" WHERE "id" = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COUNT(*), COALESCE(SUM("amount"), 0) INTO line_count, line_total
    FROM "credit_note_lines" WHERE "credit_note_id" = target_id;
  IF line_count = 0 OR header."total" <> line_total THEN
    RAISE EXCEPTION 'credit note total does not match its lines' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER credit_notes_total_match AFTER INSERT ON "credit_notes"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_credit_note_header_total();
CREATE CONSTRAINT TRIGGER credit_note_lines_total_match AFTER INSERT ON "credit_note_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_credit_note_header_total();

-- If a credit note reduces an invoice below its active allocations, the service must reverse excess allocations first.
CREATE OR REPLACE FUNCTION validate_invoice_allocations_after_credit_note() RETURNS trigger AS $$
DECLARE
  target_invoice_id UUID;
  invoice_total NUMERIC(12,2);
  credited NUMERIC(12,2);
  allocated NUMERIC(12,2);
BEGIN
  SELECT "invoice_id" INTO target_invoice_id FROM "credit_notes" WHERE "id" = NEW."credit_note_id";
  SELECT "total" INTO invoice_total FROM "invoices" WHERE "id" = target_invoice_id;
  SELECT COALESCE(SUM("total"), 0) INTO credited FROM "credit_notes" WHERE "invoice_id" = target_invoice_id;
  SELECT COALESCE(SUM("amount"), 0) INTO allocated FROM "payment_allocations"
    WHERE "invoice_id" = target_invoice_id AND "reversed_at" IS NULL;
  IF allocated > invoice_total - credited THEN
    RAISE EXCEPTION 'credit note requires excess invoice allocations to be reversed first' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER credit_note_allocations_match AFTER INSERT ON "credit_note_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_invoice_allocations_after_credit_note();
