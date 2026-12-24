-- SUB-RENEW-01: Subscription settings → 6. Renewals and returning customers. Every rule starts off, so selling
-- behaves as before: no sale is marked as a renewal, no returning-customer price, no dashboard card.
ALTER TABLE "subscription_settings"
  ADD COLUMN "renew_auto_tag" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "renew_dashboard_card" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "returning_days" SMALLINT NOT NULL DEFAULT 0;

-- The package's price for a returning customer; null = none.
ALTER TABLE "plans" ADD COLUMN "returning_price" DECIMAL(12,2);

-- What the sale was: a renewal of the same package type, and a sale to a returning customer.
ALTER TABLE "subscriptions"
  ADD COLUMN "is_renewal" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "is_returning" BOOLEAN NOT NULL DEFAULT false;
