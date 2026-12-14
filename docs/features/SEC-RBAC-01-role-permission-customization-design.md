# SEC-RBAC-01: Role permission customization — design for review

**Status:** owner decisions recorded (2026-12-14). Awaiting independent security review. **Not approved for implementation.** This changes authorization for the whole system; the migration and the change itself each need explicit owner approval.
**Base:** `main @ 4bd4a1a`.
**Driver:** Claude.
**Reviewer:** ChatGPT.
**Supersedes, once approved and merged:** architecture decision A-5 / R-3 ("fixed permissions in code, no custom roles") in `docs/ARCHITECTURE.md`, `docs/RBAC-PERMISSION-MATRIX.md`, `docs/API-CONTRACT-CATALOG.md` and `src/common/permissions.ts`. MAIN-RECONCILIATION recorded this as a "later dynamic roles decision"; this is that decision.

## 1. Owner request and decisions (2026-12-14)

The owner asked: «كل المميزات قابلة للتخصيص في الأدوار (الصلاحيات)».

| # | Question | Owner decision |
|---|---|---|
| R1 | Scope | **Switch each permission on or off for the existing roles** (OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER, KIOSK). Extended by R5 |
| R2 | Per branch? | **Yes**: a role's permissions can differ per branch |
| R3 | Permissions reserved for the OWNER? | **No: every permission can be granted** |
| R4 | Finer permissions for new features? | **Yes, one permission per action**, with defaults equal to today's behaviour |
| S1 | OWNER lock-out protection (§3) | **Approved (2026-12-14):** the OWNER role always holds every permission |
| R5 | Custom roles? | **Yes (2026-12-14):** create, clone and delete roles, after the owner's reference screens. This extends R1: the six system roles stay, and custom roles are added (§4.3) |

## 2. Verified baseline

- Permission codes and the role-to-permission map are constants in `src/common/permissions.ts`; there are 34 codes today.
- The guard reads the user's assignments (role + branch, or role + all branches) from the database **on every request** and resolves permissions per assignment (`resolveStaffContext`). Nothing is cached in the access token, so a change applies on the next request with no sign-out.
- Branch scope is checked separately (`scopeForPermissions`, `canAccessBranch`); the server is authoritative and the UI only hides what the user may not open.
- `OWNER_ONLY_ROLES` limits who may assign OWNER, BRANCH_MANAGER and ACCOUNTANT (`src/org/org.service.ts`).

## 3. Security implications of R3 (stated for the owner and the reviewer)

1. **Privilege escalation.** Whoever holds the new `role.manage` permission can grant their own role any permission, including `branch.manage`, `staff.manage` and the ability to assign OWNER. Granting `role.manage` is in effect granting control of the system.
2. **Owner lock-out.** If the OWNER role itself could lose `role.manage` or `staff.manage`, a wrong change could leave nobody able to undo it except by editing the database.

**S1, approved by the owner on 2026-12-14 (it does not reserve any permission):** the **OWNER role always holds every permission**, so it cannot be locked out; every other role can be given anything. Called **S1** below.

**Further controls proposed, none of which restricts what can be granted:**
- every change is audited with before and after values;
- granting `role.manage`, `staff.manage` or `branch.manage` to a non-OWNER role needs a typed confirmation in the screen;
- a «إعادة إلى الافتراضي» (reset to default) action exists per role.

## 4. Data design (one additive migration, after approval)

### `role_permission_settings`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `role` | `StaffRole` | |
| `branch_id` | uuid null | null: organization-wide setting; set: override for that branch |
| `permission` | varchar(64) | validated against the code catalog |
| `granted` | bool | |
| `updated_by_id` | uuid | |
| `updated_at` | timestamptz | |

Unique (`role`, `branch_id`, `permission`), using `NULLS NOT DISTINCT`.

### `role_permission_changes` (append-only by trigger)

Columns: `role`, `branch_id`, `permission`, `before` (granted / not set), `after`, `changed_by_id`, `changed_at`, `reason`.

