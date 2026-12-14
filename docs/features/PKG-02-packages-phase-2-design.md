# PKG-02: Packages phase 2 and added features — design for review

**Status:** owner decisions D0–D6 recorded (2026-12-14, §8). Awaiting independent review. **Nothing here is approved for implementation yet.** The migration, sale rules, access rules and anything touching money each need their own approval.
**Base:** `main @ 4bd4a1a`.
**Driver:** Claude.
**Reviewer:** ChatGPT.
**Builds on:** PKG-01 (rename to «الباقات», interface only; branch `feat/packages-phase-1`, not yet pushed).

## 1. Owner request and decisions so far (2026-12-14)

**Phase 2 data, approved in principle:**
- package types (managed by the owner) and archive;
- show in the members app (display only);
- allowed entry weekdays (new subscriptions only);
- minimum freeze days per request;
- guest passes (stored now, used when the guest feature exists);
- per-package statistics.

**Added features requested (second message, 2026-12-14 21:08: «ضيف مميزات الخدمة»):**
- package highlights, and services included in a package with balances the desk can redeem.

**Added features requested (first message):**
- a sale window and limited seats;
- allowed entry hours;
- upgrade and renewal;
- member conditions: gender, age, first subscription only.

**Already decided for later phases:**
- phase 3: a maximum manual discount per package, and an automatic promotional discount with an end date;
- phase 4: per-package roles, enforced by the server.

**Out of scope:**
- dark mode (later, for the whole system);
- trainers, bookings and session scheduling (Classes & Training domain). Included services and their balances are now designed in §4.4 and §5.8 as the first slice of that domain;
- online purchase (needs online payment).

## 2. Verified baseline (main @ 4bd4a1a)

- **Packages** are `plans` (name, duration, sessions, price, currency, branch ownership, access scope, allowed branches, `maxFreezeDays`, `isActive`) with branch prices. Changes are audited. Permission is `plan.manage`; organization-wide packages are OWNER-only.
- **A sale** (`POST /subscriptions`) snapshots list price, sale price, currency, access, allowed branches, sessions and `maxFreezeDays` on the subscription.
- **Renewal** already exists: one `POST /subscriptions` call handles both first sale and renewal. Without a start date, the new subscription starts the day after the latest one.
- **Check-in** is decided by `decideAccess` (`src/entitlements`), from the member, balance and active subscriptions. A session is consumed atomically. Denials are normal outcomes with a reason.
- **Freeze** is open-ended: it starts today, and on unfreeze the frozen days are credited to the end date, capped by the remaining allowance.
- **Members** have optional `gender` (MALE/FEMALE) and `birthDate`.
- **Not on main yet:** notifications (NOT-001/002 are open Draft PRs), the guest feature, online payment.
- **MEM-PKG-04 Membership Policy is on main and owner-approved (2026-12-13).** It is a versioned, scheduled policy domain whose approved scope includes *eligibility rules* and *restrictions and limitations*. Its rules say:
  - policies must not retroactively change existing subscriptions;
  - unresolved options stay optional and off;
  - the domain must not be duplicated.

## 3. The structural decision: package attributes vs. Membership Policy

Gender, age and first-subscription conditions are *eligibility*; entry days and hours are *restrictions*. MEM-PKG-04 owns those concepts as organization or branch policies. There are two ways to deliver the requested package features without two competing systems.

**Option A (recommended): typed package attributes, read by Membership Policy later.**
- Each package carries a small, typed set of conditions: gender, age range, first subscription only, entry weekdays and hours, sale window, seats.
- They are snapshotted on the subscription where they matter after the sale.
- They are simple, visible on the package card, and enforced by the server at the sale and at check-in.
- MEM-PKG-04 stays the place for *cross-package* rules (for example, an organization rule that applies to every package). When it is built, its contract defines how a policy combines with package attributes; the stricter rule wins.
- Recorded in both specs as one map, not two.

**Option B: express everything as Membership Policies** targeted at a package. This waits for the MEM-PKG-04 engine, which has no evaluation path on main yet, and is heavier for the reception desk.

**Owner decision (2026-12-14): Option A.** The reviewer still checks that the MEM-PKG-04 spec records the same single map.

## 4. Data design (one additive migration, after approval)

