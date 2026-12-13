CREATE TYPE "DashboardCustomizationSubjectType" AS ENUM ('ROLE', 'USER');

CREATE TABLE "dashboard_customization_access_settings" (
  "id" UUID NOT NULL,
  "subject_type" "DashboardCustomizationSubjectType" NOT NULL,
  "subject_key" VARCHAR(80) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "updated_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "dashboard_customization_access_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dashboard_customization_access_settings_subject_key_format"
    CHECK (
      ("subject_type" = 'ROLE' AND "subject_key" IN ('OWNER','BRANCH_MANAGER','RECEPTIONIST','ACCOUNTANT','TRAINER','KIOSK'))
      OR
      ("subject_type" = 'USER' AND "subject_key" ~ '^[0-9a-fA-F-]{36}$')
    ),
  CONSTRAINT "dashboard_customization_access_settings_updated_by_id_fkey"
    FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "dashboard_customization_access_settings_subject_type_subject_key_key"
  ON "dashboard_customization_access_settings"("subject_type", "subject_key");
CREATE INDEX "dashboard_customization_access_settings_subject_type_enabled_idx"
  ON "dashboard_customization_access_settings"("subject_type", "enabled");
