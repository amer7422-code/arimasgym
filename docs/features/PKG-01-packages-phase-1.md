# PKG-01: Packages («الباقات»), phase 1

**Base:** `main @ 4bd4a1a`.
**Scope:** interface only. No schema, migration, API, permission, money or subscription change.
**Replaces:** UI-MEM-02 «خطط الاشتراك والأسعار» (same API and `plan.manage` permission).

## Owner request (2026-12-14)

The owner asked to rename subscription plans to «الباقات» and supplied a full package-module specification (navigation, Bento dashboard, statistics, filters, package cards, a six-card form, types, archive, app visibility, discounts, services, trainers, role permissions, duplicate, audit).

The current system is one organization with several branches, not a multi-tenant SaaS (owner direction). The module stays single-organization.

## Owner decisions (2026-12-14)

| Topic | Decision | Phase |
|---|---|---|
| New package data | Package types (managed by the owner) and archive; show in the members app (display only until online payment exists); allowed entry weekdays (enforced at check-in, new subscriptions only); minimum freeze days per request and guest passes (count stored now, used when the guest feature exists) | 2 (migration, after review and approval) |
| Discounts | Maximum manual discount per package, enforced by the server at sale on top of `discount.apply`; automatic promotional discount with an end date in the branch time zone | 3 (money) |
| Role permissions per package | Enforced by the server in listing and sale; existing packages stay open to all roles as today | 4 (authorization) |
| Dark mode | Later, for the whole system, following the visual identity | Separate |
| Bundled services, eligible trainers, bookings and session statistics | Depend on the Classes & Training domain, which is not built yet. Online purchase depends on online payment | Later |

## Phase 1 (this change)

**Navigation:** a «الباقات» group with «قائمة الباقات» (`#/plans`) and «إضافة باقة» (`#/plans/new`), shown only with `plan.manage`. A direct link without the permission falls back to the dashboard. The list item is not called «الباقات» because the group heading button already carries that name.

**List («الباقات»):**
- Header with «إنشاء باقة», «طباعة قائمة الأسعار» and refresh.
- The price list prints the active packages at the branch sale price in a new window; text is escaped.
- Statistics:
  - total, active and inactive packages;
  - average branch sale price of active and inactive packages, in whole cents, rounded half up, counting only packages priced in the branch currency (the card says so).
- Search by name or price; status filter (all, active, inactive); ownership filter (all, branch, organization).
- Package cards: name, ownership and status badges, branch sale price (with the base price when different), duration, sessions, freeze limit and access scope.
- Card actions: an active switch (`PATCH /plans/{id}` with `isActive` only), preview (dialog with branch prices), edit and duplicate.
- Edit and the switch appear only to the OWNER or on the package's own branch, as before. **Hiding them is not authorization.** Verified on main: the server requires `plan.manage` (OWNER only today) but `createPlan` and `updatePlan` do not check the package's branch. The owner approved closing this on 2026-12-14 in a separate backend PR (server-side branch check for create, edit and branch prices); until it merges, only the OWNER holds `plan.manage`, so no other role can reach these routes.
- The switch keeps the card's branch sale price: the PATCH response has no branch context, so only `isActive` is taken from it.
- Clicking «قائمة الباقات» again returns to the list from the form and reloads it (branch prices may have been saved there); «إضافة باقة» opens the form.
- States: loading, load error with retry, empty, no match, and no branch selected. Late responses from a previous branch are ignored.

**Form (create, duplicate, edit), in cards:**
- Package details: name, ownership and access scope (organization-wide and multi-branch options for the OWNER only); status in edit.
- Features & limits: sessions (empty means unlimited) and maximum freeze days.
- Price & duration: base price, currency, and duration with quick chips: one month (30), 3 months (90), 6 months (180), one year (365).
- Edit shows the owner's rule: «تنطبق تعديلات الباقة على الاشتراكات الجديدة فقط. لا تتم إعادة كتابة سجلات الاشتراكات الحالية؛ ويظل السعر والأرصدة والجدول والاستخدام المحفوظ فيها دون تغيير.» This is already how subscriptions work: each keeps the price, sessions and freeze limit it was sold with.
- Fields the API does not change after creation (duration, sessions, access, currency) are shown read-only in edit, with a pointer to duplicate. Edit sends only name, price, freeze limit and status.
- Branch prices are set in the edit view (OWNER, organization-wide packages), as before. They are saved at once; removing one (`DELETE`, 204) clears it locally; cancelling the form reloads the list so cards show the new prices. Prices are checked before sending with the server's limit (up to 10 digits and 2 decimals, ASCII digits), with a message that names the expected format.
- Duplicate opens the create form filled from the package, with the name suffixed «- نسخة». A non-owner's copy belongs to their branch, so it takes the branch currency and the branch sale price when its currency matches; otherwise the price is left empty.
- The form moves focus to its heading when it opens; the print window is opened without a link back to the dashboard (`opener` cleared).

**Not in phase 1, so not shown (no dead buttons):** package types, archived packages, the in-app count, discounted packages, per-package usage statistics, guest passes, entry weekdays, services, trainers and role permissions.

Per-package statistics (subscriptions, active members) need a read endpoint; they come with phase 2.

**Design choices:**
- Cards on every screen size, following the requested Bento layout. A desktop table view can be added if wanted.
- The old screen's `secondary-button` class had no style; the shared store button style is used instead.

## Tests

Evidence is the CI run on each head, recorded on PR #184.

- `frontend/src/features/packages/PackagesPage.test.tsx`, 13 tests (CI run 49379753563 on `8113a4a`: frontend 63 passed). The API mock mirrors the server: PATCH returns no `priceAtBranch`, and branch-price DELETE returns 204 (null). Added after review:
  - the switch keeps the branch sale price on the card and in the average (added to the existing switch test);
  - removing a branch price reports success with no error;
  - a price the server would refuse (Arabic digits) is rejected before any request;
  - «قائمة الباقات» returns to the list from the edit form and reloads it;
  - a non-owner's duplicate of a foreign-currency package uses the branch currency.
- Earlier tests:
  - average price in cents and rounding;
  - the printable list escapes names;
  - statistics and filters;
  - the switch sends `isActive` only;
  - no edit or switch for a non-owner on organization packages;
  - edit notice, read-only fields and the PATCH body;
  - duplicate with duration chips and the POST body;
  - create from the navigation and cancel;
  - preview with branch prices.
- `test/ui/admin-v2.spec.cjs`, updated tests:
  - owner flow: list, edit with branch prices and notice, create from «إضافة باقة» with a chip;
  - role navigation for every role, including «إضافة باقة»;
  - direct `#/plans` and `#/plans/new` without permission;
  - late branch response;
  - retry and empty states;
  - responsive widths and English.

## Screenshots (mocked data)

![Packages, desktop](assets/PKG-01-packages-phase-1/packages-desktop.png)
![Packages, mobile](assets/PKG-01-packages-phase-1/packages-mobile.png)
![Create package, desktop](assets/PKG-01-packages-phase-1/package-form-desktop.png)
![Create package, mobile](assets/PKG-01-packages-phase-1/package-form-mobile.png)
