# SEC-PLAN-01: Server-side branch authorization for packages (plans)

**Status:** implemented in this PR; owner-approved scope (2026-12-14). Not merged or deployed.
**Base:** `main @ 4bd4a1a`.
**Driver:** Claude. **Reviewer:** ChatGPT.
**Found by:** the review of PR #184 (packages screen) and PR #185 (PKG-02 design).

## Problem (verified on main)

- `POST /plans` and `PATCH /plans/:id` require `plan.manage` at the route, but `createPlan` and `updatePlan` took no staff context and checked no branch.
- The guard lets a request through when `plan.manage` is held in any assignment. So a caller holding it in one branch could create organization-wide plans and edit or switch off any branch's plans. Only the React screen hid those buttons.
- No exposure today: `plan.manage` is held by the OWNER role only (`src/common/permissions.ts`). The gap would open as soon as the permission is given to another role (SEC-RBAC-01).

## Owner decision (2026-12-14)

- The OWNER manages organization-wide packages and every branch's packages.
- A branch manager cannot change another branch's packages.
- The check uses the caller's identity, permissions and branch scope; hiding buttons in React is not protection.

## Rules now enforced in `SubscriptionsService`

| Action | OWNER | Anyone else with `plan.manage` |
|---|---|---|
| Create an organization-wide plan | yes | 403 |
| Create a plan for a branch | yes | only a branch in their scope, with `HOME_BRANCH` access (multi-branch access is OWNER-only, as in the screen) |
| Edit or switch a plan | any plan | only plans owned by a branch in their scope; organization-wide plans 403 |
| Set or remove a branch price | yes (branch prices exist only on organization-wide plans) | 403 |

Checks run before any write. For edits, the plan's owning branch is read inside the transaction; it never changes, so the check covers the update.

## Not changed

- Which roles hold `plan.manage` (still OWNER only). No migration, no data change, no change for the OWNER.
- `GET /plans` (already branch-scoped).
- The API shape; callers that are not allowed now get 403 instead of succeeding.

## Tests

- `src/subscriptions/plan-authorization.spec.ts` (unit, runs in CI): every forbidden case returns 403 before any write; every allowed case passes authorization. Includes a caller holding `plan.manage` in one branch and another role in a second branch, with the guard's scope narrowing (`narrowScopeToPermissions`) applied, refused in the second branch. The service is tested directly because no role other than OWNER can reach these routes over HTTP today.
- Existing e2e tests cover the OWNER paths, and the guard's 403 for a manager without `plan.manage` on `POST /plans` (`test/operations.e2e-spec.ts`) and on branch prices (`test/plan-branch-prices.e2e-spec.ts`).

**Known, out of scope:** an edit of a plan that does not exist returns 404 before the authorization check (plan ids are UUIDs and `plan.manage` is OWNER-only today); the server does not force a branch plan's currency to the branch currency (to be handled with PKG-02).

Evidence: the CI run on the PR head, recorded on the PR.
