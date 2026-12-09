# UI-14 — Member Profile Activity Timeline

**Status:** Implemented in the canonical React staff console at `/admin/` and included in the merged UI release (PR #118, followed by the canonical route cutover in PR #119).  
**Target:** Member profile in the canonical `/admin/` React console.  
**Implementation:** `frontend/src/features/members/MemberActivityTimeline.tsx`, mounted by `frontend/src/features/members/MembersPage.tsx`.

## Behavior delivered

- Read-only activity timeline for the selected member profile.
- Requests only `GET /audit-logs` with `entity=member`, the selected `entityId`, active `branchId`, page 1 and page size 10.
- The timeline is rendered only when the authenticated staff member has `audit.read`; users without that permission do not trigger an audit request.
- Displays localized action labels for member creation, update and transfer, event time, actor roles and actor user ID.
- Handles loading, empty, error and retry states.
- The member/branch keyed component lifecycle prevents activity from a previous profile or branch being retained when context changes.

## Security and data rules

- Backend remains authoritative for `audit.read` and branch scope.
- No broad client-side audit query and no attempt to read all branches.
- Arbitrary audit payload JSON is not rendered in the member profile.
- No mutation, new endpoint, schema change, migration, financial write, or change to audit immutability.

## Verification

The Playwright coverage in `test/ui/member-profile-activity.spec.cjs` verifies:

- Authorized users receive only the selected member's active-branch audit query.
- Users without `audit.read` see no timeline and make no audit request.
- A failed audit request exposes retry and can recover.
- An empty activity response displays an explicit empty state.

The feature is part of the canonical dashboard codebase; references to a pending stacked branch, the former `/admin-v2/` target, or legacy-console preservation are historical and superseded by PRs #118 and #119.
