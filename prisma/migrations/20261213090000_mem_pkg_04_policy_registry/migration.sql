CREATE TYPE "MembershipPolicyKind" AS ENUM (
  'TERMS_AND_CONDITIONS',
  'ELIGIBILITY',
  'RESTRICTIONS',
  'COMPLIANCE',
  'EXCEPTIONS',
  'CONFLICT_RESOLUTION'
);

CREATE TYPE "MembershipPolicyStatus" AS ENUM (
  'DRAFT',
  'UNDER_REVIEW',
  'APPROVED',
  'SCHEDULED',
  'ACTIVE',
  'SUSPENDED',
  'EXPIRED',
  'ARCHIVED'
);

CREATE TABLE "membership_policies" (
  "id" UUID NOT NULL,
  "code" VARCHAR(64) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "kind" "MembershipPolicyKind" NOT NULL,
  "branch_id" UUID,
  "status" "MembershipPolicyStatus" NOT NULL DEFAULT 'DRAFT',
  "current_version" INTEGER NOT NULL DEFAULT 1,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "membership_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "membership_policies_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'),
  CONSTRAINT "membership_policies_name_length" CHECK (char_length(btrim("name")) BETWEEN 2 AND 120),
  CONSTRAINT "membership_policies_current_version_positive" CHECK ("current_version" >= 1),
  CONSTRAINT "membership_policies_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "membership_policies_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "membership_policies_code_key" ON "membership_policies"("code");
CREATE INDEX "membership_policies_branch_id_status_updated_at_idx" ON "membership_policies"("branch_id", "status", "updated_at");

CREATE TABLE "membership_policy_versions" (
  "id" UUID NOT NULL,
  "policy_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "schema_version" INTEGER NOT NULL,
  "definition" JSONB NOT NULL,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "membership_policy_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "membership_policy_versions_version_positive" CHECK ("version" >= 1),
  CONSTRAINT "membership_policy_versions_schema_positive" CHECK ("schema_version" >= 1),
  CONSTRAINT "membership_policy_versions_definition_object" CHECK (jsonb_typeof("definition") = 'object'),
  CONSTRAINT "membership_policy_versions_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "membership_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "membership_policy_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "membership_policy_versions_policy_id_version_key" ON "membership_policy_versions"("policy_id", "version");
CREATE INDEX "membership_policy_versions_created_by_id_created_at_idx" ON "membership_policy_versions"("created_by_id", "created_at");

CREATE FUNCTION prevent_membership_policy_version_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'membership policy versions are immutable'
    USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "membership_policy_versions_immutable"
  BEFORE UPDATE OR DELETE ON "membership_policy_versions"
  FOR EACH ROW EXECUTE FUNCTION prevent_membership_policy_version_mutation();
