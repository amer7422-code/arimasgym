# SEC-RBAC-01: Role permission customization and custom roles — design for review

**Status:** owner decisions R1–R5, S1, P1 (owner protection), K1 (kiosk) and X1 (precedence) recorded (2026-12-14). Revised after two independent security reviews (§12). Awaiting re-review. Step 1 (PR 1: migration, server resolution, staff/owner/kiosk rules, roles API, no screen) started on the owner's instruction on 2026-12-15 as a Draft PR. Merging it and running its migration in production each still need the owner's explicit authorization, after an independent security review.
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
| R3 | Permissions reserved for the OWNER? | No permission is reserved, except as X1 below |
| R4 | Finer permissions for new features? | Yes, one permission per action, defaults equal to today's behaviour |
| R5 | Custom roles? | Yes: create, clone and delete roles (§4.3) |
| S1 | OWNER lock-out protection | The OWNER role always holds every permission. Owner's words: «اوافق علي s1» |
| P1 | Protection of owner accounts | Only an owner may remove an owner, disable an owner, reset an owner's password or change an owner's sensitive data; no branch manager or employee; no way around it through the API or a custom role; removing an owner must never leave the organization with no owner. Owner's words: «لا يستطيع إزالة مالك أو تعطيل حسابه أو إعادة تعيين كلمة مروره أو تعديل بياناته الحساسة إلا مالك آخر … لا يمكن التحايل على الحماية عبر API أو دور مخصص … لا يجوز أن تؤدي إزالة مالك إلى فقدان المؤسسة جميع المالكين» (§6.4) |
| K1 | Kiosk account | Restricted: no staff or role management, no sensitive financial management, no branch or settings management; only what the device needs; enforced by the server. Owner's words: «أختار المنع، وليس السماح مع رسالة تأكيد … تُفرض القيود من Backend أيضاً» (§6.5) |
| X1 | Precedence and owner-only powers | Owner confirmed (answer to a direct question): P1 and K1 take precedence over R3, and these stay owner-only: assigning a staff member to all branches, dashboard customization settings, and replaying failed events. Owner's answer: «أؤكد الكل» |
| — | Upgrade of packages | Not part of this design (PKG-03) |

## 2. Verified baseline (main @ 4bd4a1a)

- 35 permission codes; the role-to-permission map is a constant in `src/common/permissions.ts`.
- The guard reads the user's assignments from the database on every request (`resolveStaffContext`). A route is reached when the permission is held in **any** assignment (`auth.guard.ts`); the branch scope is then narrowed to the branches where it is held. Routes that ignore that scope act organization-wide (for example `POST /branches`, `PATCH /branches/:id`, units). Some routes are mixed: they act in a branch, but also accept a null branch as an organization-wide write from a branch-scoped holder (`plan.manage` on main, closed by SEC-PLAN-01; `membership.policy.manage`). Categories and imports check the branch (`assertBranch`).
- `branchPermissionsOf` and `/auth/me` give an all-branch assignment (`branchId` null) one permission set.
- `OWNER_ONLY_ROLES` = OWNER, BRANCH_MANAGER, ACCOUNTANT (`permissions.ts`). `checkGrantable` lets only an OWNER grant those or any all-branch assignment. `loadManageable` lets a non-owner manage a user only when every assignment is in the actor's branches and not an owner-only role. `ensureOwnerRemains` refuses to remove or disable the last active owner.
- The only role-identity checks in code are for OWNER: staff management above, the dashboard customization gate, and the outbox dead-letter replay. Dashboard customization settings are chosen by role (`subjectKey` = role). Audit and outbox record `actorRoles`.
- `staff_assignments` `@@unique` (`user_id`, `branch_id`, `role`) treats NULLs as distinct, so it does not stop duplicates when `branch_id` is null.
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
- A trigger checks each row against `permission_catalog` (§4.5): the code must exist; a branch row is allowed only for a BRANCH permission; a KIOSK row only for a permission in the kiosk allow-list; no row for OWNER.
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

