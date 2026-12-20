-- Explicitly distinguish worker-created daily periods from all manual periods.
ALTER TABLE "financial_periods"
  ADD COLUMN "is_automated" BOOLEAN NOT NULL DEFAULT false;