All new columns default to today's behaviour: null or false means "no restriction". Existing packages and subscriptions behave exactly as now.

### 4.1 New table `plan_types` (package types)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | primary key |
| `name` | varchar(60) | unique, case-insensitive |
| `sort_order` | int | default 0 |
| `is_active` | bool | default true |
| `created_at`, `updated_at` | timestamptz | |

- Organization-wide.
- OWNER-only: create, rename, reorder, deactivate. No delete once used; deactivate instead.
- `plans.type_id` is a nullable foreign key. Packages without a type show «بدون نوع».

### 4.2 New columns on `plans`

| Column | Type | Meaning | Enforced at |
|---|---|---|---|
| `type_id` | uuid null | package type | — |
| `archived_at`, `archived_by_id` | timestamptz null, uuid null | archived (see decision D1) | list, sale |
| `show_in_app` | bool default false | listed in the members app (display only) | members app list |
| `sale_starts_on`, `sale_ends_on` | date null | sale window, in the selling branch's local date | sale |
| `max_sales` | int null | seat limit across all branches (see D3) | sale |
| `eligible_gender` | `Gender` null | MALE or FEMALE only | sale |
| `min_age`, `max_age` | smallint null | age in whole years on the sale date | sale |
| `first_subscription_only` | bool default false | only for a member with no previous subscription (see D4) | sale |
| `access_weekdays` | smallint[] null | ISO weekdays 1–7; null means every day | check-in |
| `access_from_minute`, `access_to_minute` | smallint null | daily entry window in branch-local minutes (0–1439) | check-in |
| `min_freeze_days` | smallint default 1 | minimum days per freeze request (see D2) | freeze, unfreeze |
| `guest_passes` | smallint default 0 | guest passes included | stored for the guest feature |

**CHECK constraints:**
- `sale_ends_on >= sale_starts_on`;
- `max_sales > 0`;
- `0 <= min_age <= max_age <= 120`;
- weekdays within 1–7 and not empty when set;
- both minutes set or both null, and `from <> to`. `from > to` means the window crosses midnight (D5);
- `1 <= min_freeze_days <= 365`;
- `0 <= guest_passes <= 100`;
- `archived_at` and `archived_by_id` both set or both null.

**Archived packages:** archiving also deactivates the package (a CHECK keeps an archived package inactive).

### 4.3 New snapshot columns on `subscriptions`

`access_weekdays`, `access_from_minute`, `access_to_minute`, `min_freeze_days`, `guest_passes_total`, all copied from the package at sale.

- **Existing subscriptions** get null (or 1 for the freeze minimum), so they keep today's unrestricted behaviour.
- **Editing a package later** never changes a subscription already sold, as the PKG-01 notice says.

### 4.4 Package highlights and included services

Master specification Part 13 (Training and Services) places the service catalog in a Training & Services domain: a service use connects member, branch, entitlement and, later, trainer, schedule and attendance. This design adds only the first slice of that domain, inside its own module (`src/services`), so bookings and trainers can attach to it later. Packages refer to services; they do not own them.

**Package highlights (display only).** New column `plans.highlights`, `varchar(80)[]`, at most 10 lines, default empty (for example «ساونا», «خزانة خاصة»).
- Shown on the package card, the preview, the printed price list and the members app.
- No rule or balance is attached to a highlight.

**Service catalog.** New table `services`:

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | primary key |
| `branch_id` | uuid null | null: organization-wide; set: this branch only (D7) |
| `name` | varchar(80) | unique, case-insensitive, per scope (organization, or each branch) |
| `duration_minutes` | smallint null | for later scheduling |
| `is_active` | bool | default true |
| `created_at`, `updated_at` | timestamptz | |

Managed by the OWNER (any scope) and by a BRANCH_MANAGER for their own branch's services (D7). Not a store product: it has no price, stock or sale of its own in this slice.

Scope rules, enforced by the server:
- an organization-wide package can include only organization-wide services, so a member never holds a balance that their branch cannot honour;
- a branch package can include organization-wide services and services of its own branch;
- a branch service is used only at its branch.

**Inclusions.** New table `plan_service_inclusions`:
- columns: `plan_id`, `service_id`, `quantity` smallint (1–999);
- primary key (`plan_id`, `service_id`), foreign keys with RESTRICT.

