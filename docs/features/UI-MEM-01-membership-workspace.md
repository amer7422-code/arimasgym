# UI-MEM-01 — Membership Workspace Specification

**Work item:** UI-MEM-01  
**Status:** Implementation evidence and acceptance record; subscription register runtime is in PR #149 and plans/pricing workspace is in PR #150  
**Baseline:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Date:** 2026-12-09  
**Depends on:** UI-IA-02 URL-addressable workspaces (#142) for canonical deep links. UI-DS-01 (#143) is a design-system alignment opportunity, not a data/API dependency.  
**Scope:** ARIMAS GYM single organization, multi-branch staff dashboard. The UI register consumes the read-only API proposed in #146 and implemented in #147; it does not add a second member master, ledger, or financial workflow.

## 1. Problem statement

Membership operations are currently split across:
- Member profile `MembersPage` and its `SubscriptionsPanel`, which displays a member's subscription history and supports sale/renewal, freeze, unfreeze and cancellation.
- Administration `AdministrationPage`, which owns plan catalogue and branch pricing maintenance.

This is a discoverability and workflow-organization gap, not evidence that the underlying subscription lifecycle is missing. UI-MEM-01 adds a read-only register while keeping member identity, subscription state, pricing rules and financial posting in their existing owners.

## 2. Verified implementation and API ownership

### 2.1 Existing frontend

- `frontend/src/features/members/MembersPage.tsx` is the canonical member search/profile workspace.
- It loads branch-scoped member lists using `GET /members?branchId=&page=&pageSize=&q=`, and the selected member using `GET /members/:id`.
- The member profile composes `SubscriptionsPanel`, `PaymentsPanel` and `MemberActivityTimeline`.
- `SubscriptionsPanel` loads sellable plans for the active branch and supports subscription sale/renewal, freeze, unfreeze and cancel.
- The plans/pricing workspace is being separated from `AdministrationPage` in UI-MEM-02 (PR #150), using the same existing plan APIs. Do not copy plan state into a second editor.
- The first register release is read-only. `MembersPage` currently selects a member locally and has no member-ID deep-link contract; therefore the register does not claim to open a selected member profile directly. Staff can use the existing Members workspace and its search to reach the canonical profile. A member deep link is a separate navigation enhancement.

### 2.2 API ownership and permission gates

| Workflow | API | Permission | Notes |
|---|---|---|---|
| Read register | `GET /subscriptions?branchId=&page=&pageSize=&q=&status=&planId=&date ranges` | `member.read` | Implemented in #147; read-only; rows scoped by member home branch |
| Read plans for branch | `GET /plans?branchId=` | Authenticated staff; branch scope enforced by service | Inactive plans are not included by default |
| Create/update plan | `POST /plans`, `PATCH /plans/:id` | `plan.manage` | Dedicated Membership → Plans & pricing workspace in UI-MEM-02 (PR #150); Administration remains for branches and staff |
| Set/remove branch price | `PUT /plans/:id/branch-prices/:branchId`, `DELETE /plans/:id/branch-prices/:branchId` | `plan.manage` | Dedicated UI-MEM-02 workspace; branch and currency constraints remain server-owned |
| Sell/renew subscription | `POST /subscriptions` | `subscription.sell` | Idempotent; preserve stable `Idempotency-Key` behavior |
| Read subscription | `GET /subscriptions/:id` | `member.read` | Resource visibility remains server-owned |
| Freeze/unfreeze | `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze` | `subscription.freeze` | Freeze reason is optional |
| Cancel | `POST /subscriptions/:id/cancel` | `subscription.cancel` | Cancellation reason is required |

The API remains authoritative for permission, branch/resource scope, eligibility, dates, pricing, concurrency and state transitions. UI visibility is not authorization.

## 3. Product decision

Introduce a dedicated **Subscription register / سجل الاشتراكات** workspace as a navigation-level operational entry point, while retaining the member profile as the canonical place for member-specific lifecycle actions.

The first release is a read-only, server-paginated register, not a new subscription-management engine:
1. List subscriptions belonging to members whose `member.homeBranchId` equals the selected branch.
2. Display `soldAtBranchId` as sale-origin metadata only; it never widens member visibility.
3. Keep sell/renew/freeze/unfreeze/cancel/payment actions in their existing member-profile workflows.
4. Do not invent bulk operations, renewal queues, KPIs, arrears totals, forecasts, or client-side full-register filtering.
5. Do not add a member profile deep link until the shared route contract supports selecting a member by ID.

The API contract is documented in #146 and its implementation and register UI are integrated in #149. UI-MEM-02 adds the separate plan/pricing workspace in #150. These are distinct review units; #150 is stacked on #149 and none of these references imply the changes are already part of `main`.

## 4. Navigation and route

- Navigation group: **إدارة النادي / Club management**.
- Item: **سجل الاشتراكات / Subscription register**.
- Canonical hash: `#/subscriptions` (integrated with UI-IA-02 in #149).
- Access gate: `member.read` for member-linked subscription visibility. The API independently enforces the same permission and branch scope.
- The workspace must not be visible or directly accessible without the required read permission.
- Unknown/unauthorized hashes follow the existing safe fallback behavior.

## 5. Screen behavior

- Page header identifies the register and selected-branch ownership semantics.
- Search supports member name, phone and exact member number using server-side query behavior.
- Filters include persisted status and inclusive start/end date ranges. The API also supports `planId`; the first UI does not expose a plan filter.
- Derived subscription state is display-only and distinct from persisted status; it is not a filter.
- Results show member identity, plan, dates, derived state, persisted status, sale-origin branch when known in the caller's branch list, and original price/currency returned by the API.
- Use server pagination (50 rows per page); never load the entire register into the browser.
- Provide loading, empty, no-results, request-error and retry states.
- Requests are bound to the selected branch; stale responses from a previous branch/request must not overwrite current data.
- Support Arabic RTL and English LTR. The table may scroll horizontally on narrow viewports; verify that this remains usable on phone and tablet.
- The register is read-only and exposes no lifecycle or payment mutation controls.

## 6. Data and security invariants

- Canonical member identity remains `Member`; subscriptions reference it.
- Subscription lifecycle remains owned by `SubscriptionsService`.
- Plan and branch pricing remain owned by `PlansController` / `SubscriptionsService`.
- API access requires `member.read` in the selected branch; `assertBranch` and the related member's `homeBranchId` enforce the server-side boundary.
- `soldAtBranchId` is returned only as display metadata; it is not an authorization boundary.
- Derived state uses the member home branch timezone.
- Do not infer permissions from role names.
- Do not sum or convert currencies in the client.
- Sale/renewal retains idempotency keys and the existing recovery behavior that prevents duplicate mutations after a successful write followed by a failed refresh.
- No direct Prisma access from the frontend, duplicate subscription state store, ledger writes, payment workflows, migrations or authentication changes in this UI work.

## 7. Acceptance and verification record

### API (#146 contract / #147 implementation)
- [x] `GET /subscriptions` collection route documented in OpenAPI and typed response.
- [x] Required `branchId`, `member.read`, member-home-branch filtering, stable pagination and server-side filters.
- [x] Persisted status is separate from derived state; member home branch timezone is used.
- [x] Negative coverage for unauthenticated access, missing permission, invalid/unknown branch, invalid status/date/range and page-size cap.
- [x] Read-only behavior verified not to write audit, outbox or ledger rows in the API E2E test.

### UI (#148 / #149 integration)
- [x] Navigation and direct route require `member.read`.
- [x] Loading, retry and empty states are covered.
- [x] Search, persisted-status/date filters and server pagination are covered.
- [x] RTL labels and sale-origin metadata/original-currency display are covered by browser tests.
- [x] URL direct entry, back/forward, reload and unauthorized fallback are covered in #149.
- [x] Browser coverage verifies that a late response from the previous branch cannot replace the newly selected branch's register.
- [x] Phone/tablet viewport checks verify horizontal table scrolling without expanding the document viewport.
- [ ] Add a canonical member deep link only after the shared member-route contract is designed and approved.

### Current CI evidence (2026-12-09)
- #145 documentation CI: run #831 succeeded.
- #146 API contract CI: run #842 succeeded.
- #147 API implementation CI: run #841 succeeded.
- #148 UI branch CI: run #848 succeeded.
- #149 consolidated runtime integration CI: run #857 succeeded on head `a7da647`; browser suite reported 61/61 passing, including late-response branch-switch protection and phone/tablet overflow checks.
- These are branch checks, not merge or deployment approvals.

## 8. Delivery sequence and release gates

1. Review the documentation records (#145 and #146) and the consolidated runtime integration (#149) as separate review units.
2. Merge #149 as the single runtime integration after its review and required checks; its branch already contains the URL-routing, API and React register changes from source PRs #142, #147 and #148. Do not merge those source PRs separately into `main`.
3. Rebase/retarget #150 after #149 is integrated, then merge the Plans & pricing workspace only after its refreshed main-based checks pass.
4. Reconcile the UI shared-primitives PR (#143) separately; do not silently mix unrelated UI changes into the membership release.
5. Deploy separately only after explicit release approval.

## 9. Explicit non-goals

- No sales-origin cross-branch member search or identity disclosure.
- No subscription sale, renewal, freeze, unfreeze, cancellation, payment collection, refund or editing controls in this register.
- No member balance, invoice total, amount paid, debt, or financial KPI.
- No ledger, audit, outbox, database schema or migration change for the UI register.
- No custom roles, tenant model, cross-branch aggregation, provider integration, notification inbox or AI action execution.
