CREATE TABLE "financial_month_end_finalizations" (
  "id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "year" SMALLINT NOT NULL,
  "month" SMALLINT NOT NULL,
  "starts_on" DATE NOT NULL,
  "ends_on" DATE NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'CLOSED',
  "source" VARCHAR(40) NOT NULL DEFAULT 'AUTO_MONTH_END_WORKER',
  "closed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_month_end_finalizations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "financial_month_end_branch_year_month_key" ON "financial_month_end_finalizations"("branch_id", "year", "month");
CREATE INDEX "financial_month_end_branch_starts_idx" ON "financial_month_end_finalizations"("branch_id", "starts_on");
ALTER TABLE "financial_month_end_finalizations" ADD CONSTRAINT "financial_month_end_finalizations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