**Balances, snapshotted at sale.** New table `subscription_service_balances`:
- columns: `subscription_id`, `service_id`, `total` smallint, `used` smallint default 0;
- primary key (`subscription_id`, `service_id`);
- CHECK `0 <= used <= total`.
- Editing a package's inclusions never changes balances already sold.

**Uses, append-only.** New table `service_uses`:
- columns: `id`, `subscription_id`, `service_id`, `branch_id`, `used_at`, `recorded_by_id`, `note`, `idempotency_key`, `reversed_at`, `reversed_by_id`, `reversal_reason`;
- unique (`recorded_by_id`, `idempotency_key`);
- a trigger allows only the one-time reversal update and forbids delete.

**Rollback:** drop the new columns and the table. No data is rewritten.

**Backfill:** none.

## 5. Behaviour

### 5.1 Sale (`POST /subscriptions`)

Checked inside the existing sale transaction, in this order, with a 409 or 422 and a clear reason:
1. The package is active and not archived.
2. Today (selling branch's time zone) is inside the sale window.
3. Gender matches.
4. The member's age is inside the range. If an age limit is set and the birth date is missing, the sale is refused with «أدخل تاريخ ميلاد العضو».
5. First subscription only (D4).
6. The seat limit:
   - the transaction locks the package row (`SELECT … FOR UPDATE`) before counting, so two sales of the last seat cannot both succeed;
   - a PostgreSQL concurrency test proves it.

The register and point-of-sale package pickers show why a package cannot be sold to the chosen member, so the desk does not discover it only at checkout.

### 5.2 Check-in (`decideAccess`)

New denial reasons:
- `OUTSIDE_ALLOWED_DAYS`: «خارج أيام الدخول المسموحة لهذه الباقة»;
- `OUTSIDE_ALLOWED_HOURS`: «خارج أوقات الدخول المسموحة لهذه الباقة».

Rules:
- They are evaluated in the **branch time zone**, from the subscription snapshot.
- **A window that crosses midnight** (D5, for example 22:00–02:00) allows a local minute `m` when `m >= from` or `m < to`. The part after midnight belongs to the day the window **started**: at 01:00 on Tuesday, the weekday checked is Monday. Unit tests cover both edges, a daylight-saving shift in the branch zone, and a weekday list that includes or excludes the start day.
- A member with several subscriptions is allowed if **any** usable subscription allows the moment. A session is consumed only from the subscription that allowed entry.
- A denial is recorded like every other access decision.

### 5.3 Freeze minimum

- A freeze can start only if the remaining allowance is at least `min_freeze_days`.
- Ending a freeze earlier than the minimum: see D2.

### 5.4 Members app

The members app lists only packages that are active, not archived, `show_in_app`, inside their sale window, and with seats left. Display only; no purchase.

### 5.5 Per-package statistics (new read endpoint, no schema)

`GET /plans/stats?branchId=` (`plan.manage`, branch-scoped). For each package:
- subscriptions sold;
- active subscriptions now (status ACTIVE, end date not passed);
- active members;
- sessions remaining across active subscriptions;
- seats left.

Header numbers: archived, in app.

### 5.6a Using an included service

`POST /subscriptions/{id}/service-uses` (`{ serviceId, branchId, note? }`, Idempotency-Key, new permission `service.redeem`, D9). In one transaction:
1. The subscription is usable at that branch on that day (D8), using its access rules. A branch service is usable only at its branch.
2. The balance is decremented with a conditional update (`used < total`). Two desk clicks on the last unit cannot both succeed; a PostgreSQL concurrency test proves it.
3. The use is recorded, with the idempotency key stored in the same transaction, as for point-of-sale sales.
4. It is audited: `SERVICE_USED`.

**Reversal:** `POST /service-uses/{id}/reverse` (`{ reason }`), `service.reverse` (BRANCH_MANAGER, OWNER). Allowed once. It gives the unit back and is audited.

**Where staff see balances:**
- the member profile and the check-in result: «InBody: 1 من 2 متبقٍ»;
- a «تسجيل استخدام» action with the service list;
- the use history.

**No money moves.** Included services are part of the package price. Selling extra service sessions on their own is a later point-of-sale step and goes through the existing invoice path.

**After cancellation or upgrade:** unused units lapse; they have no cash value (D10).

### 5.6 Renewal

Renewal already works through `POST /subscriptions`. Additions:
- **«تجديد» shortcut:** on the member's subscription and in the expiring list. It opens the sale with the same package and the start date the day after the current end. It is a normal sale, with all rules above checked again.
- **Renewal reminders:** these need the notifications domain (NOT-001/002, open Draft PRs). Until it is merged, the existing expiring-subscriptions list serves the desk. Reminders are added on top of notifications later, not as a second messaging path.

### 5.7 Upgrade (money; separate approval, phase 3b)

Upgrading moves a member from active subscription A to a more expensive package B, effective today.

**Proposed accounting, through the existing invoices and ledger only:**
1. Credit A's unused value with a credit note:
   - basis: remaining days ÷ total days (or remaining sessions ÷ total for session packages), times A's sale price;
   - cents rounded down, in the member's favour never more than paid.
2. A is cancelled as «تمت الترقية».
3. B is sold at today's price.
4. The member pays the difference.

**Rules:**
- An upgrade is not allowed for a frozen subscription, or when the credit would exceed B's price (that would be a refund; downgrades are not offered).
- It is idempotent and audited.

The proration basis and rounding are owner decisions (D6), and the implementation waits for them.

## 6. Permissions

| Action | Permission |
|---|---|
| Package attributes | `plan.manage`; organization-wide packages OWNER-only, as today |
| Package types | OWNER |
| Archive | OWNER or the package's own branch manager with `plan.manage` |
| Statistics | `plan.manage`, branch-scoped |
| Service catalog | new `service.manage`: OWNER for every scope; BRANCH_MANAGER for their own branch's services (D7). Permission change, owner approval |
| Record a service use | new `service.redeem`: OWNER, BRANCH_MANAGER, RECEPTIONIST (D9). Permission change, owner approval |
| Reverse a use | new `service.reverse`: OWNER, BRANCH_MANAGER |

Sale rules apply to every seller. A manual override is not offered in this phase.

## 7. Delivery, one coherent PR each

| PR | Content | Approval |
|---|---|---|
| 2a | Migration (all columns above), types, archive, show in app, statistics endpoint, package form fields and cards | Migration approval + Neon backup before merge |
| 2b | Sale rules: window, seats with a row lock, gender, age, first subscription; package picker reasons | Sale-rule review |
| 2c | Check-in days and hours, freeze minimum | Access-rule review |
| 2d | Highlights, service catalog, inclusions, balances at sale, use and reversal, balances on profile and check-in | Migration + permissions approval |
| 3 | Manual discount cap and promotions | Money |
| 3b | Upgrade | Money |
| 4 | Per-package roles | Authorization |
| — | Renewal reminders | After notifications merge |

## 8. Owner decisions (2026-12-14)

| # | Question | Owner decision |
|---|---|---|
| D0 | Package attributes (A) or Membership Policies (B)? | **A**: typed package attributes. MEM-PKG-04 keeps cross-package rules; the stricter rule wins |
| D1 | Archive: final, or reversible? | **Reversible by the OWNER**, audited |
| D2 | Freeze ended before the minimum | **Counted as the minimum**, capped by the remaining allowance |
| D3 | Seats | **A cancelled subscription frees its seat**; the limit is a total across branches |
| D4 | "First subscription only" | **No previous non-cancelled subscription**, at any branch, ever |
| D5 | Entry hours crossing midnight | **Supported** (§5.2) |
| D6 | Upgrade credit | **Remaining days** (remaining sessions for session packages), cents rounded down. The member pays the difference. No upgrade of a frozen subscription; no downgrade or refund |
| D7 | Who manages the service catalog? | **OWNER and branch manager**: organization-wide services by the OWNER; branch services by that branch's manager (scope rules in §4.4) |
| D8 | When can an included service be used? | **Only while the subscription is active and not frozen**, inside its dates and access branches; balances end with the subscription |
| D9 | Who records a use, and who reverses it? | **Reception and branch manager record** (and the OWNER); **the manager reverses** (and the OWNER), once, with a reason |
| D10 | Unused units after cancellation or upgrade | **They lapse**: no cash value, not carried over |
