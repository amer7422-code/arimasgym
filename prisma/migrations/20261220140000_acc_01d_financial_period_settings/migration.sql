-- ACC-01D: branch-scoped financial period mode. Missing rows are interpreted as MANUAL by the service.
CREATE TYPE "FinancialPeriodMode" AS ENUM ('AUTO_DAILY', 'MANUAL', 'DISABLED');

CREATE TABLE "financial_period_settings" (
  "branch_id" UUID NOT NULL,
  "mode" "FinancialPeriodMode" NOT NULL DEFAULT 'MANUAL',
  "updated_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "financial_period_settings_pkey" PRIMARY KEY ("branch_id"),
  CONSTRAINT "financial_period_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed") VALUES
 ('finance.period.read', 'BRANCH', false),
 ('finance.period.settings.manage', 'BRANCH', false),
 ('finance.period.create', 'BRANCH', false),
 ('finance.period.review', 'BRANCH', false),
 ('finance.period.close', 'BRANCH', false),
 ('finance.period.reopen', 'BRANCH', false);
