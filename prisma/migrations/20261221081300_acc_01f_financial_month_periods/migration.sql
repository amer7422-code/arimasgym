-- ACC-01F: independent monthly financial calendar, separate from daily posting periods and operating hours.
CREATE TABLE "financial_month_periods" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "year" SMALLINT NOT NULL,
  "month" SMALLINT NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  "opened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMPTZ(6),
  "source" VARCHAR(40) NOT NULL DEFAULT 'AUTO_MONTH_BOUNDARY',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_month_periods_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "financial_month_periods_branch_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "financial_month_periods_month_check" CHECK ("month" BETWEEN 1 AND 12),
  CONSTRAINT "financial_month_periods_dates_check" CHECK ("ends_on" >= "starts_on"),
  CONSTRAINT "financial_month_periods_status_check" CHECK ("status" IN ('OPEN', 'CLOSED')),
  CONSTRAINT "financial_month_periods_close_check" CHECK (("status" = 'OPEN' AND "closed_at" IS NULL) OR ("status" = 'CLOSED' AND "closed_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "financial_month_periods_branch_year_month_key"
  ON "financial_month_periods"("branch_id", "year", "month");
CREATE INDEX "financial_month_periods_branch_starts_idx"
  ON "financial_month_periods"("branch_id", "starts_on");
