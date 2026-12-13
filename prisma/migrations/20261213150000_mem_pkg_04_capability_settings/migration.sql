CREATE TYPE "MembershipPolicyCapabilityScopeType" AS ENUM ('ORGANIZATION','BRANCH');
CREATE TABLE "membership_policy_capability_settings" (
"id" UUID NOT NULL,"capability_key" VARCHAR(120) NOT NULL,"scope_type" "MembershipPolicyCapabilityScopeType" NOT NULL,"scope_key" VARCHAR(64) NOT NULL,"branch_id" UUID,"enabled" BOOLEAN NOT NULL DEFAULT false,"schema_version" INTEGER NOT NULL,"config" JSONB NOT NULL,"current_version" INTEGER NOT NULL DEFAULT 1,"created_by_id" UUID NOT NULL,"updated_by_id" UUID NOT NULL,"created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updated_at" TIMESTAMPTZ(6) NOT NULL,
CONSTRAINT "membership_policy_capability_settings_pkey" PRIMARY KEY("id"),
CONSTRAINT "membership_policy_capability_settings_key_format" CHECK("capability_key" ~ '^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$'),
CONSTRAINT "membership_policy_capability_settings_scope_consistency" CHECK(("scope_type"='ORGANIZATION' AND "scope_key"='organization' AND "branch_id" IS NULL) OR ("scope_type"='BRANCH' AND "branch_id" IS NOT NULL AND "scope_key"="branch_id"::text)),
CONSTRAINT "membership_policy_capability_settings_schema_positive" CHECK("schema_version">=1),
CONSTRAINT "membership_policy_capability_settings_current_version_positive" CHECK("current_version">=1),
CONSTRAINT "membership_policy_capability_settings_config_object" CHECK(jsonb_typeof("config")='object'),
CONSTRAINT "membership_policy_capability_settings_branch_id_fkey" FOREIGN KEY("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
CONSTRAINT "membership_policy_capability_settings_created_by_id_fkey" FOREIGN KEY("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
CONSTRAINT "membership_policy_capability_settings_updated_by_id_fkey" FOREIGN KEY("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE);
CREATE UNIQUE INDEX "membership_policy_capability_settings_capability_key_scope_key_key" ON "membership_policy_capability_settings"("capability_key","scope_key");
CREATE INDEX "membership_policy_capability_settings_scope_type_branch_id_idx" ON "membership_policy_capability_settings"("scope_type","branch_id");
CREATE INDEX "membership_policy_capability_settings_updated_at_idx" ON "membership_policy_capability_settings"("updated_at");
CREATE TABLE "membership_policy_capability_setting_versions" (
"id" UUID NOT NULL,"setting_id" UUID NOT NULL,"version" INTEGER NOT NULL,"enabled" BOOLEAN NOT NULL,"schema_version" INTEGER NOT NULL,"config" JSONB NOT NULL,"changed_by_id" UUID NOT NULL,"created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "membership_policy_capability_setting_versions_pkey" PRIMARY KEY("id"),
CONSTRAINT "membership_policy_capability_setting_versions_version_positive" CHECK("version">=1),
CONSTRAINT "membership_policy_capability_setting_versions_schema_positive" CHECK("schema_version">=1),
CONSTRAINT "membership_policy_capability_setting_versions_config_object" CHECK(jsonb_typeof("config")='object'),
CONSTRAINT "membership_policy_capability_setting_versions_setting_id_fkey" FOREIGN KEY("setting_id") REFERENCES "membership_policy_capability_settings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
CONSTRAINT "membership_policy_capability_setting_versions_changed_by_id_fkey" FOREIGN KEY("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE);
CREATE UNIQUE INDEX "membership_policy_capability_setting_versions_setting_id_version_key" ON "membership_policy_capability_setting_versions"("setting_id","version");
CREATE INDEX "membership_policy_capability_setting_versions_changed_by_id_created_at_idx" ON "membership_policy_capability_setting_versions"("changed_by_id","created_at");
CREATE FUNCTION prevent_membership_policy_capability_setting_version_mutation() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'membership policy capability setting versions are immutable' USING ERRCODE='55000'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER "membership_policy_capability_setting_versions_immutable" BEFORE UPDATE OR DELETE ON "membership_policy_capability_setting_versions" FOR EACH ROW EXECUTE FUNCTION prevent_membership_policy_capability_setting_version_mutation();