- Adds **four tables** — `permission_catalog` (§4.5, created and seeded first), `custom_roles`, `role_permission_settings`, `role_permission_changes` — the triggers of §4.1, §4.2 and §6.5 with their functions, the `custom_role_id` column, and a unique index on `staff_assignments` (`user_id`, `branch_id`, `role`, `custom_role_id`) `NULLS NOT DISTINCT`. The rehearsal first checks that production has no duplicate rows it would reject.
- **Rollback is not "drop the tables"**, because dropping `custom_role_id` would turn every custom-role holder into the full base system role, and dropping restrictive rows would restore defaults. Rollback order:
  1. list every assignment with `custom_role_id` set; remove those assignments (or disable those users) and bump their `session_version`;
  2. list every row that removes a default permission; tell the owner which accesses will return;
  3. only then drop, in this order: the triggers and their functions; the unique index; `staff_assignments.custom_role_id`; `role_permission_changes`; `role_permission_settings`; `custom_roles`; `permission_catalog` last, since the triggers read it. The previous unique index on `staff_assignments` is restored.
- **Rolling back the code is as dangerous as dropping the schema:** the previous release reads only `role` and `branch_id`, so it would give every custom-role holder the full base role and ignore every removal. The release runbook therefore requires steps 1 and 2 **before any code rollback**, not only before a schema rollback.
- Owner approval of the migration, a rehearsal on a Neon branch copied from production, and a Neon backup just before the production migration. `NULLS NOT DISTINCT` needs PostgreSQL 15 or later; the rehearsal confirms the production version.

### 4.5 `permission_catalog` (seeded by the migration)

`code` (primary key), `level` (BRANCH, ORG, MIXED), `kiosk_allowed` bool. The migration seeds it from the code catalog; each later PR that adds or removes a permission updates it in its migration. At start-up the server compares it with the code catalog and refuses to start on a difference. The database checks in §4.1 and §6.5 read this table.

## 5. Resolution (server)

### 5.1 Permission levels

Every permission in the catalog has a **level**:
- **BRANCH:** every route using it acts within the branch scope the guard narrows to (for example `member.write`, `subscription.sell`, `pos.sell`, `cash.session`, `payment.collect`, `category.manage`, `import.run`).
- **ORG:** the route acts organization-wide (for example `branch.manage`, `unit.manage`, `role.manage`, `staff.assign.manager`, `staff.assign.accountant`).
- **MIXED:** the route writes either one branch's data or organization-wide data, chosen by a branch field in the request (`plan.manage`, `membership.policy.manage`). A branch write needs the permission at that branch; an organization-wide write (null branch) needs it at organization level (all-branch holding), and the service checks this. For `plan.manage`, SEC-PLAN-01 (#187) already goes further: organization-wide plans are OWNER-only. `plan.manage` cannot be given to any role other than OWNER until #187 merges, and PR 1 depends on #187.

Rules:
- An ORG permission (and the organization-wide half of a MIXED one) is evaluated **only from the organization row** (or the code default) and is held **only through an all-branch assignment** (or OWNER). A branch-only assignment never holds it, whatever its rows say.
- Branch overrides of ORG permissions are rejected by the API and by the database (§4.5).
- The classification above is a first reading; PR 1 classifies all 35 codes from the routes, and the defaults must still reproduce today's matrix (§10).

**Fail closed, enforced by code and tests:**
- Levels are typed `Record<Permission, Level>`, so a new code without a level does not compile; reviewers treat ORG as the default.
- Each route declares its scope next to the permission (for example `@RequirePermission(p, { scope: 'branch' })`), including class-level decorators. A test reads every controller and fails when a BRANCH permission is on a route not declared branch-scoped, or a MIXED permission on a route without its service check.
- Service code that calls `hasPermission(staff, p)` without a branch (union over all assignments) is listed and reviewed in PR 1; each call either names a branch or requires an ORG-level holding.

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

