-- SUB-INVITES-01: Subscription settings → 11. Invitation policy (owner approved the proposal and his reference
-- pictures on 2026-12-24). Every rule starts off or at today's value: the pass stays on, valid 7 days at the inviting
-- branch only; no limit on how often a guest is invited or on how many invitations a staff member records; a national
-- ID used before is allowed. leads.national_id keeps the guest's national ID when staff enter it on the invitation.
--   * permission_catalog: lead.invite.override (BRANCH): invite past the guest and staff limits with a written reason.
--     The owner holds it; other roles get it only from Roles.
--
-- Rollback (owner's yes first):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'lead.invite.override';
--   2. DELETE FROM "permission_catalog" WHERE "code" = 'lead.invite.override';
--   3. DROP INDEX "leads_national_id_idx"; ALTER TABLE "leads" DROP COLUMN "national_id";
--   4. ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_invite_policy_chk",
--      DROP COLUMN "invite_pass_enabled", DROP COLUMN "invite_valid_unit", DROP COLUMN "invite_any_branch",
--      DROP COLUMN "guest_invite_limit_enabled", DROP COLUMN "guest_invite_max", DROP COLUMN "guest_invite_reset",
--      DROP COLUMN "staff_invite_limit_enabled", DROP COLUMN "staff_invite_max", DROP COLUMN "staff_invite_period",
--      DROP COLUMN "staff_reinvite_block", DROP COLUMN "invite_national_id_policy";
-- The previous release refuses to start while permission_catalog holds codes it does not know, so step 2 comes
-- before the code rollback is deployed.

ALTER TABLE "subscription_settings"
  ADD COLUMN "invite_pass_enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "invite_valid_unit" VARCHAR(5) NOT NULL DEFAULT 'DAYS',
  ADD COLUMN "invite_any_branch" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "guest_invite_limit_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "guest_invite_max" SMALLINT NOT NULL DEFAULT 2,
  ADD COLUMN "guest_invite_reset" VARCHAR(14) NOT NULL DEFAULT 'CALENDAR_MONTH',
  ADD COLUMN "staff_invite_limit_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "staff_invite_max" SMALLINT NOT NULL DEFAULT 10,
  ADD COLUMN "staff_invite_period" VARCHAR(5) NOT NULL DEFAULT 'MONTH',
  ADD COLUMN "staff_reinvite_block" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "invite_national_id_policy" VARCHAR(5) NOT NULL DEFAULT 'ALLOW',
  ADD CONSTRAINT "subscription_settings_invite_policy_chk" CHECK (
    "invite_valid_unit" IN ('DAYS', 'HOURS')
    AND "guest_invite_reset" IN ('CALENDAR_MONTH', 'CALENDAR_YEAR', 'NEVER')
    AND "staff_invite_period" IN ('DAY', 'WEEK', 'MONTH')
    AND "invite_national_id_policy" IN ('ALLOW', 'WARN', 'BLOCK')
    AND "guest_invite_max" BETWEEN 1 AND 50
    AND "staff_invite_max" BETWEEN 1 AND 1000
  );

ALTER TABLE "leads" ADD COLUMN "national_id" VARCHAR(40);
CREATE INDEX "leads_national_id_idx" ON "leads"("national_id");

-- Permissions
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('lead.invite.override', 'BRANCH', false);
