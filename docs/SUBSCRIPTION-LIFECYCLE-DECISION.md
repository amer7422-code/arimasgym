# CORE-002 — Subscription Lifecycle Contract Decision

**Date:** 2026-12-06  
**Status:** Implemented and merged in PR #33 (`3da836e891a5f04834ce2cf4eb0f3af47fbf800e`); full CI run `47609174012` passed  
**Domain:** Membership subscriptions in the single-organization, multi-branch ARIMAS Gym Core.

## 1. Unified sale and renewal operation

**Decision:** retain one domain operation and one API: POST /subscriptions. A renewal is a new subscription sale for the same member; do not add a second POST /subscriptions/:id/renew endpoint or duplicate the financial rules.

- Every request requires an Idempotency-Key.
- If startDate is omitted, the service schedules the new subscription for the day after the latest non-cancelled current/future subscription ends.
- If startDate is supplied, it is an explicit scheduled start date and must not overlap another non-cancelled subscription for the same member.
- Cancelled subscriptions do not block a new sale.
- Any subscription whose stored status is FROZEN blocks a new sale until it is unfrozen or cancelled, even if its stored end date has passed; unfreezing may still extend that date.
- A subscription cannot be frozen if another non-cancelled subscription ends after it; resolve/cancel the later-ending sale first. This prevents a future unfreeze from extending the current period into the already-sold renewal.
- On unfreeze, the proposed extended end date is checked against every other non-cancelled subscription. If the extension would overlap, unfreeze returns 409 without closing the freeze record; the conflicting later sale must be cancelled/rescheduled first. Its eventual end date may move when unfreezing; scheduling another subscription while it is frozen could create an overlap.
- A new sale is charged and invoiced once; renewal does not create a separate billing path.

## 2. Concurrency and overlap

- Sales, freeze, unfreeze and cancellation for the same member are serialized by locking the member row inside the database transaction. Freeze/unfreeze state and future-sale checks run after acquiring that lock.
- After resolving start/end dates, the service checks for any non-cancelled period where existing.startDate <= new.endDate and existing.endDate >= new.startDate.
- An overlap returns HTTP 409 and performs no subscription, ledger, invoice or audit write.
- Distinct idempotency keys do not bypass the overlap rule; concurrent duplicate periods produce one successful sale and one conflict.
- Same idempotency key + same request replays the original response; same key + different request remains a 422 idempotency conflict.

## 3. Lifecycle states

- UPCOMING, ACTIVE, FROZEN, EXPIRED and CANCELLED remain derived/persisted according to the existing subscriptionState helper and stored status/date fields.
- Expiry is derived from branch/member timezone date; no nightly expiry job is introduced.
- Freeze is allowed only for an active subscription with remaining freeze allowance.
- Unfreeze closes the open freeze record, credits eligible freeze days up to the subscription's remaining allowance, extends the end date and returns the recalculated state.
- Cancel is one-way. It issues a credit note/reverses the sale charge in the same transaction; any cash refund remains a separate audited refund workflow.

## 4. Financial invariants

- Subscription sale, ledger receivable/revenue posting, invoice issuance and audit record remain one transaction.
- A renewal creates one new subscription ID, one sale source, one invoice and one audit event.
- A rejected overlap or frozen-sale attempt creates no financial or audit side effects.
- Money remains Decimal/NUMERIC and uses the branch/plan currency; no foreign-exchange conversion is implied.

## 5. Verification added

E2E tests verify:
- First sale and automatic sequential renewal date.
- Explicit overlapping start date returns 409.
- New sale is rejected while any subscription is FROZEN; freezing is rejected if a later renewal has already been sold.
- Renewal after unfreeze starts after the final end date; unfreeze refuses a legacy scheduled overlap and remains frozen until the conflict is resolved.
- Two concurrent sales with distinct idempotency keys and the same period produce exactly one subscription and one 409.
- Existing idempotency replay, discount permission, freeze/unfreeze, cancellation, invoice and ledger tests remain.

No schema migration is required for this lifecycle decision.
