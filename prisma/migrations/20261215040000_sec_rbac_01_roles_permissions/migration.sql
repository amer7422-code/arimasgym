-- SEC-RBAC-01 PR 1: role permission settings and custom roles.
-- Additive only. With no settings rows and no custom roles, every role keeps exactly today's permissions
-- (the code defaults in src/common/permissions.ts).
--
-- Rollback is NOT "drop the tables" (design §4.4). Before any code or schema rollback:
--   1. list every assignment with custom_role_id set; remove those assignments (or disable those users) and
--      bump their users.session_version, because the previous release would read them as the full base role;
--   2. list every settings row with granted = false and tell the owner which accesses will come back.
-- Then drop, in this order: the triggers and their functions; staff_assignments_identity_key and
-- staff_assignments_user_id_branch_id_role_custom_role_id_key; staff_assignments.custom_role_id;
-- role_permission_changes; role_permission_settings; custom_roles; permission_catalog last (the triggers
-- read it); then restore staff_assignments_user_id_branch_id_role_key on (user_id, branch_id, role).

-- ---------- Existing data (security review, finding 3) ----------
-- The new rules are checked by triggers on future writes and by a unique index. Stop here, with a clear
-- message, if the data already breaks them, instead of failing half-way or leaving bad rows in place.
DO $$
DECLARE
  kiosk_mixed integer;
  duplicates integer;
BEGIN
  SELECT count(DISTINCT k."user_id") INTO kiosk_mixed
  FROM "staff_assignments" k
  WHERE k."role" = 'KIOSK'
    AND EXISTS (SELECT 1 FROM "staff_assignments" o WHERE o."user_id" = k."user_id" AND o."id" <> k."id");
  IF kiosk_mixed > 0 THEN
    RAISE EXCEPTION 'SEC-RBAC-01: % kiosk user(s) hold other assignments; remove them before this migration (K1)', kiosk_mixed;
  END IF;
  SELECT count(*) INTO duplicates FROM (
    SELECT 1 FROM "staff_assignments" GROUP BY "user_id", "role", COALESCE("branch_id", '00000000-0000-0000-0000-000000000000'::uuid)
    HAVING count(*) > 1
  ) d;
  IF duplicates > 0 THEN
    RAISE EXCEPTION 'SEC-RBAC-01: % duplicate staff assignment(s) (same user, role and branch); remove them before this migration', duplicates;
  END IF;
END $$;

-- ---------- permission_catalog (§4.5) ----------

CREATE TABLE "permission_catalog" (
    "code" VARCHAR(64) NOT NULL,
    "level" VARCHAR(8) NOT NULL,
    "kiosk_allowed" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "permission_catalog_pkey" PRIMARY KEY ("code"),
    CONSTRAINT "permission_catalog_level_check" CHECK ("level" IN ('BRANCH', 'ORG', 'MIXED'))
);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
  ('branch.manage', 'ORG', false),
  ('staff.manage', 'BRANCH', false),
  ('member.read', 'BRANCH', false),
  ('member.finance.read', 'BRANCH', false),
  ('member.write', 'BRANCH', false),
  ('lead.manage', 'BRANCH', false),
  ('plan.manage', 'MIXED', false),
  ('membership.policy.manage', 'MIXED', false),
  ('subscription.sell', 'BRANCH', false),
  ('subscription.freeze', 'BRANCH', false),
  ('subscription.cancel', 'BRANCH', false),
  ('discount.apply', 'BRANCH', false),
  ('payment.collect', 'BRANCH', false),
  ('payment.refund', 'BRANCH', false),
  ('invoice.read', 'BRANCH', false),
  ('invoice.issue', 'BRANCH', false),
  ('credit_note.issue', 'BRANCH', false),
  ('payment.allocate', 'BRANCH', false),
  ('cash.session', 'BRANCH', false),
  ('checkin.record', 'BRANCH', true),
  ('report.view', 'BRANCH', false),
  ('import.run', 'BRANCH', false),
  ('audit.read', 'BRANCH', false),
  ('product.read', 'BRANCH', false),
  ('product.create', 'BRANCH', false),
  ('product.update', 'BRANCH', false),
  ('product.delete', 'BRANCH', false),
  ('category.manage', 'BRANCH', false),
  ('unit.manage', 'ORG', false),
  ('stock.read', 'BRANCH', false),
  ('stock.adjust', 'BRANCH', false),
  ('pos.sell', 'BRANCH', false),
  ('pos.discount', 'BRANCH', false),
  ('pos.cancel', 'BRANCH', false),
  ('order.read', 'BRANCH', false),
  ('role.manage', 'ORG', false),
  ('staff.assign.manager', 'ORG', false),
  ('staff.assign.accountant', 'ORG', false),
  ('staff.self.update', 'BRANCH', false);

