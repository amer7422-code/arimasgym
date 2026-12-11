# UI-MEM-01 — Subscription Register Workspace

**Status:** Implemented on the maintenance branch; not yet merged or released.  
**Domain:** Membership / Subscriptions  
**Route:** Dashboard → Club Management → Subscription register  
**Audience:** Staff with `member.read` in the selected member home branch.

## Purpose

Provide a read-only, server-paginated register of subscriptions belonging to members whose `Member.homeBranchId` equals the selected branch. The register is an operational view and does not replace member profiles or subscription lifecycle workflows.

## Data and authorization contract

- Endpoint: `GET /subscriptions`.
- Ownership filter: `Subscription.member.homeBranchId = branchId`.
- The API independently enforces `member.read` and selected-branch scope.
- Member identity in each row is limited to member number and full name. **Phone is never returned** by the register endpoint.
- Search may match member name, normalized phone, or exact member number on the server; matching by phone does not disclose the phone value.
- Price and currency are optional response fields. They are included only when the caller has both `member.read` and `invoice.read` in **both** the member home branch and the subscription sold-at branch.
- `soldAtBranchId` is display metadata only and never grants access to a member-owned record.
- Date-derived state uses the member home branch timezone; persisted status remains a separate field.
- The endpoint performs reads only. It does not write ledger, invoice, audit, or outbox records.

## Screen behavior

- Search by name, phone, or exact member number.
- Filter by persisted status and inclusive subscription start/end date ranges.
- Server-side pagination; default 50 rows, maximum 100.
- Display member identity, plan, period, derived state, stored status, sale branch and price only when returned by the API.
- When financial fields are omitted, show a neutral permission-scope explanation rather than infer or request a value.
- Arabic RTL and English LTR.
- Loading, empty, no-results, error and retry states.
- Navigation is permission-gated; API authorization remains authoritative.
- Read-only: no sale, renewal, freeze, unfreeze, cancellation, payment, refund or edit actions.

## Acceptance gates

- A user with `member.read` can read only the selected member-home-branch register.
- Register rows never contain a `phone` property.
- Phone search can find matching rows without returning the searched phone.
- A user with `member.read` but without `invoice.read` receives no `price` or `currency`.
- Financial fields appear only when the combined permission scope covers both home and sold-at branches.
- Owner/global financial scope remains able to see original sale price and currency.
- Pagination and filters are server-side and stable.
- Read-only requests do not create audit, outbox, journal or invoice records.
- Frontend handles omitted financial fields without displaying stale or inferred values.

## Source files

- `src/subscriptions/subscriptions.controller.ts`
- `src/subscriptions/subscriptions.dto.ts`
- `src/subscriptions/subscriptions.response.ts`
- `src/subscriptions/subscriptions.service.ts`
- `frontend/src/features/subscriptions/SubscriptionsRegisterPage.tsx`
- `frontend/src/App.tsx`
- `test/operations.e2e-spec.ts`
- `test/ui/admin-v2.spec.cjs`
- `docs/openapi.json`

## Release gates

This feature is not merged or deployed. Run the focused backend E2E, RBAC, OpenAPI drift and browser tests only after explicit test/CI approval. Review the consolidated PR against the current main baseline before any merge decision.
