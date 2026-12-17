# MEM-ADD-001 — Add member and subscription (two-step flow), phase 1

Status: owner-approved scope (2026-12-15, «Build phase 1»). Implementation in a draft PR. Merge, backup and
production migration need the owner's separate word.

Source: the owner's specification of 2026-12-15 (PRD + UI/UX + backend and RBAC) and four screenshots: the
add-subscription screen, the subscription permissions list and the subscription settings screen.

## 1. What phase 1 delivers

| Spec item | Phase 1 |
|---|---|
| Two-step wizard: member details, then subscription details | Built (`#/members/new`) |
| Breadcrumb Dashboard › Members › Add member | Built |
| Buttons: Cancel, Save draft, Previous, Next, Save member | Built |
| Live summary sidebar (member, plan, dates, payment method, price, discount, final price) | Built |
| Package type cards with plan counts, plan list filtered by type | Built (types are `plan_types`) |
| Seller, trainers with suggestion, subscription source | Built (seller, trainer and source saved on the subscription) |
| Payment method, payment type full / partial, discount % ⇄ amount, final price, split payment, notes | Built (payment date is the moment of saving) |
| Start date and auto end date | Built (end date = start + duration − 1, not editable) |
| Identity document and guardian | Built (type + number, unique per type; guardian name, phone, relation) |
| Validation and override rules | Built (see §3) |
| Server price calculation, Idempotency-Key, audit log | Built |
| WhatsApp welcome and member code after save | Unchanged events (`member.created`, `membership.subscription.sold`, `finance.payment.collected`) feed the existing automations |
| Drafts saved on the server | Built (30 days, deleted on save) |
| Subscription settings screen with 13 policy sections | Section 1 (basic behaviour) built at `#/plans/subscription-settings`; the other 12 are listed as "later". Package form gets a "highest discount allowed" field |
| RBAC: 25 rows of the permissions list | 3 new codes; the rest map to existing codes or come with their features (§4) |

Not in phase 1 (each needs its own decision or feature): next follow-up, sport and health profile (privacy
decision), ID scanning (OCR provider, possible cost), self-registration QR (MEM-REG-001, draft PR 165),
explainer video, wallet balance for an existing member (a new member has none), installment schedules,
editable end date, payment date in the past, dark mode (the app has none yet), the other 12 settings
sections, freeze in the past, upgrade, transfer, invitations, deletion requests, update seller.

## 2. API

| Route | Permission | Notes |
|---|---|---|
| `GET /enrollments/options?branchId=` | `member.write` | settings, package types, plans with branch price, sellers, trainers (fewest active members first), caller's rights, cash drawer open |
| `POST /enrollments/quote` | `member.write` (+ `subscription.sell` in the service) | price, discount, end date, eligibility notes; writes nothing |
| `POST /enrollments` | `member.write` (+ the rights below in the service) | `Idempotency-Key` required; one transaction |
| `GET/POST /enrollments/drafts`, `GET/PUT/DELETE /enrollments/drafts/{id}` | `member.write` | per branch; data at most 60 KB |
| `GET/PUT /subscription-settings` | `subscription.settings.manage` (organization level) | |

`POST /enrollments` writes only through the existing services: `MembersService.create`, `SubscriptionsService.sell`
(invoice, ledger, `membership.subscription.sold`) and `FinanceService.collect` for each payment. Inside it:
a subscription needs `subscription.sell`, a payment `payment.collect`, a discount `discount.apply`, a discount past
the plan cap `discount.unlimited`, and a rule override `member.identity.override` with `overrideReason`.
FULL payment must equal the server's final price; PARTIAL must be less, and the rest stays owed on the member's
account. Cash still needs an open drawer.

