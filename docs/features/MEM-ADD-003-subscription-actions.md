# MEM-ADD-003: subscription actions after the sale

Third part of the owner's add-member specification (Dec 15). Builds on MEM-ADD-001 and MEM-ADD-002.

## 1. What is built

| Item from the specification | Status |
|---|---|
| Subscription edit | Built: trainer, source, preferred time and trainer note change at any time; the start date moves (keeping the length) only before the first allowed entry and before any freeze, with a reason. Price, plan and discount do not change here; those are upgrade, downgrade and refund (later phases) |
| Update seller | Built: the staff member credited with the sale changes, with a reason; only active staff of the sale branch |
| Activate / deactivate subscription | Built as suspend and resume. A suspended subscription (`SUSPENDED`) opens no door (`NO_VALID_SUBSCRIPTION`), its dates do not move and its days pass. Resuming makes it active again |
| Freeze in the past | Built: a freeze may start on an earlier day with its own permission, at most N days back (setting, default 7, 0 turns it off), not before the subscription, not over an earlier freeze, and only when the member has not entered the club since that day. Unfreeze credits the days from that start, within the freeze allowance |
| Expiring subscriptions management | Built: new page "اشتراكات تنتهي قريباً" (`#/club/expiring`): subscriptions of the branch's members ending within N days (setting, default 7) or ended within the last M days, days left, plan, phone to call, link to the profile; members who already bought a later subscription are hidden unless asked |
| Subscription register | Shows and filters the new suspended status |

## 2. Permissions

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `subscription.edit` | BRANCH | Owner, branch manager | Trainer, source, preferences, note; start date before first use |
| `subscription.seller.update` | BRANCH | Owner, branch manager | Change the seller with a reason |
| `subscription.activation` | BRANCH | Owner, branch manager | Suspend and resume |
| `subscription.freeze.backdate` | BRANCH | Owner only | Start a freeze on a past day (also needs `subscription.freeze`) |
| `subscription.expiring.manage` | BRANCH | Owner, branch manager, reception | The expiring subscriptions list |

Every action writes an audit row (`SUBSCRIPTION_EDITED`, `SUBSCRIPTION_SELLER_CHANGED`, `SUBSCRIPTION_SUSPENDED`, `SUBSCRIPTION_RESUMED`; a backdated freeze is `SUBSCRIPTION_FROZEN` with `backdated: true`). Moving dates, suspending and resuming also add outbox events (`membership.subscription.rescheduled`, `.suspended`, `.resumed`).

## 3. Settings

Two more fields in the subscription settings (section 1 of the settings page): `freezeBackdateMaxDays` (0 to 60, default 7) and `expiringWindowDays` (1 to 90, default 7).

## 4. API

| Method and path | Permission | Notes |
|---|---|---|
| `PATCH /subscriptions/{id}` | `subscription.edit` | `trainerId` (null removes), `source`, `preferredTime` (null clears), `trainerNote`, `startDate` with `reason` |
| `POST /subscriptions/{id}/seller` | `subscription.seller.update` | `sellerId`, `reason` |
| `POST /subscriptions/{id}/suspend` | `subscription.activation` | `reason` required |
| `POST /subscriptions/{id}/resume` | `subscription.activation` | |
| `POST /subscriptions/{id}/freeze` | `subscription.freeze` | new optional `startDate`; a past day also needs `subscription.freeze.backdate` |
| `GET /subscriptions/expiring` | `subscription.expiring.manage` | `branchId`, `withinDays`, `expiredDays`, `includeRenewed`, `page`, `pageSize` |

## 5. Database

Migration `20261216020000_mem_add_003_subscription_actions`: enum value `SUSPENDED` on `SubscriptionStatus`, two columns with CHECK limits on `subscription_settings`, five rows in `permission_catalog`. Rollback steps are in the migration header.

## 6. The specification's permission list, row by row

| Row in the specification | Where it is |
|---|---|
| Add clients | `member.write` (existing) |
| Edit client data | `member.write` (existing) |
| OCR identity | Not built: needs a reading service and its cost; waits for the owner's choice |
| Override identity | `member.identity.override` (MEM-ADD-001) |
| Client feeds | `member.read` (existing) |
| Subscription management | `subscription.sell` (existing) |
| Customize subscriptions page | `subscription.settings.manage` (MEM-ADD-001) |
| Freeze / unfreeze | `subscription.freeze` (existing) |
| Freeze in past | `subscription.freeze.backdate` (this phase) |
| Print invoice | `invoice.read` (existing): printing happens in the browser, so a separate permission would protect nothing |
| Invitations | Later phase |
| Subscription discounting | `discount.apply` (existing), past the plan's cap `discount.unlimited` (MEM-ADD-001) |
| Invitations history | Later phase |
| Upgrade | Later phase |
| Subscription edit | `subscription.edit` (this phase) |
| Transfer subscription | Later phase (with two approvals) |
| Activate / deactivate | `subscription.activation` (this phase) |
| Update seller | `subscription.seller.update` (this phase) |
| Expiring subscriptions management | `subscription.expiring.manage` (this phase) |
| Deletion requests submit | Later phase |
| Deletion requests review | Later phase |
| Unlimited discount | `discount.unlimited` (MEM-ADD-001) |
| First-stage transfer approval | Later phase |
| Final transfer approval | Later phase |
| Cancel subscription | `subscription.cancel` (existing) |

## 7. Not in this phase

Upgrade and downgrade, transfer between members with two approvals, refunds and installment plans, reasons for financial changes, invitations and their history, renewals and returning members, rewards and points, data deletion requests. Each comes with its own permissions and settings.

## 8. Review fixes (Dec 17)

- The edit and change-seller screens no longer call `GET /subscriptions/:id` (which needs `member.finance.read`). The member profile now gives each subscription's seller, trainer, source, preferred time and trainer note (none of them financial), and the screens start from those.
- Both buttons show only to staff who also hold `member.write`, because the trainer, source and seller lists come from `/enrollments/options`. Price and currency in the profile stay limited to `member.finance.read`; the API schema now marks them optional.
- e2e: a trainer (member.read only) sees the edited trainer, source, time and note in the profile and no price.
- Known gap: the subscription register counters (from another feature) count a suspended subscription only in the total, not in any state bucket.

## 9. The same registration rules on every path (Dec 17, owner's decision)

The rules in the subscription settings (ID required, guardian for minors and the birth-date check, the plan's age and gender, personal training) now apply on every way a member is added or a subscription is sold, not only in the add-member form:

- **Quick registration** (`POST /members`) and **lead conversion** check identity and guardian. The quick form now has the ID and guardian fields; staff with `member.identity.override` see a reason field.
- **Selling from the member's profile** (`POST /subscriptions`) checks the member as stored, plus the plan's rules. A member with no birth date cannot be sold a plan while the guardian rule is on; staff add the birth date in the member's edit form first.
- Overridable rules pass with `member.identity.override` and `overrideReason`; the audit row records `overridden` and the reason. Rules with no override refuse as in the add-member form.
- The add-member form checks once in its own transaction and tells `MembersService.create` and `SubscriptionsService.sell` not to check again.
- The member edit form now shows the ID fields to holders of `member.identity.read` and the guardian fields to holders of `member.contact.read`.
- e2e (`enrollments.e2e-spec.ts`): quick registration refused without ID, refused without birth date and guardian, passed by owner override with audit; a sale to a member with no ID on file refused for reception, passed by owner override with audit.
- Not covered: lead conversion sends only name and phone, so with the ID or guardian rule on it is refused, and the staff member registers the person through the add-member form instead.