"All" (`{ kind: 'all' }`) is an open scope in the code: `canAccessBranch` allows any branch and `branchFilter` adds no condition, so it also covers inactive branches and branches created later. It is therefore returned **only for a real organization-level grant**, never because separate branch grants happen to cover every branch today.

`scopeForPermissions(required)` returns `all` only when, for every required permission:
1. the caller has an all-branch assignment (or is OWNER, S1);
2. that assignment holds it at organization level: its organization row grants it, or (system roles only) there is no organization row and the code default grants it; and
3. no branch override for that role removes it in any branch, active or not.

Otherwise it returns an **explicit list** of branch ids, computed over every branch (active and inactive) where the effective permission holds. Consequences:
- a custom role granted a permission branch by branch on every current branch gets an explicit list; a branch created later is not in it (a custom role has no default, §5.2);
- an organization-level grant with one branch removed gets the explicit list of the other branches;
- a branch created later is covered only through rule 2 (organization row or default) of an all-branch assignment.

**Tests:** organization grant with no removals gives `all`; branch-by-branch grants on every branch give a list, and a new branch and an inactive branch are refused; an organization grant with one branch removed gives a list without it; `branchFilter` and `/auth/me` follow the same result.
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
2. **If T holds any all-branch assignment: A is an OWNER** (today's rule in `loadManageable`, kept by X1). This closes the case where T holds ORG permissions that a per-branch comparison would never see.
3. Every assignment of T is in A's scope, as today.
4. A holds `staff.manage` in each of T's branches.
5. **Subset:** for each branch of T's assignments, T's effective BRANCH permissions there are a subset of A's effective permissions there; and T's ORG permissions (none, after rule 2, unless A is an OWNER) are a subset of A's. A holder of `role.manage` passes this rule (threat 1: `role.manage` is full control, and one holder can act on another; accepted and audited).
6. **Not on themselves:** A cannot change their own assignments, status or password through staff management (their own password goes through the normal change-password flow).

The rules are checked against current settings at each action, recomputed inside the lock (§6.6), so a role made stronger later is no longer manageable by weaker staff.

### 6.3 Assigning a role (replaces `checkGrantable`)

For each requested assignment (role or custom role R, branch B):
1. OWNER role: A is an OWNER (P1).
2. BRANCH_MANAGER base: A holds `staff.assign.manager`; ACCOUNTANT base: `staff.assign.accountant` (defaults: OWNER, as today's `OWNER_ONLY_ROLES`). RECEPTIONIST, TRAINER and KIOSK: `staff.manage`, as today.
3. All-branch assignments (B null): A is an OWNER, as today.
4. B is in A's scope.
5. **Subset:** R's effective permissions **for the assignment being created** (branch-only at B, so no ORG permissions) are a subset of A's effective permissions at B; or A holds `role.manage`. This applies to system and custom roles alike.
6. A custom role that is soft-deleted cannot be assigned (404); an existing assignment to a deleted role grants nothing in the guard.
7. A user with a KIOSK assignment can hold no other assignment, and a user with other assignments cannot be given KIOSK (§6.5).

### 6.4 Owner protection (P1)

- Assigning OWNER, removing an OWNER assignment, disabling an owner, resetting an owner's password, and changing an owner's name, phone, email or assignments: **only an OWNER**, checked by role identity in `OrgService`, not by a permission. No custom role can have an OWNER base, so no custom role passes this check.
- `staff.assign.owner` from the first draft is dropped: assigning OWNER is not grantable (P1 supersedes R3 for this one action).
- `ensureOwnerRemains` stays, but moves **inside the transaction and under the lock** (§6.6): on main it runs before the write, so two owners removing each other at the same moment could both pass.
- Every such action is audited, and the owner's sessions are invalidated (`session_version`) when their password or status changes.
- Tests: a manager, a user with every permission through a custom role, and a holder of `role.manage` each get 403 on every action above against an owner; the last owner cannot be removed or disabled; two owners removing each other concurrently leave one.

### 6.5 Kiosk (K1)

- KIOSK can hold only the permissions in a fixed allow-list in code, `KIOSK_ALLOWED = ['checkin.record']` today, mirrored in `permission_catalog.kiosk_allowed`. Any other grant to KIOSK (organization or branch row) is rejected by the API with 422 and by the database trigger (§4.1).
- **The kiosk user is a kiosk only:** a user with a KIOSK assignment can hold no other assignment (system or custom role). Enforced in the service and by a trigger on `staff_assignments`. Otherwise a manager could give the device account a receptionist role, with member data and payments.
- The screen shows KIOSK read-only, with the reason: «حساب الكشك يعمل على جهاز متاح للجمهور».
- Adding a permission to `KIOSK_ALLOWED` is a code change that needs owner approval, for device functions only (never staff, role, branch, settings or money management).
- No custom role can have a KIOSK base.

### 6.6 Concurrency

Every one of these takes one transaction-level advisory lock (`pg_advisory_xact_lock` on a fixed RBAC key) before reading anything:
- role permission edits and resets; role create, clone, rename and delete;
- every staff action in §6.2 (update, reset password, set status, set assignments) and staff creation with assignments.

Inside the lock, the actor's and the target's effective permissions are **recomputed from the database**, not taken from the request's staff context, and the checks, `ensureOwnerRemains` and the write all happen in that transaction. These are rare admin actions, so one lock is enough. The transaction has an explicit timeout. `before` values in the history are read under the same lock.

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

- resolution order, ORG vs BRANCH vs MIXED, all-branch expansion, branch created later, deny overrides in `/auth/me` and `branchFilter`;
- every route declares its scope and matches its permission's level (§5.1);
- the start-up catalog comparison;
- §6.2 and §6.3 rules, including: a custom role edited after assignment; a non-owner with every BRANCH permission refused on a user with an all-branch assignment; self-actions refused; a deleted custom role;
- the kiosk user cannot hold another assignment;
- for `plan.manage` given to a non-owner role: an e2e test through the real guard and controller (create, edit and branch prices across two branches), as asked in the review of #187;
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

## 12. Changes after the independent security reviews (2026-12-14)

**ChatGPT security review (head e6c31be):**

| Finding | Change |
|---|---|
| Blocker: `all` scope from branch-by-branch grants would open new and inactive branches | `all` only for a real organization-level grant with no removals; otherwise an explicit branch list; tests for new and inactive branches (§5.3) |
| Migration plan counted three tables | Four tables, triggers and functions listed, with the rollback order (§4.4) |

**Second review (head 39cbcce):**

| Finding | Change |
|---|---|
| N1 all-branch targets | Only an OWNER manages a user with an all-branch assignment; ORG subset stated (§6.2) |
| S-a classification | Examples corrected; MIXED level; §2 baseline corrected (§5.1) |
| S-b fail closed | Typed levels, route scope declarations, a controller test, review of branchless `hasPermission` (§5.1) |
| S-c code rollback | Runbook gate before any code rollback (§4.4) |
| S-d kiosk user | Kiosk user holds no other assignment (§6.3, §6.5) |
| S-e lock coverage | Lock for every staff action; recompute inside; `ensureOwnerRemains` in the transaction; timeout (§6.4, §6.6) |
| S-f owner evidence | Owner's words for S1, P1, K1; X1 confirmed by the owner (§1) |
| S-g subset details | Assignment-time set; deleted custom roles (§6.3) |
| S-h database checks | `permission_catalog` table and start-up comparison (§4.5) |
| Nits | Self-actions; `role.manage` holders; `@@unique` wording; `plan.manage` dependency on #187 |

**First review (head 1d00d84):**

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
