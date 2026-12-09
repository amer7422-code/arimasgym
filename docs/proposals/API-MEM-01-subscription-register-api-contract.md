# Subscription Register API Contract Proposal

**Work item:** API-MEM-01  
**Status:** Approved member-ownership contract; implementation included in consolidated runtime PR #149 (source API PR #147)  
**Baseline:** `main @ d2a983b697b856258085cda7325f71b6ee9ece4c`  
**Date:** 2026-12-09  
**Related UI work:** UI-MEM-01 specification (PR #145); consolidated runtime integration (PR #149)  
**Scope:** Read-only, branch-scoped subscription register for the existing ARIMAS GYM organization.

## 1. Why this proposal exists

The current `SubscriptionsController` exposes `GET /subscriptions/:id`, sale, freeze, unfreeze and cancel operations. It does not expose a collection endpoint. The current `Subscription` model has indexes on `[memberId, status, endDate]` and `[soldAtBranchId]`. A frontend must not fan out one request per member to manufacture a register.

This document proposes a read-only collection contract. It does not implement a controller, DTO, service, migration, index, UI, or permission change.

## 2. Product semantics requiring confirmation

**Selected register meaning for UI-MEM-01:** subscriptions belonging to members whose `homeBranchId` is the selected branch. This aligns the workspace with the existing member-management boundary: member search, member profile, and subscription detail access are all authorized through the member's home branch. The subscription's `soldAtBranchId` remains available as a displayed fact, but it is not the authorization boundary for member identity.

This is deliberately distinct from:
- the subscription's `soldAtBranchId` (where the sale was recorded);
- branches where the subscription grants access (`allowedBranchIds` / `access`);
- the branch currently selected by a staff member.

A sales-origin register filtered by `soldAtBranchId` is a different product/security capability. It must not be implemented by silently widening member visibility.

## 3. Proposed endpoint

`GET /subscriptions?branchId={uuid}&page=1&pageSize=50&q={text}&status={status}&planId={uuid}&startDateFrom=YYYY-MM-DD&startDateTo=YYYY-MM-DD&endDateFrom=YYYY-MM-DD&endDateTo=YYYY-MM-DD`

Read-only. No request body. No new mutation route.

### Required and optional query parameters

| Parameter | Required | Proposed behavior |
|---|---:|---|
| `branchId` | Yes | One explicit branch; validate with `assertBranch(staff, branchId)`. No implicit all-branch aggregation. |
| `page` | No | Default 1; positive integer. |
| `pageSize` | No | Default 50; reject values above 100, matching the shared `PaginationDto` contract (`DEFAULT_PAGE_SIZE = 50`, `MAX_PAGE_SIZE = 100`). |
| `q` | No | Maximum 100 characters. Match member name with case-insensitive contains; match phone after removing spaces, hyphens and parentheses; match member number exactly only when `q` is 1–9 digits. This mirrors the current `MembersService.search` semantics and must be covered by API tests. |
| `status` | No | Filter persisted status only: `ACTIVE`, `FROZEN`, or `CANCELLED` (exact Prisma `SubscriptionStatus` enum). Computed date-relative `state` must be a separate field. |
| `planId` | No | Exact plan filter. |
| `startDateFrom/To` | No | Inclusive subscription start-date range. |
| `endDateFrom/To` | No | Inclusive subscription end-date range. |

Date ranges must reject malformed dates and inverted ranges. Do not promise diacritic folding or broader phone normalization: the current member search does not implement either. Any expansion requires a separately tested and approved search contract. The response's derived `state` is display data only in this proposal; do not add a state filter to the UI until its server-side query semantics are separately specified and tested. The `status` query filters only the persisted enum.

## 4. Proposed authorization and branch isolation

- Require authenticated staff and `member.read`.
- Validate the required `branchId` using the existing staff-scope helper before querying.
- Restrict rows by the related member's `homeBranchId = branchId`. Keep `soldAtBranchId` as returned row metadata only.
- Do not accept arbitrary branch arrays, branch scope overrides, member IDs from the client as authorization, or cross-branch totals.
- Ensure joined member and plan data belong to the selected subscription; never use client-side filtering as a security boundary.
- Preserve existing `GET /subscriptions/:id` resource-level not-found behavior for inaccessible records.
- Add negative tests for a staff member outside the branch, missing permission, an unknown branch ID, and attempts to broaden scope. Inactive branches remain readable for historical records when the caller retains `member.read` scope; no active-branch gate is added to this read-only endpoint.
- The endpoint is read-only and must not post ledger entries, create audit mutations, or emit lifecycle outbox events. Whether to record read audit events is a separate existing audit-policy decision.

## 4.1 Security boundary: member ownership vs sale origin

The existing authorization model creates a real conflict that must be resolved before implementation:

- The earlier sales-origin proposal would scope by `Subscription.soldAtBranchId`; the preferred safe scope in §2 is the related member's `homeBranchId`.
- The global auth guard narrows `staff.branchScope` to branches where the caller has `member.read`.
- `SubscriptionsService.get()` currently authorizes a subscription through `member.homeBranchId`, not `soldAtBranchId`; an out-of-scope member is returned as not found.
- `MembersService.get()` and the member search are also scoped by `member.homeBranchId`.
- The UI-MEM-01 workflow expects a register row to open that canonical member profile.

Therefore, a sale-branch query could expose a member's identity to staff who have `member.read` in the sale branch but not the member's home branch, while those staff remain unable to open the canonical member profile. The selected member-ownership query avoids this mismatch by returning only members already within the caller's `member.read` branch scope.

This is not solved by client-side hiding or by checking only `soldAtBranchId`. For UI-MEM-01, the contract fixes the member-ownership rule described in §2. The alternatives below are explicitly separate future product capabilities, not interchangeable implementations of this endpoint:

1. **Member-ownership register (preferred):** filter by `member.homeBranchId = branchId`; the register lists subscriptions belonging to members managed by the selected branch. Sale origin remains a displayed attribute, not the scope. This preserves current member-read and profile-navigation authorization.
2. **Sale-branch register:** filter by `soldAtBranchId = branchId`, but explicitly approve a corresponding server-side authorization model for reading the linked member identity/profile across branches. This would be a security-policy change and requires dedicated negative tests; do not silently broaden `MembersService.get()` or `member.read`.
3. **Intersection:** show sale-branch subscriptions only when the caller is also authorized for the member's home branch. This preserves current privacy boundaries but intentionally means the register is not a complete list of all subscriptions sold by that branch.

**Safe default recommendation:** use option 1 for UI-MEM-01. Keep option 2 out of scope unless cross-branch member-read access is explicitly approved as a separate security-policy change. Option 3 is a possible restricted sales view but is not a complete sales register. The UI must accurately label whichever meaning is approved.

## 5. Proposed response

Use a paginated envelope rather than an unbounded array:

```ts
type SubscriptionRegisterResponse = {
  items: SubscriptionRegisterRow[];
  page: number;
  pageSize: number;
  total: number;
};

type SubscriptionRegisterRow = {
  id: string;
  member: {
    id: string;
    memberNo: number; // Prisma Member.memberNo is Int
    fullName: string;
    phone: string;
  };
  plan: {
    id: string;
    name: string;
  };
  soldAtBranchId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  status: 'ACTIVE' | 'FROZEN' | 'CANCELLED'; // exact Prisma SubscriptionStatus enum
  state: 'UPCOMING' | 'ACTIVE' | 'FROZEN' | 'EXPIRED' | 'CANCELLED'; // existing SubscriptionState union
  price: string;     // decimal string, never JS floating point
  currency: string;
  remainingSessions: number | null;
  frozenDaysUsed: number;
  maxFreezeDays: number;
  createdAt: string; // ISO timestamp
};
```

Verified against `main`: `Member.memberNo` is a Prisma `Int` and the member list response exposes it as a number; the contract therefore uses `memberNo: number`, not a string. `fullName` and nullable `phone` also exist in the current member list projection. `SubscriptionState` matches the exact union in `src/subscriptions/state.ts`. The current member detail computes date-relative state with `todayIn(member.homeBranch.timezone)`; the register should preserve that rule so the same subscription does not display conflicting states between the register and member profile. This requires joining the member's home-branch timezone for state calculation, but does not require exposing extra branch data in the response. Do not include financial balance, paid amount, debt, invoice status, or branch-converted totals in this endpoint. These belong to existing finance contracts and must not be inferred.

## 6. Sorting and pagination

- Default deterministic order: `createdAt DESC, id DESC`. This is the approved proposal default; do not expose alternate sort modes in v1.
- Sorting must be server-side and allowlisted; never interpolate user-provided order fields.
- Offset pagination is acceptable for the first bounded operational register if count and page query are consistent enough for the UX. If expected data volume requires cursor pagination, decide before implementation.
- Return `total` for the same filters and branch scope as `items`.
- Define behavior for records changing between count and page query; a transaction or snapshot is not automatically required unless the product needs strict consistency.

## 7. Data access and performance review

Current Prisma schema facts:
- `Member.homeBranchId` has a single-column index, supporting the preferred member-ownership scope.
- `Subscription.soldAtBranchId` has a single-column index, supporting a separately approved sales-origin query.
- `Subscription(memberId, status, endDate)` has a compound index.
- Member and plan relations are available from `Subscription`.
- No dedicated compound index for member home branch + subscription created/start/end date is currently declared in the inspected schema.

Before adding an index:
1. Implement and measure the actual query shape against representative data.
2. Inspect PostgreSQL query plans and existing production volume.
3. Choose the smallest index justified by measured filter/sort patterns.
4. If a migration is proposed, provide a separate migration review and deployment/rollback plan. This proposal authorizes no migration.

## 8. Acceptance tests required before UI adoption

### Authorization and scope
- [ ] Missing authentication is rejected.
- [ ] Authenticated staff without `member.read` is forbidden.
- [ ] Staff cannot query a branch outside their scope.
- [ ] Unknown branch IDs are handled consistently (validation/not-found response); inactive branches remain readable for historical member-owned records when the caller retains `member.read` scope.
- [ ] Results contain only subscriptions whose member home branch is the requested branch; `soldAtBranchId` may differ and is display metadata only.
- [ ] No records from another branch leak through joined member or plan data.
- [ ] An inaccessible individual subscription remains inaccessible through the detail endpoint.

### Query correctness
- [ ] Empty branch register returns an empty page with `total: 0`.
- [ ] Pagination boundaries, maximum page size and deterministic ordering are tested.
- [ ] Search matches only the explicitly documented member fields.
- [ ] Status, plan and date filters compose correctly.
- [ ] Invalid UUIDs, statuses, dates and inverted date ranges return validation errors.
- [ ] Count and item query apply identical filters.
- [ ] Decimal prices serialize as strings and preserve currency; no client-side currency conversion.

### Regression and invariants
- [ ] Existing subscription sale/renewal idempotency is unchanged.
- [ ] Freeze/unfreeze/cancel lifecycle and member-profile UI remain unchanged.
- [ ] No LedgerService, payment, invoice or posting behavior is modified.
- [ ] No frontend N+1 fan-out is introduced.
- [ ] Browser tests cover permission denial, branch switch, search, pagination, loading, empty, error and retry states.

## 9. Product decisions and recommended defaults

The product-approved defaults for UI-MEM-01 are:

| Decision | Recommended default | Reason / boundary |
|---|---|---|
| Branch meaning | Member ownership: `member.homeBranchId = branchId` | Matches current member search/profile/detail authorization. Keep sale-origin reporting separate. |
| Inactive branch | Allow read-only historical queries when the staff member still has `member.read` scope for that branch | Do not erase historical records when a branch is deactivated. This endpoint does not create sales or change branch activation. |
| Default sort | `createdAt DESC, id DESC` | Stable and reflects when the subscription record was sold/created. Keep sorting allowlisted. |
| Pagination | `page=1`, `pageSize=50`, maximum 100; reject above max | Matches shared `PaginationDto` and bounded operational page sizes. |
| Search | Mirror `MembersService.search`: case-insensitive name contains, phone contains after stripping spaces/hyphens/parentheses, exact member number for 1–9 digits | Avoids a second search language and unsupported normalization promises. |
| Permission | Existing `member.read`; no new permission for a read-only member-owned register | The auth guard already narrows branch scope to branches where the caller holds the required permission. |

A sale-branch register remains out of scope unless cross-branch member identity/profile visibility is explicitly approved as a separate security-policy change. A derived `state` filter is also out of scope for v1; the response may display derived state, while the `status` query filters only the persisted enum.


## 10. Explicit non-goals and release gate

- No code/API/DTO/OpenAPI/database/migration changes are made by this proposal.
- No changes to LedgerService, payments, invoices, collections or financial balances.
- No bulk lifecycle operations, auto-renewal, forecasts, analytics, notifications or AI actions.
- No duplicate member or subscription state in the frontend.
- The read-only UI-MEM-01 register API is implemented in the consolidated runtime integration PR #149 (original API source PR #147) and covered by API/E2E tests; merge and deployment remain separate release gates.
- Any new index or migration requires its own evidence-based review and deployment approval.