`POST /subscriptions` now also accepts `sellerId`, `trainerId` and `source`, and applies the plan's discount cap.
Plans take `maxDiscountPercent` (null = no cap, which keeps today's behaviour for every existing plan).

## 3. Rules (subscription settings, defaults keep today's behaviour)

| Setting (default) | Rule | Override |
|---|---|---|
| Subscription optional (on) | off: a member cannot be saved without a subscription | — |
| Require identity (off) | identity type and number required | yes, with reason |
| Guardian for minors (off) | under 18: guardian name and phone required | no |
| PT needs gym membership (off), PT minimum age 16, PT package types | PT plan: birth date, age ≥ 16 and a current gym subscription (a new member has none) | yes, with reason |
| Plan `eligibleGender` | gender must match | no |
| Plan `minAge` / `maxAge` | birth date needed; age in range | birth date: yes; range: no |

Every override is recorded in the `MEMBER_ENROLLED` audit row (codes and reason) and on the sale's audit row.

## 4. Permissions (spec table → code)

| Spec row | Code |
|---|---|
| Add Clients | `member.write` |
| Edit Client Data | `member.write` |
| Update Client Identity via OCR | later (no OCR yet) |
| Override Client Identity Requirements | `member.identity.override` (new, owner only) |
| Client Feeds and Subscriptions | `member.read` / `member.finance.read` |
| Subscription Management | `subscription.sell` |
| Customize Subscriptions Page | `subscription.settings.manage` (new, owner only) |
| Freeze and Unfreeze | `subscription.freeze` |
| Print Invoice | `invoice.read` |
| Subscription Discounting | `discount.apply` |
| Unlimited Discount (Bypass Package Limit) | `discount.unlimited` (new, owner only) |
| Activate/Deactivate Subscription | `subscription.cancel` |
| Expiring Subscriptions Management | `report.view` |
| Freeze in the past, Invitations, Invitations History, Upgrade, Subscription Edit, Transfer (and its two approvals), Update Seller, Deletion Requests (submit, review) | later, with their features |

## 5. Database (migration `20261216000000_mem_add_001_enrollment`, additive)

members: `identity_type`, `identity_number` (unique per type, partial index), `guardian_name`, `guardian_phone`,
`guardian_relation`. plans: `max_discount_percent`. subscriptions: `seller_id`, `trainer_id`, `source`.
New tables `subscription_settings` (one row) and `member_enrollment_drafts`. Three `permission_catalog` rows.
Rollback steps are in the migration header. Personal data added: identity number and guardian contact on the
member; draft data (expires after 30 days).

## 6. Review fixes (Dec 16)

| Finding | Fix |
|---|---|
| An empty birth date skipped the guardian rule | With "guardian for minors" on, a member with neither a birth date nor a guardian is refused (`GUARDIAN_BIRTH_DATE_REQUIRED`, not overridable) |
| Identity numbers were visible to every `member.read` holder | New permission `member.identity.read` (branch level, owner only by default). Without it the member profile returns `identityNumber: null`, and `identityOnFile` says whether one is stored. Staff can still enter a number. Guardian name and phone stay with `member.read`, like the emergency contact, because reception calls the guardian |
| A renewal retried after a page reload could sell twice | The sale's Idempotency-Key and body are kept in the browser (`frontend/src/shared/pendingRequest.ts`, 24 hours) until the server answers; after a reload the form comes back with the same choices and the retry returns the first sale. Changing the choices is blocked until the staff member checks and discards the earlier attempt |
| Expired drafts stayed until someone saved a new one | An hourly sweep in the web service deletes them |
| Drafts were visible to every staff member of the branch | A draft is listed, opened, changed and deleted only by the staff member who saved it |
| A registration retried after a reload answered "member exists" | The wizard keeps its pending save the same way and offers to restore it; saving again returns the member already created |

## 7. Second review fixes (Dec 16)

- **Guardian and emergency contact** need the new permission `member.contact.read` (branch scope; Owner, Branch manager and Reception by default; trainers and accountants do not have it). Without it the member profile returns these four fields as `null` with `contactsHidden: true`, the profile hides the emergency contact, and an edit by such a user leaves the stored contacts as they are.
- **A save or sale with no answer** is kept in the browser per staff member (`<user id>.enroll.<branch>` and `<user id>.sale.<member>`). Logout, an ended session and a different person signing in on the same browser remove every kept request. For the add-member wizard only a hash of the request is kept, plus the form without the ID number, guardian, emergency contact and notes; staff type those again exactly before retrying. A sale keeps its plan, start date and price, which hold no personal data.
- Tests: `pendingRequest.test.ts` (another staff member cannot load a kept request, no ID or phone is stored, logout and a new person clear it), `enrollmentForm.test.ts` (private details removed), e2e in `enrollments.e2e-spec.ts` (a trainer gets no contacts).
