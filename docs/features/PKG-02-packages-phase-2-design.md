# PKG-02: Packages phase 2 and added features — design for review

**Status:** owner decisions D0–D13 recorded (2026-12-14, §8); D6 (upgrade) withdrawn and moved to its own design (PKG-03). Revised after two independent reviews (§9). **Nothing here is approved for implementation yet.** Each migration, the sale rules, the access rules and the new permissions need their own approval.
**Base:** `main @ 4bd4a1a`.
**Driver:** Claude.
**Reviewer:** ChatGPT.
**Builds on:** PKG-01, the packages screen (PR #184), and SEC-PLAN-01, server-side branch checks for packages (PR #187).

## 1. Owner request and decisions so far (2026-12-14)

**Phase 2 data, approved in principle:**
- package types (managed by the owner) and archive;
- show in the members app (display only);
- allowed entry days and hours (new subscriptions only);
- minimum freeze days per request;
- guest passes (stored now, used when the guest feature exists);
- per-package statistics.

**Added features requested:**
- a sale window and limited seats;
- renewal;
- member conditions: gender, age, first subscription only;
- package highlights, and services included in a package with balances the desk can redeem («ضيف مميزات الخدمة»).

**Upgrade is deferred (owner decision, 2026-12-14).** Upgrading is a money operation and gets its own design, PKG-03 (§5.7). It is not built as "cancel and sell again".

**Already decided for later phases:**
- phase 3: a maximum manual discount per package, and an automatic promotional discount with an end date;
- phase 4: per-package roles, enforced by the server.

**Out of scope:**
- dark mode (later, for the whole system);
- trainers, bookings and session scheduling (Classes & Training domain). Included services are the first slice of that domain (§4.4);
- online purchase (needs online payment).

## 2. Verified baseline (main @ 4bd4a1a)

- **Packages** are `plans` (name, duration, sessions, price, currency, branch ownership, access scope, allowed branches, `maxFreezeDays`, `isActive`) with branch prices. Changes are audited.
- **Permission:** `plan.manage` is held by the **OWNER role only** (`src/common/permissions.ts`; `docs/RBAC-PERMISSION-MATRIX.md`). On main, `createPlan` and `updatePlan` check no branch; SEC-PLAN-01 (PR #187) adds the server-side rules: organization-wide packages and multi-branch access are OWNER-only, anyone else manages only their own branch's packages. This design relies on those rules and **does not give `plan.manage` to any other role.** Giving it to managers is a separate permission decision (SEC-RBAC-01).
- **A sale** (`POST /subscriptions`) snapshots list price, sale price, currency, access, allowed branches, sessions and `maxFreezeDays` on the subscription.
- **Renewal** already exists: one `POST /subscriptions` call handles first sale and renewal. Without a start date, the new subscription starts the day after the latest one.
- **Subscription writes are serialized per member:** sale, freeze, unfreeze and cancel first lock the member row (`lockMember` in `subscriptions.service.ts`); check-in takes the same row lock (`SELECT … FROM "members" … FOR UPDATE` in `attendance.service.ts`).
- **Check-in:** `attendance/decide.ts` (`decideAccess`) applies member-level door rules and calls `evaluateEntitlement` (`src/entitlements/evaluate.ts`). That function filters subscriptions in a fixed order — valid today, not frozen, covers the branch, sessions left — and the first step that leaves none gives the denial reason. Its comment reserves it for new actions such as services. It receives only the local date (`today`), not the time.
- **Check-in loads** subscriptions with `endDate >= today` (local date) and not cancelled.
- **Branch opening hours** (F-52, `src/org/branch-schedule.ts`) use weekdays 0 = Sunday … 6 = Saturday and minutes 0–1440 within one day; a period that crosses midnight is stored as two intervals. `localClock(timeZone)` gives the branch-local date, weekday and minute.
- **Freeze** is open-ended: unfreeze credits the frozen days (`daysBetween`) to the end date, capped by the remaining allowance. Unfreezing the same day credits 0 days.
- **Members** have optional `gender` (MALE/FEMALE) and `birthDate`.
- **Unique names:** `plans_branch_id_name_key` is a plain unique index, so two organization-wide plans (branch null) can share a name. Noted; not changed here.
- **Not on main yet:** notifications (NOT-001/002 are open Draft PRs), the guest feature, online payment.
- **MEM-PKG-04 Membership Policy** is on main and owner-approved (2026-12-13). It owns cross-package eligibility and restrictions, forbids retroactive changes to sold subscriptions, and keeps unresolved options optional and off.

## 3. Package attributes vs. Membership Policy

**Owner decision D0 (2026-12-14): typed package attributes.**
- Each package carries a small, typed set of conditions: sale window, seats, gender, age range, first subscription only, entry windows, minimum freeze.
- They are snapshotted on the subscription where they matter after the sale, and enforced by the server at sale and at check-in.
- MEM-PKG-04 keeps cross-package rules. When its evaluation exists, both must allow an action ("stricter wins"); the exact precedence still needs approval under MEM-PKG-04 Slice 3.
- The single map is recorded in the MEM-PKG-04 spec, §6.1 (added in this PR).

## 4. Data design

Two migrations, each in its own PR (§7): **2a** for package and subscription columns and types, **2d** for services. Every new column defaults to today's behaviour (null or false means "no restriction"); existing packages and subscriptions behave exactly as now.

### 4.1 New table `plan_types` (package types)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | primary key |
| `name` | varchar(60) | unique case-insensitive: `CREATE UNIQUE INDEX … ON plan_types (lower(name))` (raw SQL) |
| `sort_order` | int | default 0 |
| `is_active` | bool | default true |
| `created_at`, `updated_at` | timestamptz | |

- Organization-wide; OWNER-only: create, rename, reorder, deactivate. No delete once used; deactivate instead.
- `plans.type_id` is a nullable foreign key (restrict). Packages without a type show «بدون نوع».

### 4.2 New columns on `plans`

| Column | Type | Meaning | Enforced at |
|---|---|---|---|
| `type_id` | uuid null | package type | — |
| `archived_at`, `archived_by_id` | timestamptz null, uuid null | archived (D1) | list, sale |
| `show_in_app` | bool default false | listed in the members app (display only) | members app list |
| `sale_starts_on`, `sale_ends_on` | date null | sale window, in the selling branch's local date | sale |
| `max_sales` | int null | seat limit across all branches (D3) | sale |
| `eligible_gender` | `Gender` null | MALE or FEMALE only | sale |
| `min_age`, `max_age` | smallint null | age in whole years on the subscription start date (§5.1) | sale |
| `first_subscription_only` | bool default false | D4 | sale |
| `access_windows` | jsonb null | entry windows; null means any time the subscription is valid (§5.2) | check-in |
| `min_freeze_days` | smallint null | minimum days counted per freeze; null means no minimum (D2) | unfreeze |
| `freeze_minimum_extends` | `FreezeMinimumExtension` default `ACTUAL_DAYS` | what an early unfreeze adds to the end date (D12): `ACTUAL_DAYS` or `MINIMUM` | unfreeze |
| `guest_passes` | smallint default 0 | guest passes included | stored for the guest feature |
| `highlights` | varchar(80)[] default '{}' | display lines (§4.4) | — |

**`access_windows` format:** an array of `{ weekday, openMinute, closeMinute }`, the same convention as branch opening hours: weekday 0 = Sunday … 6 = Saturday, `0 <= openMinute < closeMinute <= 1440`, no overlaps on one day. Validated on write by `parseTime` (bounds) and `validateWeek` (weekday and overlaps). A window that crosses midnight (D5, D11; for example Monday 22:00–02:00) is stored as two intervals: Monday 22:00–24:00 and Tuesday 00:00–02:00. The form accepts "22:00–02:00" and splits it; for display, an interval ending at 24:00 and one starting at 00:00 on the next day are shown joined again, which means the same thing. A stored value that fails validation is treated as "no window allows entry" (fail closed, MEM-PKG-04 §8.5) and logged.

**CHECK constraints:**
- `sale_ends_on >= sale_starts_on`;
- `max_sales > 0`;
- `0 <= min_age <= max_age <= 120`;
- `1 <= min_freeze_days <= max_freeze_days` (on plans and on subscriptions), so a package can always be frozen;
- `0 <= guest_passes <= 100`;
- `cardinality(highlights) <= 10`;
- `archived_at` and `archived_by_id` both set or both null; an archived package is inactive.

### 4.3 New snapshot columns on `subscriptions`

`access_windows` (jsonb null), `min_freeze_days` (smallint **null**), `freeze_minimum_extends` (default `ACTUAL_DAYS`), `guest_passes_total` (smallint default 0), copied from the package at sale.

- **Existing subscriptions get null, `ACTUAL_DAYS` and 0**, so they keep today's behaviour exactly: no entry windows, no freeze minimum (an unfreeze on the same day still credits 0 days). No backfill.
- **Index:** 2a adds an index on `subscriptions(plan_id)` if none exists, for the seat count and the statistics.
- **Editing a package later** never changes a subscription already sold, as the PKG-01 notice says.

### 4.4 Package highlights and included services

Master specification Part 13 places services in a Training & Services domain. This design adds only its first slice, in its own module (`src/services`). Packages refer to services; they do not own them.

**Highlights (display only):** `plans.highlights`, at most 10 lines of 80 characters (for example «ساونا», «خزانة خاصة»). Shown on the card, the preview, the printed price list and the members app. No rule or balance.

**Service catalog — `services`:**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | primary key |
| `branch_id` | uuid null | null: organization-wide; set: this branch only (D7). Foreign key, restrict |
| `name` | varchar(80) | unique case-insensitive per scope: `CREATE UNIQUE INDEX … ON services (branch_id, lower(name)) NULLS NOT DISTINCT` (raw SQL), so two organization-wide services cannot share a name |
| `duration_minutes` | smallint null | for later scheduling |
| `is_active` | bool | default true |
| `created_at`, `updated_at` | timestamptz | |

Not a store product: no price, stock or sale of its own in this slice. A later paid service sale would use the existing invoice path (`InvoiceLineKind.SERVICE`), not this table.

**Scope rules, enforced in the service layer:**
- organization-wide services (`branch_id` null): created and changed by the OWNER only — an explicit check, because route-level branch scope does not cover null;
- branch services: the OWNER, or a holder of `service.manage` whose scope includes that branch;
- an organization-wide package can include only organization-wide services, so a member never holds a balance their branch cannot honour;
- a branch package can include organization-wide services and its own branch's services;
- a branch service is used only at its branch.

**Deactivating a service** (`is_active = false`):
- is refused while any active package includes it (409 listing those packages); remove it from the packages first. So a sale never snapshots a balance for an inactive service;
- stops the service being added to packages, and so to new sales;
- **does not cancel or block balances already sold.** A member keeps using their saved balance of an inactive service until the subscription ends, under the same rules as any other balance (§5.6a). The member paid for it; D10 covers only cancellation.

**Inclusions — `plan_service_inclusions`:** `plan_id`, `service_id`, `quantity` smallint (1–999); primary key (`plan_id`, `service_id`); foreign keys restrict.

**Balances, snapshotted at sale — `subscription_service_balances`:** `subscription_id`, `service_id`, `total` smallint, `used` smallint default 0; primary key (`subscription_id`, `service_id`); CHECK `0 <= used <= total`. Editing a package's inclusions never changes balances already sold.

**Uses, append-only — `service_uses`:** `id`, `subscription_id`, `service_id`, `branch_id`, `used_at`, `recorded_by_id`, `note`, `idempotency_key`, `reversed_at`, `reversed_by_id`, `reversal_reason`; unique (`recorded_by_id`, `idempotency_key`). A trigger allows only the one-time reversal update and forbids delete.

### 4.5 Migration, rollback and backup

- **2a** adds `plan_types`, the `plans` and `subscriptions` columns, the `FreezeMinimumExtension` enum, the CHECK constraints, the index, and one new `AccessReason` value (§5.2). **2d** adds the four service tables, the indexes, the append-only trigger and its function.
- **Rollback 2d:** drop the trigger and its function, then the four tables.
- **Rollback 2a:** drop the CHECK constraints, the index, the new columns, the enum and `plan_types`. The new `AccessReason` value cannot be dropped easily in PostgreSQL; it stays unused, and the previous code never writes it.
- No data is rewritten and there is no backfill.
- **Before each production migration:** owner approval, a rehearsal on a Neon branch copied from production, and a Neon backup taken just before the production migration runs (AGENTS.md §8). `NULLS NOT DISTINCT` needs PostgreSQL 15 or later; the rehearsal confirms the production version.
- Updated in the same PR as the new access reason: the text map (`REASON_TEXT`), the outbox consumers of access events, and `docs/openapi.json`.

## 5. Behaviour

### 5.1 Sale (`POST /subscriptions`)

Checked inside the existing sale transaction, after `lockMember`, in this order, with a 409 or 422 and a clear reason:
1. The package is active and not archived.
2. Today (selling branch's local date) is inside the sale window.
3. **Gender:** if set and the member has no gender on file, the sale is refused with «أدخل جنس العضو»; otherwise it must match.
4. **Age:** whole calendar years on the **subscription start date**, checked after the sale has worked out the start date (when none is given, the day after the latest subscription). A 29 February birthday counts on 28 February in other years. If a limit is set and the birth date is missing: «أدخل تاريخ ميلاد العضو».
5. **First subscription only (D4):** the member has no previous subscription that is not cancelled, at any branch. A member whose only subscriptions were cancelled qualifies again, as the owner decided. Such a package therefore **cannot be renewed with itself**; the renewal shortcut says so.
6. **Seats (D3):** only when `max_sales` is set, the transaction locks the package row (`SELECT … FOR UPDATE`), **reads `max_sales` again from the locked row**, then counts its subscriptions that are not cancelled. Every sale, including a renewal, takes a seat; a cancellation frees it. Lowering `max_sales` below the number sold is allowed and stops further sales. A PostgreSQL concurrency test proves two sales of the last seat cannot both succeed.

The register and point-of-sale package pickers show why a package cannot be sold to the chosen member before checkout.

### 5.2 Check-in

**Context:** `EntitlementContext` gains `weekday` and `minute`, taken from `localClock(branch.timezone)` at the same instant as `today`. Everything is branch-local wall-clock time. Africa/Cairo has daylight saving again (since 2023, changing at midnight), so the clock comes from the time zone database, never from a fixed offset.

**Which day counts (owner decision D11):** the local date and weekday **of the moment of entry**. The part of a window after midnight belongs to the next day: at 01:00 on Tuesday, the subscription must be valid on Tuesday, and the Tuesday interval must allow 01:00. So on the last day of a subscription, a Monday 22:00–02:00 window ends at midnight. The subscription query (`endDate >= today`) and the date check stay as they are, with no special case.

**Order in `evaluateEntitlement`:** valid today → not frozen → covers the branch → **allowed now (new)** → sessions left. The first step that leaves no subscription gives the reason, as today. The new step has one reason, `OUTSIDE_ALLOWED_TIME` «خارج أيام أو أوقات الدخول المسموحة لهذه الباقة», and the check-in result shows the package's entry schedule. One reason is used instead of separate "days" and "hours" reasons, because a window that continues after midnight makes the next day look like an allowed day and the desk would get a misleading message.

A subscription with `access_windows` null passes the new step. A member with several subscriptions is allowed if any one passes; a session is consumed only from the subscription chosen (ending soonest, as today). Branch opening hours stay a separate door rule. A denial is recorded like every other access decision.

**Tests:** a split window on both sides of midnight; a subscription ending on the day the window starts (entry refused after midnight); the days around a daylight-saving change in Africa/Cairo; a malformed stored value (refused); the reason when several subscriptions fail at different steps.

### 5.3 Freeze minimum (D2, D12)

- `min_freeze_days` null: today's behaviour, unchanged.
- Set: a freeze can start whenever any allowance remains, as today, even if less than the minimum.
- **Unfreeze:** `counted = min(max(actual frozen days, minimum), remaining allowance)` is added to `frozenDaysUsed` (D2).
- **End date (D12, chosen per package):**
  - `ACTUAL_DAYS` (default): the end date moves by the actual frozen days, capped by the remaining allowance, as today. No free days.
  - `MINIMUM`: the end date moves by `counted`, the same number taken from the allowance.
- Example, minimum 7, unfreeze after 1 day, 10 days left: `ACTUAL_DAYS` takes 7 from the allowance and extends by 1; `MINIMUM` takes 7 and extends by 7.
- The package form explains both choices in one line each.

### 5.4 Members app

Lists only packages that are active, not archived, `show_in_app`, inside their sale window, and with seats left. Display only; no purchase.

### 5.5 Per-package statistics (read endpoint, no schema)

`GET /plans/stats?branchId=`: `plan.manage`, branch-scoped. Supports selected-branch or all-accessible-branches scope and branch-local reporting periods. Per package: subscriptions sold, active subscriptions now, active members, sessions remaining, seats left. Organization-wide seat capacity is withheld unless the caller has all-branch scope. Header numbers: total, active/inactive, archived, in app and average branch price. Counts only; no member names.

### 5.6 Renewal

Renewal already works through `POST /subscriptions`.
- **«تجديد» shortcut** on the member's subscription and in the expiring list: opens the sale with the same package and a start date the day after the current end. It is a normal sale; every rule in §5.1 is checked again (so "first subscription only" packages are refused, with the reason shown).
- **Renewal reminders** need notifications (NOT-001/002, open Draft PRs). Until they merge, the expiring list serves the desk; reminders are added on top of notifications later, not as a second messaging path.

### 5.6a Using an included service

`POST /subscriptions/{id}/service-uses` (`{ serviceId, branchId, note? }`, Idempotency-Key, `service.redeem`, D9). One transaction:
1. **`lockMember` first**, then re-read the subscription. Because cancel, freeze and unfreeze take the same lock, a use cannot slip past a concurrent cancel or freeze.
2. **Decision through `evaluateEntitlement`** with a new action `USE_SERVICE`, so every screen gets the same answer. It applies exactly D8 and D13: valid today, not frozen, covers the branch, **entry sessions left** (for a package with sessions), and the service belongs to the subscription and is usable at that branch. **Not applied** (owner decision D13): entry windows, the member's outstanding balance, and branch opening hours. **The service's `is_active` is not checked here** (§4.4): an inactive service's saved balance stays usable. Sessions are not consumed.
3. **Balance:** conditional update `used = used + 1 WHERE used < total`; no row updated means "no balance left".
4. Record the use with its idempotency key in the same transaction, as point-of-sale sales do. Audit `SERVICE_USED`.

A PostgreSQL concurrency test covers two uses of the last unit, and a use racing a cancel and a freeze.

**Acceptance tests for inactive services:**
- a service included in an active package cannot be deactivated (409);
- after it is removed from every active package and deactivated, a new sale of those packages creates no balance for it, and it cannot be added to a package;
- a member who bought it earlier still records a use of the saved balance (201), the balance goes down, and the use is audited;
- after the subscription ends or is cancelled, that balance can no longer be used (D8, D10).

**Reversal:** `POST /service-uses/{id}/reverse` (`{ reason }`, `service.reverse`). Takes `lockMember`, gives the unit back once, audits `SERVICE_USE_REVERSED`. A second reversal returns 409. **Branch scope:** the use's branch decides (`assertBranch(use.branch_id)`).

**Where staff see balances:** the member profile and the check-in result («InBody: 1 من 2 متبقٍ»), a «تسجيل استخدام» action, and the use history.

**No money moves.** Included services are part of the package price. After cancellation, unused units lapse with no cash value (D10).

### 5.7 Upgrade — deferred to PKG-03 (owner decision, 2026-12-14)

Upgrading needs its own design, reviewed and approved before any code. It must define at least:
- how the remaining value is measured (days, sessions, both), from the invoice line total minus credits already given, not the list price;
- the amount credited or carried to the new package;
- decimal precision and rounding, with `Decimal`, never floating point;
- protection against a double credit (the current `cancel()` credits the whole remaining line through `invoices.creditSubscription`, so an upgrade cannot reuse it);
- unpaid or partly paid subscriptions, different currencies, legacy subscriptions with no invoice line;
- frozen subscriptions and a concurrent cancel or freeze (`lockMember`);
- the journal entries through `LedgerService`, and the audit trail.

## 6. Permissions

| Action | Permission |
|---|---|
| Package attributes, archive, statistics | `plan.manage` with the SEC-PLAN-01 rules (organization-wide packages OWNER-only; others only their own branch's). Held by the OWNER only today; not widened here |
| Package types | OWNER |
| Service catalog | new `service.manage`: OWNER for every scope; BRANCH_MANAGER for their own branch's services (D7) |
| Record a service use | new `service.redeem`: OWNER, BRANCH_MANAGER, RECEPTIONIST (D9) |
| Reverse a use | new `service.reverse`: OWNER, BRANCH_MANAGER; scope is the use's branch |

The three new permissions need the owner's approval with PR 2d. Sale rules apply to every seller; no manual override in this phase.

## 7. Delivery, one coherent PR each

**Dependencies:** PKG-01 (#184) and SEC-PLAN-01 (#187) merge before 2a.

**A field appears in the form only in the PR that copies it at sale and enforces it**, so no package can be set up with a rule that is not yet enforced, and no subscription is sold with a missing snapshot.

| PR | Content | Approval |
|---|---|---|
| 2a | Migration 2a (all columns, defaults keep today's behaviour); types, archive, show in app, statistics; form fields for these only | Migration approval; rehearsal and Neon backup before the production migration |
| 2b | Sale-rule fields in the form, their enforcement (§5.1), package picker reasons | Sale-rule review |
| 2c | Entry-window and freeze-minimum fields, their snapshot at sale and enforcement (§5.2, §5.3) | Access-rule review |
| 2d | Migration 2d; highlights, services, inclusions, balances, use and reversal | Migration and permission approval |
| 3 | Manual discount cap and promotions | Money |
| 4 | Per-package roles | Authorization |
| PKG-03 | Upgrade, separate design first (§5.7) | Money |
| — | Renewal reminders | After notifications merge |

## 8. Owner decisions (2026-12-14)

| # | Question | Owner decision |
|---|---|---|
| D0 | Package attributes (A) or Membership Policies (B)? | **A**: typed package attributes. MEM-PKG-04 keeps cross-package rules; the stricter rule wins (MEM-PKG-04 §6.1) |
| D1 | Archive: final, or reversible? | **Reversible by the OWNER**, audited |
| D2 | Freeze ended before the minimum | **Counted as the minimum**, capped by the remaining allowance |
| D3 | Seats | **A cancelled subscription frees its seat**; the limit is a total across branches |
| D4 | "First subscription only" | **No previous non-cancelled subscription**, at any branch, ever |
| D5 | Entry hours crossing midnight | **Supported** |
| D6 | Upgrade credit | **Withdrawn**: upgrade deferred to PKG-03 (owner decision, 2026-12-14) |
| D7 | Who manages the service catalog? | **OWNER and branch manager**: organization-wide services by the OWNER; branch services by that branch's manager |
| D8 | When can an included service be used? | **Only while the subscription is active and not frozen**, inside its dates and access branches |
| D9 | Who records a use, and who reverses it? | **Reception and branch manager record** (and the OWNER); **the manager reverses** (and the OWNER), once, with a reason |
| D10 | Unused units after cancellation | **They lapse**: no cash value, not carried over |
| D11 | The part of a window after midnight belongs to which day? | **The next day** (at 01:00 Tuesday, Tuesday counts; on the subscription's last day the window ends at midnight) |
| D12 | What an early unfreeze adds to the end date | **Configurable per package**: actual frozen days (default) or the full minimum |
| D13 | What blocks using an included service, beyond D8 | **Only exhausted entry sessions.** Entry windows, outstanding balance and branch hours do not block |

## 9. Changes after the independent reviews (2026-12-14)

**ChatGPT review (head 9c1c0d4):** inactive services and saved balances were not settled. §4.4 and §5.6a now state that deactivation blocks new sales and packages but never saved balances, with acceptance tests (§5.6a).

**Second review (head dea9d94):**

| Finding | Change |
|---|---|
| S-A interpretation mixed into decisions | Decision rows now hold the owner's words only; D11 asked and answered; one reason `OUTSIDE_ALLOWED_TIME` (§5.2, §8) |
| S-B freeze minimum | No start rule; D12 per-package end-date choice; CHECK `min <= max_freeze_days` (§4.2, §5.3) |
| S-C service use rules | D13: D8 plus sessions left; nothing else (§5.6a) |
| S-D inactive services at sale | Deactivation refused while an active package includes the service (§4.4) |
| S-E fields before enforcement | Each field ships with its enforcement; dependency on #184 and #187 (§7) |
| N2–N8 | Validation and fail-closed for `access_windows`; `docs/openapi.json`; `subscriptions(plan_id)` index; `max_sales` re-read after the lock; age after the start date is worked out; joined display of split windows; test list clarified |

**First review (head 2674ad3):**

| Finding | Change |
|---|---|
| B1 `plan.manage` baseline | §2 corrected (OWNER only; branch checks from SEC-PLAN-01, PR #187); §6 does not widen it |
| B2 midnight vs. subscription query | Windows stored as same-day intervals (branch-hours convention); the day of the moment counts; context gains weekday and minute (§4.2, §5.2) |
| B3 service use vs. cancel/freeze | `lockMember` first and re-read, for use and reversal (§5.6a) |
| S1 freeze minimum default | Nullable on plans and subscriptions; D2 applied to allowance and end date (§4.3, §5.3) |
| S2 upgrade double credit | Upgrade removed; PKG-03 requirements listed (§5.7) |
| S3 weekday convention, time zone, reason order | 0–6 and split intervals; time zone database; funnel order (§5.2) |
| S4 service action | `USE_SERVICE` in `evaluateEntitlement`; door rules and inactive services stated (§4.4, §5.6a) |
| S5 null-branch unique names | Raw-SQL indexes with `lower(name)` and `NULLS NOT DISTINCT` (§4.1, §4.4) |
| S6 migration and rollback | Two migrations, full rollback lists, rehearsal and backup before production, reason text and consumers (§4.5) |
| S7 eligibility edge cases | Missing gender, age date, 29 February, D4 after cancellation, renewal, seats (§5.1, §5.6) |
| S8 MEM-PKG-04 map | MEM-PKG-04 spec §6.1 added in this PR |
| S9 service scope | OWNER check for organization services; reversal by the use's branch; deactivation (§4.4, §5.6a) |
| Nits | D0–D10 in the status line; `decideAccess` location; PKG-01 is PR #184; second reversal 409; `InvoiceLineKind.SERVICE` (§4.4) |