-- ---------- custom_roles (§4.3) ----------

CREATE TABLE "custom_roles" (
    "id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "description" VARCHAR(200),
    "base_role" "StaffRole" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by_id" UUID,
    CONSTRAINT "custom_roles_pkey" PRIMARY KEY ("id"),
    -- Never OWNER (S1, P1) and never KIOSK (K1).
    CONSTRAINT "custom_roles_base_role_check" CHECK ("base_role" IN ('BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT', 'TRAINER')),
    CONSTRAINT "custom_roles_name_check" CHECK (length(btrim("name")) > 0)
);

-- Live names are unique without regard to case; a deleted role frees its name.
CREATE UNIQUE INDEX "custom_roles_live_name_key" ON "custom_roles" (LOWER("name")) WHERE "deleted_at" IS NULL;

-- The base role is fixed after creation, and a deleted role stays deleted.
CREATE FUNCTION custom_role_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."base_role" IS DISTINCT FROM OLD."base_role" OR NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'a custom role''s base role cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."deleted_at" IS NOT NULL AND NEW."deleted_at" IS DISTINCT FROM OLD."deleted_at" THEN
    RAISE EXCEPTION 'a deleted custom role cannot be restored' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "custom_roles_fixed" BEFORE UPDATE ON "custom_roles" FOR EACH ROW EXECUTE FUNCTION custom_role_fixed();

CREATE FUNCTION custom_role_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'custom roles are soft-deleted (deleted_at), never removed' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "custom_roles_no_delete" BEFORE DELETE ON "custom_roles" FOR EACH ROW EXECUTE FUNCTION custom_role_no_delete();

-- ---------- role_permission_settings (§4.1) ----------

CREATE TABLE "role_permission_settings" (
    "id" UUID NOT NULL,
    "role" "StaffRole",
    "custom_role_id" UUID,
    "branch_id" UUID,
    "permission" VARCHAR(64) NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "role_permission_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "role_permission_settings_one_role_check" CHECK (("role" IS NULL) <> ("custom_role_id" IS NULL)),
    -- S1: the OWNER role always holds every permission; its permissions are not stored.
    CONSTRAINT "role_permission_settings_not_owner_check" CHECK ("role" IS DISTINCT FROM 'OWNER')
);

CREATE INDEX "role_permission_settings_role_idx" ON "role_permission_settings"("role");
CREATE INDEX "role_permission_settings_custom_role_id_idx" ON "role_permission_settings"("custom_role_id");
-- One row per switch. NULL-safe, so the organization row (branch_id null) cannot be stored twice.
-- Two partial indexes, one per kind of role, because an enum-to-text cast is not allowed in an index.
CREATE UNIQUE INDEX "role_permission_settings_system_switch_key" ON "role_permission_settings" (
  "role",
  COALESCE("branch_id", '00000000-0000-0000-0000-000000000000'::uuid),
  "permission"
) WHERE "role" IS NOT NULL;
CREATE UNIQUE INDEX "role_permission_settings_custom_switch_key" ON "role_permission_settings" (
  "custom_role_id",
  COALESCE("branch_id", '00000000-0000-0000-0000-000000000000'::uuid),
  "permission"
) WHERE "custom_role_id" IS NOT NULL;

ALTER TABLE "role_permission_settings" ADD CONSTRAINT "role_permission_settings_custom_role_id_fkey" FOREIGN KEY ("custom_role_id") REFERENCES "custom_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "role_permission_settings" ADD CONSTRAINT "role_permission_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "role_permission_settings" ADD CONSTRAINT "role_permission_settings_permission_fkey" FOREIGN KEY ("permission") REFERENCES "permission_catalog"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A branch row only for a BRANCH permission; a KIOSK row only for a permission in the kiosk allow-list (K1).
CREATE FUNCTION role_permission_setting_valid() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  permission_level varchar(8);
  permission_kiosk boolean;
