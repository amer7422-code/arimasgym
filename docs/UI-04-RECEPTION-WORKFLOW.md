# ARIMAS GYM — UI-04 Reception Workflow Migration

**Work item:** UI-04  
**Status:** Implemented and merged/deployed (PR #96); subsequently included in the canonical React staff console at `/admin/` by cutover PR #119.  
**Depends on:** UI-03 React Foundation merged to main (cf9e74897378fb2c42af2e37ae031be06ad4c460).  
**Workflow:** Reception / Check-in.  
**Product boundary:** One organization, multiple branches; NestJS remains authoritative.

## 1. Scope and parity

Migrated from the legacy `renderReception()` workflow in `admin/app.js` to `frontend/src/features/reception/ReceptionPage.tsx`.

| Capability | Existing contract | React implementation |
|---|---|---|
| Select active branch | Session branch context from authenticated API | Uses the active AppShell branch |
| Manual check-in | `POST /check-ins` with `branchId` and `memberNo` | Implemented |
| QR check-in | `POST /check-ins` with `branchId` and `qrToken` | Implemented |
| Access decision | Server returns `ALLOWED` or `DENIED` and `reasonText` | Displays server result verbatim |
| Member details | Server may return identity; may hide it for cross-branch denied access | Displays only returned fields |
| Subscription context | Server may return end date and remaining sessions | Displays returned fields only |
| Balance context | Server may return balance and currency | Displays only positive returned balance with explicit currency |
| Today's history | `GET /check-ins?branchId=&page=&pageSize=` | Implemented |
| Pagination | Existing `{items,total,page,pageSize}` response | Previous/next controls |
| Empty/loading/error states | Existing legacy behavior and API errors | Explicit accessible states and retry |

## 2. Authorization and branch policy

- Required permission: `checkin.record`.
- Navigation visibility is calculated from `GET /auth/me.branchPermissions` for the active branch. A branch-null grant applies to all branches.
- If `branchPermissions` is supplied, the React UI does not fall back to the global permission union for a branch-specific decision.
- The selected branch is always sent explicitly in both list and mutation requests.
- The backend still enforces `RequirePermission('checkin.record')` and `assertBranch(staff, branchId)` on every operation.
- The UI never decides subscription validity, branch opening hours, balances, duplicate scans, QR validity, QR replay, session consumption, or whether access should be allowed.
- Owner branch switching remounts the workflow in the new branch context. Pending responses from the previous component instance are ignored.
- Non-owner branch selection remains fixed for the authenticated session, as established by UI-01.

## 3. Input contract

- A positive 1–9 digit input is sent as `memberNo`.
- A bounded dotted scanner token is sent as `qrToken`.
- Invalid input is rejected before the request for usability only.
- QR signature, TTL, nonce, replay, member matching and access decision remain exclusively server-side.
- Duplicate submission is prevented while a request is pending.
- A denial is a normal business result returned with HTTP 201; the UI must display it as a decision, not as a transport failure.

## 4. Data disclosure

The UI does not infer member identity from the typed input or history. It renders only `member` fields returned by the API. When the backend hides cross-branch denied-member details, the React UI displays no identity. Balance and subscription information are shown only when present in the server response.

## 5. Verification

- Parser unit tests: positive member numbers, malformed numbers, QR tokens, length bound and empty input.
- Playwright: branch-scoped list request, manual member-number POST body, QR POST body, denied server decision display, owner branch switch reload, and branch-specific permission visibility.
- Existing backend E2E: access decisions, duplicate scans, branch mismatch, hidden cross-branch member identity, pagination, QR expiration/replay and role/branch denial in `test/operations.e2e-spec.ts`.
- Existing `/admin/` remains available and unchanged by UI-04.
- Full CI must pass before merge. No database migrations or new backend endpoints are part of this workflow.

## 6. Cutover boundary

> Historical implementation boundary: when UI-04 was first delivered, Reception was exposed at the then-preview route `/admin-v2/` while the existing `/admin/` console remained unchanged. This described the UI-04 delivery stage, not the current route state.

**Current route status (2026-12-09):** PR #119 subsequently made the React console canonical at `/admin/` and changed `/admin-v2/` into a compatibility redirect. The legacy plain-JavaScript console has been retired. The Reception workflow remains part of the canonical React application; this historical document does not describe a currently separate preview app.
