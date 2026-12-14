# UI-MEM-02 — Subscription Plans & Pricing Workspace

> **Superseded (2026-12-14):** the workspace is renamed «الباقات» and rebuilt by PKG phase 1 (`docs/features/PKG-01-packages-phase-1.md`). Same API and permission; navigation moved to the «الباقات» group.

**Status:** Ready for independent review in PR #150. CI evidence is tied to the exact commit recorded in the PR validation section; rerun CI after every subsequent code change.  
**Domain:** Membership / Subscription products  
**Route:** `#/plans`  
**Navigation:** Club management → Plans & pricing  
**Permission:** Existing `plan.manage`; server authorization remains authoritative.

## Purpose

Move plan catalogue and pricing work out of the general Administration screen into a focused membership workspace. This is a UI reorganization of existing plan capabilities, not a new plan model or source of truth.

## Existing API contract used

- `GET /plans?branchId={selectedBranchId}&includeInactive=true` — list organization-wide plans plus plans owned by the selected branch; the service calculates `priceAtBranch` using the branch currency.
- `POST /plans` — create a plan with its existing duration, optional session count, base price/currency, access scope and freeze limit.
- `PATCH /plans/{id}` — update name, base price, freeze limit and active state.
- `PUT /plans/{id}/branch-prices/{branchId}` — set a branch-specific price in that branch's currency.
- `DELETE /plans/{id}/branch-prices/{branchId}` — remove a branch override; the backend falls back to the base price only when currencies match.

No new endpoint, permission, database model, migration, ledger operation or subscription lifecycle operation is introduced.

## Screen behavior

- List only plans sellable at the active branch (organization-wide plus that branch's own plans).
- Show duration, session limit, access policy, active state, base price and server-calculated branch sale price.
- Display a missing branch price as unavailable; never convert unlike currencies.
- Create plans using the existing API validation rules. Organization-wide and selected/all-branch access choices are exposed to the OWNER role only.
- Edit plan name, base price, freeze-day limit and active state.
- For organization-wide plans, OWNER can set/remove per-branch price overrides; each value is stored in the branch currency.
- Show loading, empty, request error/retry and confirmed-success states.
- Cancel or stale branch requests cannot overwrite the active branch's plan list.
- Arabic RTL and English LTR use the same workspace layout.
- Navigation and direct route access are gated by `plan.manage`; backend guards remain authoritative.

## Separation from Administration

The Administration workspace now owns branches, opening hours/closures, staff and staff assignments. Plan catalogue and pricing controls are removed from that screen to avoid duplicate edit surfaces.

## Financial and domain boundaries

- Changing a plan affects future sales only; already-sold subscriptions retain their captured sale terms.
- The workspace does not sell, renew, freeze, unfreeze or cancel subscriptions.
- No payment, invoice, receivable, refund or ledger controls are added.
- No currency conversion or cross-currency aggregation is performed.
- No new branch visibility is granted by the frontend.

## Acceptance tests

- Owner sees the Plans & pricing navigation entry; roles without `plan.manage` do not.
- Direct `#/plans` entry by a user without `plan.manage` falls back to the dashboard.
- The list request includes the selected `branchId` and `includeInactive=true`.
- Plan creation, editing, branch price override and override removal call the existing endpoints.
- Branch switching discards the previous branch's delayed response.
- Loading, error/retry, empty, phone/tablet and RTL/LTR states are covered.
- Administration continues to manage branches/staff without loading or rendering plan controls.

## Explicit non-goals

- No API/DTO/OpenAPI/Prisma/schema/migration changes.
- No plan deletion, archive endpoint, plan cloning or bulk pricing.
- No changes to LedgerService, invoices, payment allocation or subscription lifecycle.
- No production deployment or cutover in this PR.