BEGIN
  SELECT "level", "kiosk_allowed" INTO permission_level, permission_kiosk FROM "permission_catalog" WHERE "code" = NEW."permission";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown permission %', NEW."permission" USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."branch_id" IS NOT NULL AND permission_level <> 'BRANCH' THEN
    RAISE EXCEPTION '% is an organization-level permission and has no branch setting', NEW."permission" USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."role" = 'KIOSK' AND NOT permission_kiosk THEN
    RAISE EXCEPTION 'the kiosk cannot hold %', NEW."permission" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "role_permission_settings_valid" BEFORE INSERT OR UPDATE ON "role_permission_settings" FOR EACH ROW EXECUTE FUNCTION role_permission_setting_valid();

-- ---------- role_permission_changes (§4.2) ----------

CREATE TYPE "RolePermissionOperation" AS ENUM ('EDIT', 'RESET', 'CREATE', 'CLONE', 'START_FROM', 'DELETE');

CREATE TABLE "role_permission_changes" (
    "id" UUID NOT NULL,
    "role" "StaffRole",
    "custom_role_id" UUID,
    "branch_id" UUID,
    "permission" VARCHAR(64) NOT NULL,
    "before" BOOLEAN,
    "after" BOOLEAN,
    "operation" "RolePermissionOperation" NOT NULL,
    "reason" VARCHAR(300),
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permission_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "role_permission_changes_one_role_check" CHECK (("role" IS NULL) <> ("custom_role_id" IS NULL))
);

CREATE INDEX "role_permission_changes_role_changed_at_idx" ON "role_permission_changes"("role", "changed_at");
CREATE INDEX "role_permission_changes_custom_role_id_changed_at_idx" ON "role_permission_changes"("custom_role_id", "changed_at");

CREATE FUNCTION role_permission_changes_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'role_permission_changes is append-only' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER "role_permission_changes_append_only" BEFORE UPDATE OR DELETE ON "role_permission_changes" FOR EACH ROW EXECUTE FUNCTION role_permission_changes_append_only();

-- ---------- staff_assignments ----------

ALTER TABLE "staff_assignments" ADD COLUMN "custom_role_id" UUID;

DROP INDEX "staff_assignments_user_id_branch_id_role_key";
CREATE UNIQUE INDEX "staff_assignments_user_id_branch_id_role_custom_role_id_key" ON "staff_assignments"("user_id", "branch_id", "role", "custom_role_id");
-- NULL-safe: the plain unique index above treats NULLs as distinct, so it does not stop two identical
-- all-branch assignments. This one does. The rehearsal checks production has no such duplicates first.
CREATE UNIQUE INDEX "staff_assignments_identity_key" ON "staff_assignments" (
  "user_id",
  COALESCE("branch_id", '00000000-0000-0000-0000-000000000000'::uuid),
  "role",
  COALESCE("custom_role_id", '00000000-0000-0000-0000-000000000000'::uuid)
);
CREATE INDEX "staff_assignments_custom_role_id_idx" ON "staff_assignments"("custom_role_id");

ALTER TABLE "staff_assignments" ADD CONSTRAINT "staff_assignments_custom_role_id_fkey" FOREIGN KEY ("custom_role_id") REFERENCES "custom_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- K1: a kiosk user is a kiosk only. A custom-role assignment carries its role's base role and the role is live.
-- Takes a per-user lock so two concurrent writes for one user cannot both pass.
CREATE FUNCTION staff_assignment_valid() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  custom_base "StaffRole";
  custom_deleted timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('staff_assignments:' || NEW."user_id"::text, 0));
  IF NEW."custom_role_id" IS NOT NULL THEN
    SELECT "base_role", "deleted_at" INTO custom_base, custom_deleted FROM "custom_roles" WHERE "id" = NEW."custom_role_id";
    IF NOT FOUND OR custom_deleted IS NOT NULL THEN
      RAISE EXCEPTION 'a deleted custom role cannot be assigned' USING ERRCODE = 'check_violation';
    END IF;
    IF custom_base <> NEW."role" THEN
      RAISE EXCEPTION 'a custom-role assignment must carry the role''s base role' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW."role" = 'KIOSK' THEN
    IF EXISTS (SELECT 1 FROM "staff_assignments" WHERE "user_id" = NEW."user_id" AND "id" <> NEW."id") THEN
      RAISE EXCEPTION 'a kiosk user can hold no other assignment' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM "staff_assignments" WHERE "user_id" = NEW."user_id" AND "id" <> NEW."id" AND "role" = 'KIOSK') THEN
    RAISE EXCEPTION 'a kiosk user can hold no other assignment' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "staff_assignments_valid" BEFORE INSERT OR UPDATE ON "staff_assignments" FOR EACH ROW EXECUTE FUNCTION staff_assignment_valid();
