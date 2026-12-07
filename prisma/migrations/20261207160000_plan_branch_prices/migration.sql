-- F-53 per-branch list prices for organization-wide plans. Expand-only: one new table.
-- Without rows, sales behave exactly as before.

-- CreateTable
CREATE TABLE "plan_branch_prices" (
    "plan_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "plan_branch_prices_pkey" PRIMARY KEY ("plan_id","branch_id")
);

-- AddForeignKey
ALTER TABLE "plan_branch_prices" ADD CONSTRAINT "plan_branch_prices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_branch_prices" ADD CONSTRAINT "plan_branch_prices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "plan_branch_prices" ADD CONSTRAINT "plan_branch_prices_price_non_negative" CHECK ("price" >= 0);
