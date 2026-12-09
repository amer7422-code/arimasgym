# UI-MEM-01 — Membership Workspace Specification

**Work item:** UI-MEM-01  
**Status:** Proposed implementation specification; no runtime change  
**Baseline:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Date:** 2026-12-09  
**Depends on:** UI-IA-02 URL-addressable workspaces (#142) for canonical deep links; UI-DS-01 shared primitives (#143) for consistent page states.  
**Scope:** ARIMAS GYM single organization, multi-branch staff dashboard. This work does not introduce SaaS tenancy, a second member master, a new ledger, or new backend endpoints.

## 1. Problem statement

Membership operations are currently split across:
- Member profile `MembersPage` and its `SubscriptionsPanel`, which displays a member's subscription history and supports sale/renewal, freeze, unfreeze and cancellation.
- Administration `AdministrationPage`, which owns plan catalogue and branch pricing maintenance.

This is a discoverability and workflow-organization gap, not evidence that the underlying subscription lifecycle is missing. UI-MEM-01 must unify access to the existing workflows without duplicating member identity, subscription state, pricing rules or financial posting.

## 2. Verified current implementation

### 2.1 Existing frontend

- `frontend/src/features/members/MembersPage.tsx` is the canonical member search/profile workspace.
- It loads branch-scoped member lists using `GET /members?branchId=&page=&pageSize=&q=`, and the selected member using `GET /members/:id`.
- The member profile composes `SubscriptionsPanel`, `PaymentsPanel` and `MemberActivityTimeline`.
- `SubscriptionsPanel` loads sellable plans for the active branch and supports subscription sale/renewal, freeze, unfreeze and cancel.
- `AdministrationPage` owns plan create/update and branch-price management. Do not copy that state into a second plan editor.

### 2.2 Existing API ownership and permission gates

| Workflow | Existing API | Permission | Notes |
|---|---|---|---|
| Read plans for branch | `GET /plans?branchId=` | Authenticated staff; branch scope enforced by service | Inactive plans are not included by default |
| Create/update plan | `POST /plans`, `PATCH /plans/:id` | `plan.manage` | Keep plan catalogue maintenance in its owning administration workflow unless the approved UX explicitly links to it |
| Set/remove branch price | `PUT /plans/:id/branch-prices/:branchId`, `DELETE /plans/:id/branch-prices/:branchId` | `plan.manage` | Branch and currency constraints remain server-owned |
| Sell/renew subscription | `POST /subscriptions` | `subscription.sell` | Idempotent; preserve stable `Idempotency-Key` behavior |
| Read subscription | `GET /subscriptions/:id` | `member.read` | Resource visibility remains server-owned |
| Freeze/unfreeze | `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze` | `subscription.freeze` | Freeze reason is optional |
| Cancel | `POST /subscriptions/:id/cancel` | `subscription.cancel` | Cancellation reason is required |

The API remains authoritative for permission, branch/resource scope, eligibility, dates, pricing, concurrency and state transitions. UI visibility is not authorization.

## 3. Product decision

Introduce a dedicated **Memberships** workspace as a navigation-level operational entry point, while retaining the member profile as the canonical place for member-specific actions.

The workspace should initially be a *membership operations register*, not a new independent subscription-management engine:
1. Present a branch-scoped register of memberships using only a verified read API. Preferred branch meaning is member ownership (`member.homeBranchId`); `soldAtBranchId` is displayed as sale-origin metadata, not used to widen member visibility.
2. Allow staff to open the canonical member profile for member-specific lifecycle actions.
3. Provide a permission-gated link to existing Plans & Pricing administration where `plan.manage` is present.
4. Keep sell/renew/freeze/unfreeze/cancel actions on the member profile for the first release unless an existing supported list/detail API can prove a safe direct action flow.
5. Do not invent a subscription listing endpoint, bulk operation, renewal queue, KPI, arrears total or forecast.

**Important implementation gate:** The currently verified contracts expose `GET /subscriptions/:id` and `POST /subscriptions`, but the audit evidence does not establish a branch-scoped collection endpoint for listing all subscriptions. Before implementing a register, inspect the controller/service/OpenAPI and existing database indexes for an authoritative list route. If no such route exists, do not issue one query per member or fabricate a register; revise the work item to a member-profile navigation consolidation using existing reads only, or propose a backend contract separately for approval.

## 4. Proposed navigation and route

- Navigation group: **إدارة النادي / Club management**.
- Item: **الاشتراكات / Memberships**.
- Suggested hash: `#/memberships` (final route must follow the shared route registry introduced by UI-IA-02; do not create a second routing mechanism).
- Access gate: `member.read` for member-linked membership visibility. Action controls retain their independent permissions.
- The workspace must not be visible or directly accessible without the required read permission.
- Unknown/unauthorized hashes must follow the existing safe fallback behavior.

No new menu entry should be added until the workspace has a real data source and acceptance tests.

## 5. Proposed screen structure

If a verified subscription collection API exists, the screen may contain:
- Page header: Memberships, active branch context, concise explanation.
- Search/filter row: only filters supported by the API (member name/number, persisted lifecycle status, plan, date range); derived subscription state may be displayed but is not a filter in v1 unless server-side semantics are separately approved. Do not add client-only filters that imply full result coverage.
- Results table: member identity, plan, start/end dates, derived state, member home branch, sale-origin branch, currency and amount only where returned by the authoritative API. Do not imply that sale-origin branch controls member visibility.
- Row action: open canonical member profile; no direct mutation in the register for v1.
- Standard loading, empty, error and retry states using UI-DS-01 primitives.
- Clear branch context and responsive mobile/tablet layout.

If no collection API exists, do not render an empty shell or mock register. Instead, implement only a clearly labeled Memberships entry that routes to an existing supported member search context if the route can carry no fabricated state; otherwise defer the menu item and prepare a backend-first API proposal.

## 6. Data and security invariants

- Canonical member identity remains `Member`; subscriptions reference it.
- Subscription lifecycle remains owned by `SubscriptionsService`.
- Plan and branch pricing remain owned by `PlansController` / `SubscriptionsService`.
- All reads and writes use the authenticated branch context and server-side scope checks.
- Do not infer permissions from role names.
- Never show another branch's records because a user can switch branches; changing branch must invalidate/refetch the entire workspace.
- Do not sum or convert currencies in the client.
- Sale/renewal retains idempotency keys and the recovery behavior that prevents duplicate mutations after a successful write followed by a failed refresh.
- No direct Prisma access from the frontend, no duplicate subscription state store, no ledger writes, no new finance workflows.
- No production migrations or changes to authentication.

## 7. Acceptance criteria

### API and source verification
- [ ] Confirm whether a collection endpoint for subscriptions exists in controller, service, OpenAPI and tests.
- [ ] If it exists, record method/path, query DTO, response DTO, permission, branch scope, pagination, sort semantics and negative tests.
- [ ] If it does not exist, stop the register UI and submit a separate backend contract proposal; do not fan out requests per member.

### UX and authorization
- [ ] Menu and direct route require `member.read`.
- [ ] Plan-management link is shown only with `plan.manage`.
- [ ] Each member-specific action remains gated by `subscription.sell`, `subscription.freeze` or `subscription.cancel`.
- [ ] Opening a record leads to the canonical member profile; no duplicated member detail view.
- [ ] Arabic RTL and English LTR are both supported.
- [ ] Desktop, tablet and mobile layouts have no inaccessible overflow or hidden primary actions.
- [ ] Loading, empty, forbidden, validation, conflict, network and retry states are explicit.

### Regression tests
- [ ] Member without `member.read` cannot see or open the workspace.
- [ ] User with `member.read` but without lifecycle write permissions can browse only; no mutation controls appear.
- [ ] `plan.manage` controls only the plan-administration link, not member lifecycle permissions.
- [ ] Branch switch clears stale data and late responses from the previous branch cannot overwrite the current workspace.
- [ ] Search and pagination reflect server results; no partial client-only filtering.
- [ ] Member profile lifecycle actions continue to use existing APIs and idempotency/recovery tests.
- [ ] Browser back/forward/reload preserve the workspace after UI-IA-02 is integrated.
- [ ] All visible buttons have real actions and corresponding tests; no placeholder actions.

## 8. Delivery sequence

1. Merge/reconcile UI-IA-02 and UI-DS-01 through the normal review gates; do not assume open PRs are part of `main`.
2. Complete the collection-endpoint verification in §7 before UI coding.
3. If a supported endpoint exists, implement a read-only register on a dedicated branch with browser tests.
4. If it does not exist, write a backend-first contract proposal and wait for approval before changing NestJS/OpenAPI/Prisma.
5. Run frontend typecheck, unit tests, production build, Playwright role/branch/RTL/LTR/viewport coverage and full CI on the exact head.
6. Review and merge only after explicit approval; production deployment is a separate gate.

## 9. Explicit non-goals

- No new backend endpoint or database migration in this specification.
- No invoice issuance, credit notes, collections, ledger or payment changes.
- No bulk freeze/cancel, automatic renewal, membership analytics or predictive features.
- No custom roles, tenant model, cross-branch data aggregation or provider integration.
- No notification inbox or AI action execution.
