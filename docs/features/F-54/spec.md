# F-54 — Rooms, zones and resources: specification

**Tier:** M (new tables, new permission use, foundation for scheduling) · **Backlog:** SCH-001 part 1 · **Implementer:** Claude (this session) · **Reviewer:** reviewer agent  
**Status:** G0 approved 2026-12-07; implemented and tested; waiting for G7 (release). G3 reviewer check pending (owner instructed to proceed).

## 00 Brief (G0 — owner)

- **Problem:** each branch has spaces and bookable things: studios, courts, a pool, a women-only zone, PT rooms. The system does not know about them. Classes (F-29), PT appointments (F-16), court booking (F-79) and access zones (F-76) all need a shared, branch-owned list of these, or each would invent its own.
- **Users:** owner and branch managers (maintain the list); reception and trainers (see it; later choose a room when booking).
- **Goal:** one registry of resources per branch, with type, capacity and status, used by every later scheduling feature.
- **In scope (v1):**
  - Create, edit, deactivate and reactivate resources of a branch: name, type, capacity, optional notes.
  - A read list for staff of that branch.
  - An admin screen and audit.
- **Out of scope (v1):**
  - Booking, holds, availability calendars and conflict prevention: these come in SCH-001 part 2 with F-29.
  - Resource opening hours different from the branch hours: F-52 hours apply.
  - Access zones on check-in: F-76.
  - Maintenance work orders: F-48.
  - Deleting resources: deactivate instead, so future bookings and history keep their reference.
- **Success measure:** the owner can record every space of every branch; later scheduling PRs reference resources by id without schema changes to this table; no existing behaviour changes.
- **Activation:** inert until configured. Nothing reads resources yet except their own screen.
- G0: ☑ approved by owner, 2026-12-07 18:39 (chat: "Go")

## 01 Current state (G1)

| Area | What exists | Missing | Must not change |
|---|---|---|---|
| Backend | Nothing for rooms or resources (`git grep` on `src`, `prisma`, `admin` on `main @ 0d97762`) | Resource module | Branch, attendance and schedule services |
| Frontend | Admin → Branches (with «المواعيد»), Plans | Resources section | Existing admin sections |
| Database | `branches`, F-52 `branch_opening_hours`/`branch_closures` | `branch_resources` | Existing tables |
| API | `/branches/*` | `/branches/:id/resources*` | Existing routes and response shapes |
| RBAC | `branch.manage` (OWNER, plus what BRANCH_MANAGER holds per matrix); branch scope via `assertBranch` | — (reuse) | Permission list in `src/common/permissions.ts` |
| Finance | — | — | No financial effect |
| Events / jobs | — | — | — |
| Tests | Branch and schedule e2e | Resource e2e | — |
| Docs / decisions | Master plan §4.3 (shared scheduling domain, conflict-safe at DB level); Domain map: Scheduling owns resources; platform repo pattern `resources` + `resource_holds` with `EXCLUDE USING gist` (reference only, separate repo) | — | — |

