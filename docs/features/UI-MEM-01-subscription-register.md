# UI-MEM-01 — Subscription Register Workspace

**Status:** Consolidated implementation in PR #149; security-corrected on the PR branch, pending validation and review.  
**Domain:** Membership / Subscriptions  
**Route in dashboard:** Club Management → Subscription register  
**Audience:** Staff with the existing `member.read` permission in the selected branch context.

## Purpose

Provide a dedicated, read-only, paginated register of subscriptions belonging to members whose `Member.homeBranchId` equals the selected branch. This complements the member profile's per-member subscription panel; it does not replace the existing sale, freeze, unfreeze, cancel, or payment workflows.

## Source of truth

- API: `GET /subscriptions` from PR #147.
- Branch ownership filter: `member.homeBranchId = branchId`.
- Authorization: existing `member.read` permission and server-enforced staff branch scope.
- Derived state: server-provided `state`, using the member home branch timezone.
- Persisted status: `status` (ACTIVE / FROZEN / CANCELLED), shown separately from derived state.
- Sale origin: `soldAtBranchId`, display metadata only; it never grants access to a member profile outside the caller's authorized scope.
- Member phone: never included in the register response; name/phone/member-number search is performed server-side, and phone matches do not disclose the number.
- Money: price and currency are optional. They are included only when the caller has both `member.read` and `invoice.read` in both the member home branch and subscription sold-at branch. No conversion, balance, paid amount, debt, invoice, or ledger data is inferred.

## Screen behavior

- Search by member full name, phone, or exact member number.
- Filter by persisted status and inclusive start/end date ranges.
- Use server-side pagination (50 rows per page); do not load the full register into the browser.
- Display member number, name, plan, subscription dates, derived state, persisted status, sale branch when known in the caller's branch list, and price with its original currency only when returned by the API.
- Arabic RTL and English LTR labels.
- Initial loading, empty register, no matching results, request failure, and retry states.
- Requests are bound to the selected branch; stale responses from an earlier branch or request are ignored.
- Navigation is hidden unless the user has `member.read`; the API independently enforces authorization.

## Explicit non-goals

- No subscription sale, renewal, freeze, unfreeze, cancellation, payment collection, refund, or editing controls in this register.
- No sales-origin cross-branch member search or identity disclosure.
- No member balance, invoice total, amount paid, debt, or financial KPI.
- No new permission, API mutation, schema change, migration, ledger write, audit write, or outbox write.

## Acceptance tests

- A user with `member.read` sees the register navigation; a user without it does not.
- Register responses never contain member phone.
- Price/currency are omitted without both permissions in both relevant branches and shown for an authorized scope spanning both branches.
- Phone search matches rows without returning the phone value.
- Initial request includes the selected `branchId`, page 1, and page size 50.
- Search, status, and date filters are serialized to the register API.
- Pagination requests the next page without client-side truncation.
- The page renders member and plan identity, date range, server-derived state, sale-origin label, and original-currency price.
- The page remains read-only and exposes no lifecycle or payment mutation controls.
- API branch ownership and field-level financial authorization are independently covered by backend E2E tests in PR #149.

## Implementation

- `frontend/src/features/subscriptions/SubscriptionsRegisterPage.tsx`
- `frontend/src/App.tsx`
- `test/ui/admin-v2.spec.cjs`

## Dependencies and release order

1. Merge API contract/implementation PRs #146 and #147 after review and CI.
2. Retarget this stacked UI PR to `main`, refresh its base, and rerun the full CI suite.
3. Merge the UI PR only after the combined main-based checks pass.
4. Deploy separately after explicit release approval.