**No row means "use the default".** The defaults stay in code (today's matrix). So an empty table is exactly today's behaviour, and the migration changes nothing until the owner edits a setting.

**Rollback:** drop both tables; behaviour returns to the code defaults.

### 4.3 Custom roles (R5)

**`custom_roles`**

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `name` | varchar(60) | unique among roles that are not deleted; Arabic |
| `description` | varchar(200) null | |
| `base_role` | `StaffRole` | BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT or TRAINER. Not OWNER (S1 keeps OWNER as the one full role) and not KIOSK (a device role) |
| `created_by_id`, `created_at`, `updated_at` | | |
| `deleted_at`, `deleted_by_id` | null | soft delete, so history and audit keep the name |

**Why a base role.** Some code checks the role itself, not a permission (six files use `StaffRole`: for example the trainer's own clients and the kiosk). A custom role behaves like its base role in those checks and differs only in permissions. The base role cannot be changed after creation.

**`staff_assignments`:** a new nullable column `custom_role_id` (foreign key, restrict). When it is set, `role` holds the custom role's base role, so existing role checks keep working. Additive; existing rows are untouched.

**Settings for custom roles.** `role_permission_settings` and `role_permission_changes` get a nullable `custom_role_id`; each row has exactly one of `role` or `custom_role_id` (check constraint). The unique key becomes (`role`, `custom_role_id`, `branch_id`, `permission`) with `NULLS NOT DISTINCT`.

**A custom role has no code defaults.** On creation it is filled from the role chosen in «ابدأ من» (a system role's effective permissions, or another custom role's), written as one organization row per permission. A permission with no row is not granted. Branch overrides work as for system roles.

**Lifecycle:**
- **Create**: name, description, base role, «ابدأ من».
- **Clone**: a new role with the same base role and a copy of all its rows, organization and branch.
- **Rename / describe**: allowed; audited.
- **Delete**: only when no staff assignment uses it; otherwise the screen lists who holds it. Soft delete.
- System roles show «النظام»; they cannot be renamed or deleted. Their permissions can be changed (R1), except OWNER (S1).

**Assigning a custom role.** The assigner needs the same permission as for its base role (`staff.assign.manager` for a BRANCH_MANAGER base, `staff.assign.accountant` for ACCOUNTANT, `staff.manage` for RECEPTIONIST and TRAINER). If the custom role holds `role.manage`, `staff.manage`, `branch.manage` or any `staff.assign.*`, the assigner also needs `role.manage`. This stops a manager from creating a role stronger than their own and giving it to someone.

**Limit kept from today:** one assignment per user, branch and base role (the existing unique key). A user cannot hold two custom roles with the same base role in the same branch.

## 5. Resolution (server)

For an assignment of role `R` acting in branch `B`:

```
effective(R, B, p) =
  OWNER and S1            → granted
  branch row (R, B, p)    → its value, else
  organization row (R, p) → its value, else
  system role: code default (R, p)
  custom role: not granted
```

Here `R` is the assignment's custom role when `custom_role_id` is set, otherwise its system role.

- **An assignment at one branch** (`branchId = B`): permissions are `effective(R, B, ·)`.
- **An assignment at all branches** (`branchId = null`, for example an organization-wide accountant): permissions are evaluated per branch.
  - `scopeForPermissions(required)` returns "all branches" only when the permissions hold in every branch.
  - Otherwise it returns the explicit list of branches where they hold.
  - An organization-level action (one with no branch) uses the organization row.
- **Loading:** the settings are read in the same request as the assignments, from one small table.
  - An in-process cache keyed by a settings version number is optional; it would be dropped on every change.
  - Correctness never depends on the cache.
- **Unknown permission codes** in the table (for example after a permission is removed from code) are ignored and reported in the screen.

**Assigning roles (`OWNER_ONLY_ROLES`).** Today only an OWNER may assign OWNER, BRANCH_MANAGER and ACCOUNTANT. Under R3 this becomes a permission too:
- `staff.assign.owner`, `staff.assign.manager` and `staff.assign.accountant`;
- defaults: OWNER only, the same as today.

**Tests:**
- unit tests of the resolution order;
- guard tests showing a change applies on the next request;
- branch-scope tests for all-branch assignments with a branch override;
- tests that S1 keeps the OWNER whole;
- a PostgreSQL test that two concurrent edits of the same setting leave one consistent value and two history rows;
- the existing permission matrix test, kept as the test of the defaults.

## 6. API (OWNER by default; then whoever holds `role.manage`)

| Route | Purpose |
|---|---|
| `GET /roles/permissions?branchId=` | Catalog (code, domain, Arabic and English label, description, danger level), defaults, organization and branch settings, and the effective matrix |
| `PUT /roles/{role}/permissions` | Body `{ branchId \| null, changes: [{ permission, granted \| null }], reason }`. `null` clears a setting back to the inherited value. Idempotency-Key; one transaction; audited |
| `POST /roles/{role}/permissions/reset` | `{ branchId \| null, reason }`: remove the settings at that level |
| `GET /roles/permissions/history?role=&branchId=` | The change history |
| `GET /roles` | System and custom roles, with granted-permission counts and the number of staff holding each |
| `POST /roles` | Create a custom role `{ name, description, baseRole, startFrom }` |
| `POST /roles/{id}/clone` | `{ name }` |
| `PATCH /roles/{id}` | `{ name, description }` (custom roles only) |
| `DELETE /roles/{id}` | Custom role with no assignments only; otherwise 409 with the holders |

`{role}` in the permission routes is a system role code (`BRANCH_MANAGER`) or a custom role id. Creating, cloning, renaming and deleting need `role.manage`. «قارن بدور موجود» is done in the screen from `GET /roles/permissions`.

## 7. Screen: «الأدوار والصلاحيات» (settings)

- A matrix of roles × permissions, grouped by area: members, subscriptions and packages, cash and invoices, store and point of sale, reports, settings.
- Each permission shows its Arabic label and a one-line description.
- Branch selector: «كل الفروع» (organization setting) or a branch (override).
- Each cell shows its source: default, organization, or branch override.
- Switches, «إعادة إلى الافتراضي», and the history with who, when and the reason.
- Granting a dangerous permission (§3) asks for a typed confirmation.
- The menu and buttons already follow the permissions from `/auth/me` per branch; they reflect changes on the next load.

**Reference screens from the owner (2026-12-14, illustration only).** Two screenshots of another system's roles pages. Patterns taken from them, in the project's own font and colours (no colours added):
- a roles list as cards: role name, number of granted permissions, and a «النظام» or «مخصص» badge;
- an edit page with the role details on the side and the permissions in collapsible groups, each with a granted / total count (for example 11 / 11) and a switch to grant or clear the whole group;
- each permission as a card: Arabic name, English name, one-line description, and a switch;
- search within the permissions, «اختيار الكل» and «إلغاء تحديد الكل», and a running count of granted permissions;
- «ابدأ من» another role (copy its settings) and «قارن بدور موجود» (show the differences).

- the roles list's «إنشاء دور جديد», «عرض», «تعديل», «استنساخ» and «حذف» (custom roles only for delete), with filters «الكل», «النظام» and «مخصص» (R5, §4.3).

Not taken: the platform markers (dashboard or staff app), since this system has one dashboard; and the separate colour per role card, since colours follow the visual identity.

## 8. Finer permissions for new features (R4)

Defaults equal today's behaviour. They are added with the feature that needs them, not all at once:

| Feature | New permission | Default roles |
|---|---|---|
| POS phase A | `pos.hold` (hold and resume carts) | OWNER, BRANCH_MANAGER, RECEPTIONIST |
| Packages phase 1 | `plan.print` (print price list) | holders of `plan.manage` |
| Packages phase 1 | `plan.duplicate` | holders of `plan.manage` |
| PKG-02 | `plan.archive` | OWNER, BRANCH_MANAGER (own branch) |
| PKG-02 | `plan.type.manage` | OWNER |
| PKG-02 | `plan.stats.read` | holders of `plan.manage` |
| PKG-02 | `service.manage`, `service.redeem`, `service.reverse` | as in PKG-02 D7 and D9 |
| This design | `role.manage` | OWNER |
| This design | `staff.assign.owner`, `staff.assign.manager`, `staff.assign.accountant` | OWNER |

PKG-02 phase 4 (which roles may see and sell a given package) stays separate: it restricts individual packages, not actions.

## 9. Delivery

| PR | Content | Approval |
|---|---|---|
| 1 | Settings tables, resolution in the guard and scope, API, audit, tests; no screen | R1–R5 and S1 decided; migration approval, security review, Neon backup before merge |
| 2 | «الأدوار والصلاحيات» screen | Review |
| 3+ | Finer permissions added with each feature (§8) | With each feature |

## 10. Decisions status

All decisions R1–R5 and S1 are made (§1). What remains before implementation: independent security review of this design, owner approval of the migration (§4, including §4.3), and a Neon backup before merge.