**Decision:** extend the Organization module with a `BranchResourcesService` (like F-52's schedule service), because resources belong to a branch. When the Scheduling module arrives (F-29), it reads resources through this service, and does not write them.

Files expected to change: `prisma/schema.prisma` + one migration, `src/org/branch-resources.ts` (pure validation), `src/org/branch-resources.service.ts`, `src/org/org.controller.ts`, `src/org/org.dto.ts`, `src/org/org.response.ts`, `src/domain.modules.ts`, `src/auth/permissions.spec.ts`, `docs/openapi.json`, `admin/app.js`, tests, catalogs.

## 02 Impact (G2)

- **Reads:** branches. **Creates/changes:** `branch_resources` only.
- **Affected modules:** Organization (new service); Scheduling, PT and access zones later, read-only consumers.
- No effect on attendance, subscriptions, finance or reports in v1.

| Scenario | Effect |
|---|---|
| Two people add a resource with the same name in a branch | Unique (branch, name) per active resource: second gets 409 |
| Same request repeated | Second create returns 409 (same name); edit is idempotent |
| Branch deactivated | Resources stay; listed with the branch; no behaviour |
| Resource deactivated while future bookings exist (later) | v1 has no bookings; SCH-001 will refuse deactivation with future bookings |
| Member moved to another branch | No effect |
| Outage | No external dependency |

## 03 Requirements

| Case | Required behaviour |
|---|---|
| Add a resource | name 2–80 chars, type from a fixed list, capacity 1–500 (optional for EQUIPMENT), notes ≤ 500 |
| Duplicate name in the same branch (case-insensitive, trimmed) | 409 |
| Same name in another branch | allowed |
| Edit | name, type, capacity, notes; audit before/after |
| Deactivate / reactivate | `isActive` toggle; audit; never hard delete |
| List | staff with the branch in scope; inactive hidden unless `includeInactive=true` |
| Other branch | 403 on writes (`assertBranch`), 403 on reads outside scope |
| Permissions | writes need `branch.manage`; reads any staff in scope |

**Types (v1):** `STUDIO`, `COURT`, `POOL`, `ROOM` (PT/consultation), `ZONE` (e.g. women-only area), `EQUIPMENT` (bookable equipment such as a specific machine).

**Acceptance criteria:**
- **AC-1:** an owner adds, edits, deactivates and reactivates a resource; each step is audited with before/after.
- **AC-2:** a duplicate name in the same branch is refused (409), and the same name in another branch is accepted.
- **AC-3:** a branch manager or receptionist cannot write (403); staff of another branch cannot read (403).
- **AC-4:** the list hides inactive resources by default.
- **AC-5:** no existing test changes result; the full regression suite stays green.
- **AC-6:** the console shows the resources section under each branch.

## 04 Design (G3)

| Layer | Change |
|---|---|
| Database | New table `branch_resources` (id, branch_id FK Restrict, name, name_key = lower(trim(name)), type enum `ResourceType`, capacity int null, notes, is_active, timestamps). Unique (branch_id, name_key). CHECK capacity between 1 and 500 or null; CHECK name length. **Expand-only migration.** No `btree_gist` yet: that is SCH-001 part 2's decision (holds). |
| Domain rules | `branch-resources.ts`: normalise name, validate type/capacity |
| Application service | `BranchResourcesService`: list, create, update, setActive; one transaction each with audit |
| API | `GET /branches/:id/resources?includeInactive=` (staff, scope) · `POST /branches/:id/resources` (`branch.manage`) · `PATCH /branches/:id/resources/:resourceId` (`branch.manage`) · `POST /branches/:id/resources/:resourceId/deactivate` and `/reactivate` (`branch.manage`) |
| Authorization | `assertBranch` on every route; resource looked up with its branch id so a foreign id is 404 |
| Audit | `BRANCH_RESOURCE_CREATED`, `BRANCH_RESOURCE_UPDATED` (before/after), `BRANCH_RESOURCE_DEACTIVATED`, `BRANCH_RESOURCE_REACTIVATED` |
| Idempotency | Not money: unique name gives natural protection; no Idempotency-Key needed |
| Frontend | Admin → Branches → «الموارد» per branch: list, add form, edit inline, deactivate/reactivate |
| Events / jobs | none |

**Dependencies added:** none.  
**Rollback:** revert the PR; the table is additive and unused by other code.  
G3: ☐ reviewer · owner approval not required (no money, law, privacy or member-facing policy), unless you want it.

## 05 Plan

| Task | Work | Depends on | Tests | Done when |
|---|---|---|---|---|
| F54-1 | Schema + migration + CHECKs | G0 | `migrate diff` clean | Migration expand-only |
| F54-2 | Domain validation | F54-1 | unit | Names, types, capacity validated |
| F54-3 | Service + audit | F54-2 | e2e AC-1, AC-2 | Transactions with audit |
| F54-4 | Routes, DTOs, responses, policy map, OpenAPI | F54-3 | e2e AC-3, AC-4; `api:verify` | Contract matches |
| F54-5 | Console section | F54-4 | Playwright AC-6 | Works under CSP |
| F54-6 | Full regression + docs (catalogs, CHANGELOG) | F54-5 | full CI | AC-5; G9 checklist |
| F54-7 | Release per FDL G7 (backup, rehearsal, owner approval) | F54-6 | live smoke | Deploy live |
