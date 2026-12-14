# SEC-RBAC-01: Role permission customization and custom roles — design for review

**Status:** owner decisions R1–R5, S1, P1 (owner protection) and K1 (kiosk) recorded (2026-12-14). Revised after the first independent security review (§12). Awaiting re-review. **Not approved for implementation.** This changes authorization for the whole system; the migration and the change itself each need explicit owner approval.
**Base:** `main @ 4bd4a1a`.
**Driver:** Claude.
**Reviewer:** ChatGPT (security review).
**Depends on:** SEC-PLAN-01 (PR #187), server-side branch checks for packages. No role other than OWNER may be given `plan.manage` until it merges.
**Supersedes, once approved and merged:** architecture decision A-5 / R-3 ("fixed permissions in code, no custom roles") in `docs/ARCHITECTURE.md`, `docs/RBAC-PERMISSION-MATRIX.md`, `docs/API-CONTRACT-CATALOG.md` and `src/common/permissions.ts`.

## 1. Owner decisions (2026-12-14)

The owner asked: «كل المميزات قابلة للتخصيص في الأدوار (الصلاحيات)».

| # | Question | Owner decision |
|---|---|---|
| R1 | Scope | Switch each permission on or off for the six system roles (OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER, KIOSK). Extended by R5 |
| R2 | Per branch? | Yes: a role's permissions can differ per branch (branch-level permissions only, §5.1) |
| R3 | Permissions reserved for the OWNER? | No permission is reserved. P1 and K1 below are protection rules on owner accounts and the kiosk; they are the owner's later decisions and take precedence where they differ |
| R4 | Finer permissions for new features? | Yes, one permission per action, defaults equal to today's behaviour |
| R5 | Custom roles? | Yes: create, clone and delete roles (§4.3) |
| S1 | OWNER lock-out protection | The OWNER role always holds every permission |
| P1 | Protection of owner accounts | Only an owner may assign the OWNER role, remove an OWNER assignment, disable an owner, reset an owner's password, or change an owner's sensitive data (name, phone, email, assignments). No manager, employee, custom role or API path can do it. Removing or disabling an owner never leaves no active owner (§6.4) |
| K1 | Kiosk account | Restricted, not "allowed with confirmation". KIOSK gets only what the device needs; enforced by the server (§6.5) |
| — | Upgrade of packages | Not part of this design (PKG-03) |

## 2. Verified baseline (main @ 4bd4a1a)

- 35 permission codes; the role-to-permission map is a constant in `src/common/permissions.ts`.
- The guard reads the user's assignments from the database on every request (`resolveStaffContext`). A route is reached when the permission is held in **any** assignment (`auth.guard.ts`); the branch scope is then narrowed to the branches where it is held. Routes that ignore that scope act organization-wide (for example `POST /branches`, `PATCH /branches/:id`, units, categories, membership policy).
- `branchPermissionsOf` and `/auth/me` give an all-branch assignment (`branchId` null) one permission set.
- `OWNER_ONLY_ROLES` = OWNER, BRANCH_MANAGER, ACCOUNTANT (`permissions.ts`). `checkGrantable` lets only an OWNER grant those or any all-branch assignment. `loadManageable` lets a non-owner manage a user only when every assignment is in the actor's branches and not an owner-only role. `ensureOwnerRemains` refuses to remove or disable the last active owner.
- The only role-identity checks in code are for OWNER: staff management above, the dashboard customization gate, and the outbox dead-letter replay. Dashboard customization settings are chosen by role (`subjectKey` = role). Audit and outbox record `actorRoles`.
- `staff_assignments` unique (`user_id`, `branch_id`, `role`) is a plain index, so it does not stop duplicates when `branch_id` is null.
- `users.session_version` exists and invalidates sessions when bumped.
- KIOSK holds `checkin.record` only.

## 3. Threats this design must stop

1. **Self-escalation:** a holder of `role.manage` can grant their own role anything. `role.manage` is in effect control of the system; it is an organization-level permission (§5.1) and every change is audited.
2. **Branch grant becoming organization power:** a permission granted for one branch must not open organization-wide routes (§5.1).
3. **Taking over a stronger account:** a manager must not manage (reset the password of, edit, disable) a user whose effective permissions exceed their own (§6.2).
4. **Handing out a stronger role:** an assigner must not give a role stronger than their own (§6.3).
5. **Removing the real owner:** covered by P1 (§6.4).
6. **Public device:** the kiosk must never hold management or money permissions (§6.5).
7. **Rollback widening access:** covered in §4.4.

## 4. Data design (one additive migration, after approval)

### 4.1 `role_permission_settings`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `role` | `StaffRole` null | a system role, or null when `custom_role_id` is set |
| `custom_role_id` | uuid null | foreign key to `custom_roles`, restrict |
| `branch_id` | uuid null | null: organization setting; set: override for that branch. Foreign key, restrict |
| `permission` | varchar(64) | validated against the code catalog |
| `granted` | bool | |
| `updated_by_id`, `updated_at` | | |

- CHECK: exactly one of `role`, `custom_role_id`.
- CHECK (enforced in the service and by a trigger on the catalog list): a branch row is allowed only for a branch-level permission (§5.1).
- Unique (`role`, `custom_role_id`, `branch_id`, `permission`) `NULLS NOT DISTINCT`.
- **No row means "use the default"** for system roles; for custom roles it means "not granted". An empty table is exactly today's behaviour.

### 4.2 `role_permission_changes` (append-only by trigger)

`role`, `custom_role_id`, `branch_id`, `permission`, `before` (granted / not granted / not set), `after`, `changed_by_id`, `changed_at`, `reason`, `operation` (EDIT, RESET, CREATE, CLONE, START_FROM, DELETE). Every row written by create, clone, «ابدأ من» or reset also writes a history row.

### 4.3 Custom roles (R5)

**`custom_roles`:** `id`; `name` varchar(60), unique case-insensitive among roles not deleted (raw-SQL partial index on `lower(name)` where `deleted_at` is null); `description` varchar(200) null; `base_role` (`StaffRole`); `created_by_id`, `created_at`, `updated_at`; `deleted_at`, `deleted_by_id`.

- **Base role:** BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT or TRAINER. Never OWNER (S1, P1) and never KIOSK (K1). Fixed after creation.
- **Why a base role:** `staff_assignments.role` is a non-null enum used by audit (`actorRoles`), dashboard customization (`subjectKey`), and the assignment rules; the base role keeps those working. It grants nothing by itself: a custom role's permissions come only from its rows. The OWNER identity checks are never satisfied by a custom role.
- **`staff_assignments.custom_role_id`:** nullable foreign key, restrict. When set, `role` holds the base role.
- **Lifecycle:** create (name, description, base role, «ابدأ من» a system role's effective permissions or another custom role's), clone (all organization and branch rows), rename, delete (only with no assignments; otherwise 409 listing the holders; soft delete). System roles cannot be renamed or deleted.
- **Dashboard customization** for a custom-role holder uses the base role's setting (unchanged code), stated in the screen.

### 4.4 Migration, rollback and backup

- Adds three tables, the `custom_role_id` column, and a unique index on `staff_assignments` (`user_id`, `branch_id`, `role`, `custom_role_id`) `NULLS NOT DISTINCT`. The rehearsal first checks that production has no duplicate rows it would reject.
- **Rollback is not "drop the tables"**, because dropping `custom_role_id` would turn every custom-role holder into the full base system role, and dropping restrictive rows would restore defaults. Rollback order:
  1. list every assignment with `custom_role_id` set; remove those assignments (or disable those users) and bump their `session_version`;
  2. list every row that removes a default permission; tell the owner which accesses will return;
  3. only then drop the column and the tables.
- Owner approval of the migration, a rehearsal on a Neon branch copied from production, and a Neon backup just before the production migration.

## 5. Resolution (server)

### 5.1 Permission levels

Every permission in the catalog has a **level**:
- **BRANCH:** the route acts within the branch scope the guard narrows to (for example `member.write`, `subscription.sell`, `pos.sell`, `cash.session`, `payment.collect`, `plan.manage` once SEC-PLAN-01 merges).
- **ORG:** the route acts organization-wide (for example `branch.manage`, `unit.manage`, `category.manage`, `membership.policy.manage`, `import.run`, `role.manage`, `staff.assign.manager`, `staff.assign.accountant`).

Rules:
- An ORG permission is evaluated **only from the organization row** (or the code default) and is held **only through an all-branch assignment** (or OWNER). A branch-only assignment never holds an ORG permission, whatever its rows say.
- Branch overrides of ORG permissions are rejected by the API and by a database check.
- **Fail closed:** PR 1 classifies every one of the 35 codes by reading each route. A permission is BRANCH only if every route using it narrows to the branch scope; otherwise it is ORG. A test enumerates every `@RequirePermission` route and fails if a permission has no level.

### 5.2 Effective permissions

For an assignment with role `R` (its custom role when `custom_role_id` is set) acting in branch `B`:

```
effective(R, B, p) =
  R is OWNER (S1)                      → granted
  p is ORG and assignment is branch-only → not granted
  p is BRANCH and branch row (R, B, p)  → its value
  organization row (R, p)              → its value
  system role: code default (R, p)
  custom role: not granted
```

### 5.3 All-branch assignments

- The guard loads the active branch list with the assignments and computes the BRANCH permissions **per branch**. `scopeForPermissions` returns "all" only when the permissions hold in every active branch; otherwise the list of branches where they hold.
- A branch created later has no rows, so it gets the organization row or the default.
- A branch override that removes a permission is honoured by the guard, by `branchFilter`, and by `/auth/me` (which returns permissions per branch, as today).

### 5.4 Freshness

No in-process cache. The settings are read from the database on every request, with the assignments (one small table, indexed by role). A change, including a revocation, applies on the next request on every instance.

### 5.5 Other rules

- Permission codes in requests are validated against the catalog. When a permission is removed from code, the same PR deletes its rows (with history rows), so a later re-introduced code does not inherit stale grants.
- A permission added later takes its code default for system roles even where the owner locked a role down; the screen marks new permissions so the owner can review them. For custom roles a new permission is off.
- R4 defaults are fixed per role in code, never "whoever holds `plan.manage`".

## 6. Staff and role actions

### 6.1 Who edits permissions

- Editing, resetting, creating, cloning, renaming and deleting roles need `role.manage` (ORG). Default: OWNER.
- KIOSK permissions are not editable beyond §6.5. OWNER permissions are not editable (S1).

### 6.2 Managing a staff user (replaces `loadManageable`)

At the time of every action on user T — update profile, reset password, set status, set assignments — the actor A must satisfy all of:
1. If T holds an OWNER assignment: A is an OWNER (P1).
2. Every assignment of T is in A's scope, as today.
3. A holds `staff.manage` in each of T's branches.
4. **Subset:** for each branch of T's assignments, T's effective permissions there are a subset of A's effective permissions there; or A holds `role.manage`.

The rule is checked against current settings at each action, so a role made stronger later is no longer manageable by weaker staff.

### 6.3 Assigning a role (replaces `checkGrantable`)

For each requested assignment (role or custom role R, branch B):
1. OWNER role: A is an OWNER (P1).
2. BRANCH_MANAGER base: A holds `staff.assign.manager`; ACCOUNTANT base: `staff.assign.accountant` (defaults: OWNER, as today's `OWNER_ONLY_ROLES`). RECEPTIONIST, TRAINER and KIOSK: `staff.manage`, as today.
3. All-branch assignments (B null): A is an OWNER, as today.
4. B is in A's scope.
5. **Subset:** R's effective permissions at B are a subset of A's effective permissions at B; or A holds `role.manage`. This applies to system and custom roles alike.

### 6.4 Owner protection (P1)

- Assigning OWNER, removing an OWNER assignment, disabling an owner, resetting an owner's password, and changing an owner's name, phone, email or assignments: **only an OWNER**, checked by role identity in `OrgService`, not by a permission. No custom role can have an OWNER base, so no custom role passes this check.
- `staff.assign.owner` from the first draft is dropped: assigning OWNER is not grantable (P1 supersedes R3 for this one action).
- `ensureOwnerRemains` stays: removing or disabling an owner is refused when no other active owner would remain, checked inside the same transaction.
- Every such action is audited, and the owner's sessions are invalidated (`session_version`) when their password or status changes.
- Tests: a manager, a user with every permission through a custom role, and a holder of `role.manage` each get 403 on every action above against an owner; the last owner cannot be removed or disabled; two owners removing each other concurrently leave one.

### 6.5 Kiosk (K1)

- KIOSK can hold only the permissions in a fixed allow-list in code, `KIOSK_ALLOWED = ['checkin.record']` today. Any other grant to KIOSK (organization or branch row) is rejected by the API with 422 and by a database check.
- The screen shows KIOSK read-only, with the reason: «حساب الكشك يعمل على جهاز متاح للجمهور».
- Adding a permission to `KIOSK_ALLOWED` is a code change that needs owner approval, for device functions only (never staff, role, branch, settings or money management).
- No custom role can have a KIOSK base.

### 6.6 Concurrency

Every role edit, role creation or deletion, and every assignment write takes one transaction-level advisory lock (`pg_advisory_xact_lock` on a fixed RBAC key) before reading settings. The check and the write happen in that transaction. These are rare admin actions, so one lock is enough, and a concurrent edit cannot slip a stronger permission past an assignment check. `before` values in the history are read under the same lock.

### 6.7 Audit

- The staff context gains `customRoleIds`; audit records and outbox events include them next to `actorRoles`.
- The history table (§4.2) records every permission row change.

## 7. API

| Route | Purpose |
|---|---|
| `GET /roles` | System and custom roles, granted-permission counts, holders count |
| `GET /roles/permissions?branchId=` | Catalog (code, level, domain, labels, description, danger), defaults, rows and the effective matrix |
| `PUT /roles/{role}/permissions` | `{ branchId \| null, changes: [{ permission, granted \| null }], reason }`; Idempotency-Key; one transaction; audited. Branch rows only for BRANCH permissions; never for OWNER or beyond `KIOSK_ALLOWED` |
| `POST /roles/{role}/permissions/reset` | `{ branchId \| null, reason }` |
| `GET /roles/permissions/history?role=&branchId=` | Change history |
| `POST /roles` | `{ name, description, baseRole, startFrom }` |
| `POST /roles/{id}/clone` | `{ name }` |
| `PATCH /roles/{id}` | `{ name, description }` |
| `DELETE /roles/{id}` | Only with no assignments; otherwise 409 with holders |

- All need `role.manage` (ORG), except `GET /roles` and the read of the matrix, which also need it.
- `{role}` must be a `StaffRole` value or the id of a custom role that is not deleted; anything else is 404.

## 8. Screen: «الأدوار والصلاحيات»

- Roles list as cards: name, granted count, «النظام» or «مخصص», holders; «إنشاء دور جديد», «عرض», «تعديل», «استنساخ», «حذف» (custom only); filters «الكل», «النظام», «مخصص».
- Edit page: role details on the side; permissions in collapsible groups with a granted / total count and a group switch; each permission with Arabic name, English name, one-line description, level (فرع / مؤسسة) and switch; search; «اختيار الكل», «إلغاء تحديد الكل»; «ابدأ من»; «قارن بدور موجود».
- Branch selector: «كل الفروع» or a branch; organization-level permissions are not editable per branch.
- OWNER and KIOSK shown read-only with their reason.
- Typed confirmation before granting `role.manage`, `staff.manage`, `staff.assign.*` or `branch.manage`.
- Project font and colours only; no colour per role.
- Reference: the owner's screenshots (2026-12-14), patterns only.

## 9. Finer permissions for new features (R4)

| Feature | New permission | Level | Default roles |
|---|---|---|---|
| POS phase A | `pos.hold` | BRANCH | OWNER, BRANCH_MANAGER, RECEPTIONIST |
| Packages phase 1 | `plan.print`, `plan.duplicate` | BRANCH | OWNER |
| PKG-02 | `plan.archive`, `plan.stats.read` | BRANCH | OWNER |
| PKG-02 | `plan.type.manage` | ORG | OWNER |
| PKG-02 | `service.manage`, `service.redeem`, `service.reverse` | BRANCH | as in PKG-02 §6 |
| This design | `role.manage`, `staff.assign.manager`, `staff.assign.accountant` | ORG | OWNER |

## 10. Tests (PR 1)

- resolution order, ORG vs BRANCH, all-branch expansion, branch created later, deny overrides in `/auth/me` and `branchFilter`;
- every `@RequirePermission` route has a level;
- §6.2 and §6.3 subset rules, including a custom role edited after assignment;
- every P1 case in §6.4;
- KIOSK grants rejected at API and database;
- concurrency: a role edit racing an assignment; two edits of one setting leave one value and two history rows;
- the empty tables reproduce today's matrix (the existing matrix test).

## 11. Delivery

| PR | Content | Approval |
|---|---|---|
| 0 | SEC-PLAN-01 (PR #187) | Review |
| 1 | Tables, levels, resolution, guard and scope, staff rules (§6), API, audit, tests; no screen | Owner approval of the migration; independent security review; rehearsal and Neon backup before the production migration |
| 2 | Screen | Review |
| 3+ | Finer permissions with each feature (§9) | With each feature |

## 12. Changes after the first independent security review (2026-12-14)

| Finding | Change |
|---|---|
| B1 branch grant becomes organization power | Permission levels; ORG only from the organization row through all-branch assignments; fail-closed classification test (§5.1) |
| B2 manager takes over a stronger user | Subset rule at every staff action (§6.2) |
| B3 assigning a stronger role | Subset rule for every assignment, system and custom (§6.3) |
| B4 owner as a person | P1 owner decision; `staff.assign.owner` dropped (§6.4) |
| S1 rollback widens access | Ordered rollback (§4.4) |
| S2 cache across instances | No cache (§5.4) |
| S3 branch-override scope | `role.manage` is ORG (§6.1, §7) |
| S4 all-branch expansion | §5.3 |
| S5 audit of custom roles | `customRoleIds`; history for every operation (§4.2, §6.7) |
| S6 identity checks | Listed in §2; OWNER identity kept; dashboard by base role (§4.3) |
| S7 kiosk | K1 owner decision (§6.5) |
| S8 concurrency | One advisory lock for checks and writes (§6.6) |
| Nits | 35 codes; base-role reason; static defaults; new-permission marking; removed codes; foreign keys; `{role}` validation; null-branch unique index; KIOSK assignment; `OWNER_ONLY_ROLES` replacement (§6.3) |
