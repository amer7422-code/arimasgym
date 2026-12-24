-- SET-DEBT-06: the entry rule for members who owe money becomes a setting per branch (owner's "ابنها كإعداد" and
-- "ابدأ البناء", 2026-12-23). Adds one type and one table:
--   * DebtEntryMode: BLOCK (deny entry, the F-37 rule as it was), WARN (allow entry and show reception the amount)
--     or IGNORE (allow entry with no warning).
--   * member_entry_settings: one row per branch, written the first time a manager saves the page. debt_allowance is
--     the amount, in the branch currency, a member may owe before the rule applies (0: any amount above zero).
-- No row is inserted and no existing row changes: a branch without a row keeps BLOCK at any amount, so every door
-- decides exactly as before until a manager changes it. No permission is added: the page belongs to
-- membership.policy.manage, which already owns the other membership rules of a branch.
--
-- Rollback: DROP TABLE "member_entry_settings"; DROP TYPE "DebtEntryMode"; the previous release does not read them.

-- CreateEnum
CREATE TYPE "DebtEntryMode" AS ENUM ('BLOCK', 'WARN', 'IGNORE');

-- CreateTable
CREATE TABLE "member_entry_settings" (
    "branch_id" UUID NOT NULL,
    "debt_mode" "DebtEntryMode" NOT NULL DEFAULT 'BLOCK',
    "debt_allowance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "member_entry_settings_pkey" PRIMARY KEY ("branch_id"),
    CONSTRAINT "member_entry_settings_allowance_chk" CHECK ("debt_allowance" >= 0)
);

-- AddForeignKey
ALTER TABLE "member_entry_settings" ADD CONSTRAINT "member_entry_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
