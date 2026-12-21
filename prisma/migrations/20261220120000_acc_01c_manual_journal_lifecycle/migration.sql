-- ACC-01C: manual journal drafts are separate from immutable posted journal entries.
CREATE TYPE "ManualJournalDraftStatus" AS ENUM ('DRAFT','SUBMITTED','APPROVED','REJECTED','POSTED');
CREATE TABLE "manual_journal_drafts" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "memo" VARCHAR(500) NOT NULL,
  "status" "ManualJournalDraftStatus" NOT NULL DEFAULT 'DRAFT',
  "created_by_id" UUID NOT NULL,
  "submitted_by_id" UUID,
  "approved_by_id" UUID,
  "rejected_by_id" UUID,
  "rejection_reason" VARCHAR(500),
  "posted_by_id" UUID,
  "posted_entry_id" UUID,
  "reversed_entry_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "submitted_at" TIMESTAMPTZ(6),
  "approved_at" TIMESTAMPTZ(6),
  "rejected_at" TIMESTAMPTZ(6),
  "posted_at" TIMESTAMPTZ(6),
  CONSTRAINT "manual_journal_drafts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "manual_journal_drafts_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_drafts_posted_entry_fkey" FOREIGN KEY ("posted_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_drafts_reversed_entry_fkey" FOREIGN KEY ("reversed_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_drafts_state_metadata_chk" CHECK (
    ("status" = 'DRAFT'
      AND "submitted_by_id" IS NULL AND "submitted_at" IS NULL
      AND "approved_by_id" IS NULL AND "approved_at" IS NULL
      AND "rejected_by_id" IS NULL AND "rejected_at" IS NULL AND "rejection_reason" IS NULL
      AND "posted_by_id" IS NULL AND "posted_at" IS NULL AND "posted_entry_id" IS NULL
      AND "reversed_entry_id" IS NULL)
    OR ("status" = 'SUBMITTED'
      AND "submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL
      AND "approved_by_id" IS NULL AND "approved_at" IS NULL
      AND "rejected_by_id" IS NULL AND "rejected_at" IS NULL AND "rejection_reason" IS NULL
      AND "posted_by_id" IS NULL AND "posted_at" IS NULL AND "posted_entry_id" IS NULL
      AND "reversed_entry_id" IS NULL)
    OR ("status" = 'APPROVED'
      AND "submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL
      AND "approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL
      AND "rejected_by_id" IS NULL AND "rejected_at" IS NULL AND "rejection_reason" IS NULL
      AND "posted_by_id" IS NULL AND "posted_at" IS NULL AND "posted_entry_id" IS NULL
      AND "reversed_entry_id" IS NULL)
    OR ("status" = 'REJECTED'
      AND "submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL
      AND "approved_by_id" IS NULL AND "approved_at" IS NULL
      AND "rejected_by_id" IS NOT NULL AND "rejected_at" IS NOT NULL
      AND NULLIF(BTRIM("rejection_reason"), '') IS NOT NULL
      AND "posted_by_id" IS NULL AND "posted_at" IS NULL AND "posted_entry_id" IS NULL
      AND "reversed_entry_id" IS NULL)
    OR ("status" = 'POSTED'
      AND "submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL
      AND "approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL
      AND "rejected_by_id" IS NULL AND "rejected_at" IS NULL AND "rejection_reason" IS NULL
      AND "posted_by_id" IS NOT NULL AND "posted_at" IS NOT NULL AND "posted_entry_id" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "manual_journal_drafts_posted_entry_id_key" ON "manual_journal_drafts"("posted_entry_id");
CREATE UNIQUE INDEX "manual_journal_drafts_reversed_entry_id_key" ON "manual_journal_drafts"("reversed_entry_id");
CREATE INDEX "manual_journal_drafts_branch_status_created_idx" ON "manual_journal_drafts"("branch_id","status","created_at");
CREATE TABLE "manual_journal_draft_lines" (
  "id" UUID NOT NULL,
  "draft_id" UUID NOT NULL,
  "account_code" TEXT NOT NULL,
  "member_id" UUID,
  "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "description" VARCHAR(250),
  CONSTRAINT "manual_journal_draft_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "manual_journal_draft_lines_draft_fkey" FOREIGN KEY ("draft_id") REFERENCES "manual_journal_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_draft_lines_account_fkey" FOREIGN KEY ("account_code") REFERENCES "ledger_accounts"("code") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_draft_lines_member_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "manual_journal_draft_lines_amount_chk" CHECK ("debit" >= 0 AND "credit" >= 0 AND (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0)))
);
CREATE INDEX "manual_journal_draft_lines_draft_idx" ON "manual_journal_draft_lines"("draft_id");
INSERT INTO "permission_catalog" ("code","level","kiosk_allowed") VALUES
 ('finance.journal.read','BRANCH',false),
 ('finance.journal.create','BRANCH',false),
 ('finance.journal.submit','BRANCH',false),
 ('finance.journal.approve','BRANCH',false),
 ('finance.journal.reject','BRANCH',false),
 ('finance.journal.post','BRANCH',false),
 ('finance.journal.reverse','BRANCH',false);
