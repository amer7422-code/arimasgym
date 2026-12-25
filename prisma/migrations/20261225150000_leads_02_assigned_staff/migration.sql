-- LEADS-02: a staff member for each lead (the owner chose "موظف لكل عميل محتمل" on 2026-12-25, after being shown that it
-- adds a field to the database in code only, and that nothing is pushed or merged before they approve).
--   * leads.assigned_to_id: who looks after the lead. Null for every existing lead: nobody is chosen for them.
--   * permission_catalog: lead.assign (BRANCH), to give leads to other staff.
-- No existing row changes.
--
-- Rollback (who had each lead is lost):
--   1. DELETE FROM "role_permission_settings" WHERE "permission" = 'lead.assign';
--      DELETE FROM "permission_catalog" WHERE "code" = 'lead.assign';
--   2. ALTER TABLE "leads" DROP COLUMN "assigned_to_id";
-- The previous release refuses to start while permission_catalog holds a code it does not know, so step 1 comes before
-- the code rollback is deployed.

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "assigned_to_id" UUID;

-- CreateIndex
CREATE INDEX "leads_assigned_to_id_status_idx" ON "leads"("assigned_to_id", "status");

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Permission
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('lead.assign', 'BRANCH', false);
