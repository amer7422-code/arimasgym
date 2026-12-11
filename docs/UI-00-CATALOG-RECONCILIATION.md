# UI-00 — Dashboard Catalog Reconciliation

**Date:** 2026-12-11  
**Audited application baseline:** `main @ 327a9e3290843458a27e431969d8ffdc08c9a29a` (re-audited 2026-12-11)  
**Related work:** UI-002 / PR #89, UI-01 / PR #90, UI-02 / PR #92  
**Status:** Current-state catalog reconciliation; documentation only.  
**Product boundary:** One organization, multiple branches. NestJS/PostgreSQL remain authoritative.

> This document reconciles the current screen/action/RBAC catalogs with the verified dashboard implementation and the proposed navigation. It does not claim that planned modules are implemented or that open PRs are merged.

## 1. Executive result

The current dashboard is a working React operational console, not an empty shell. Preserve its verified workflows and backend contracts while expanding the approved domain navigation. Do not treat the React cutover as a future migration.

The correct migration unit is a **workflow slice** (screen + actions + API + permissions + branch scope + tests), not an isolated visual page.

### Current open-PR lineage and baseline drift — verified 2026-12-11

The live `main` baseline is `327a9e3290843458a27e431969d8ffdc08c9a29a`. The subscription-register remediation described in `docs/features/UI-MEM-01-subscription-register.md` is a maintenance-branch candidate only; it must not be read as a current-main capability until reviewed and merged. Comparing it with `d2a983b697b856258085cda7325f71b6ee9ece4c` shows three commits on main after that SHA, including the PR template/agent guidance, shared UI primitives and updates to Audit, Cash, Invoices, Leads, Members, Reports and browser tests.

The following open PRs still declare `d2a983b697b856258085cda7325f71b6ee9ece4c` as their base SHA and therefore require a fresh review against current main before any merge decision:

| PR | Scope | Current handling |
|---|---|---|
| #140 | Current-state UI-00 audit and catalog changes | Preferred audit-content candidate, but its source evidence predates the three main commits. Revalidate its screen/action/API/test facts against `327a9e3`; do not treat its old baseline as current. |
| #142 | URL-addressable workspaces | Open implementation candidate. Review against current `App.tsx`, tests and merged UI primitives; no merge or retarget performed. |
| #146 / #147 | Subscription-register contract and API | Open dependency lineage. Review the API contract and branch/field permissions before accepting the consolidated feature. |
| #149 | Consolidated URL workspace + subscription register | Open integration candidate; its PR head remains blocked by phone and price/currency exposure under `member.read` alone, and its base is stale. A privacy-safe remediation candidate now exists on `maintenance/refresh-stale-docs-render-build-2026-12-11` (not yet applied to #149, merged, or current main). |
| #167 | Owner-direction addendum | Additive product direction; keep distinct from current-state facts in #140 and refresh its references to the current main/audit baseline. |
| #168 / #169 | Open-PR and UI-00 lineage reconciliation | Both are review documents based on the old SHA. Keep their scopes distinct if retained; do not create another competing UI-00 audit or navigation map. |

PRs #150–#152 are stacked on the #149 → #150 → #151 dependency chain, not independent main-based candidates. They must not be treated as ready for direct merge. A green/mergeable flag against an old base does not establish current-head correctness.

No open PR branch was pushed, rebased, retargeted, merged or closed during this review. This catalog remains the current maintenance-branch reference; the open PR documents are candidates until reconciled and explicitly approved.
One source-note discrepancy was also checked: the #140 audit text says `UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md` still labels `60cf74a` as its current audit baseline, but the actual #140 branch version of that file labels `d2a983b` as the current audit baseline and identifies the older baseline as historical. The maintenance version now preserves its original `0d97762` as historical and explicitly points to current UI-00 baseline `327a9e3`; this avoids mistaking a historical IA snapshot for current runtime evidence.

### Verified current product shape

- Canonical staff UI: React + TypeScript + Vite + Tailwind under `frontend/`, served by NestJS at `/admin/` on the same origin.
- `admin-v2/` is generated build output, not a source directory or a separate application route; `/admin-v2/` redirects to `/admin/`.
- The former plain-JavaScript console has been retired; do not restore it as a parallel fallback.
- Backend: NestJS with Prisma/PostgreSQL; backend permissions and branch scope remain authoritative.
- Current operational workspaces include Overview plus Reception, Members, Leads, Cash & Payments, Invoices, Audit, Reports, Import and Administration.
- Some workflows are embedded inside another screen: subscription sale/freeze/cancel in member detail; plans, branch schedule/closures and staff management in Administration; trial balance inside Reports.
- The UI-002 target navigation reorganizes these capabilities but does not create new backend ownership or duplicate records.
- Branch context is implemented: non-owner staff select an authorized branch after login; OWNER may change branch inside the dashboard. The backend revalidates permission and branch scope on every request.

## 2. Current screen-to-domain crosswalk

| Current screen / workflow | Target domain and destination | Existing API surface | Current state / migration rule |
|---|---|---|---|
| Staff login and password change | Core / Sign-in and branch context | `POST /auth/staff/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/password`, `POST /auth/logout`, `GET /branches` | Implemented in the canonical React console. Non-owner staff select an authorized branch after login; OWNER may change branch inside the dashboard. |
| Reception / check-in | Front Desk / Reception | `GET /check-ins?branchId=&page=&pageSize=`, `POST /check-ins` | Implemented. Preserve the server access decision; never reproduce entitlement/access rules in React. |
| Member list and profile | Members / Members | `GET /members?branchId=&page=&pageSize=&q=`, `GET /members/:id`, `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer`, `GET /members/:id/statement` | Member operations require `member.read`; edit/transfer require `member.write`; statement requires `member.read` + `invoice.read`; profile financial projections are field-gated by combined permission scope across member home and subscription sale branches. Preserve one canonical member record and branch-scoped financial visibility. |
| Subscription lifecycle embedded in member profile | Memberships / Subscription operations | `POST /subscriptions`, `POST /subscriptions/:id/freeze`, `POST /subscriptions/:id/unfreeze`, `POST /subscriptions/:id/cancel`, `GET /subscriptions/:id` | Core actions exist but are not a separate subscription workspace. Do not create duplicate subscription state or claim recurring billing/proration exists. |
| Leads and follow-ups | Members / Leads | `GET/POST /leads`, `PATCH /leads/:id`, `POST /leads/:id/follow-ups`, `POST /leads/:id/convert` | Implemented. Conversion requires both lead and member-write authorization as enforced by backend. |
| Cash sessions | Finance / Cash sessions | `GET/POST /cash-sessions`, `POST /cash-sessions/open`, `POST /cash-sessions/:id/close` | Implemented. Expected cash and close difference come from server-calculated values. |
| Payments, refunds, allocations | Finance / Payments and collection | `GET/POST /payments`, `GET /payments/:id`, `POST /payments/:id/refund`, `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | Implemented. Preserve idempotency, same-member/same-currency checks and server-calculated unallocated credit. |
| Invoice list/detail/print | Finance / Invoices | `GET /invoices?branchId=&page=&pageSize=`, `GET /invoices/:id` | Read/detail/print implemented. Invoice issue and credit-note issue are not available as staff UI workflows; do not add buttons without approved backend contracts. |
| Reports incl. trial balance | Reports / Analytics and Finance / Trial balance | `GET /reports/summary`, `GET /reports/expiring`, `GET /reports/debtors`, `GET /reports/trial-balance` | Implemented current report set. All requests must carry an explicit selected branch where required. Never aggregate unlike currencies. |
| Audit log | System / Audit log | `GET /audit-logs?branchId=&entity=&entityId=&page=&pageSize=` | Implemented read-only. Preserve branch scope and safe payload rendering. |
| CSV member import | System / Data import | `POST /imports/members` | Implemented dry-run and commit. Preserve preview/errors and server result; do not report client-side success before confirmation. |
| Branch administration | System / Branches | `GET /branches`, `POST /branches`, `PATCH /branches/:id`, branch schedule/hours/closures APIs | Implemented for current API/UI surface. Owner-only mutation policy remains backend-enforced. |
| Plan catalogue and branch prices | Memberships / Plans and pricing | `GET /plans`, `POST /plans`, `PATCH /plans/:id`, branch-price operations | Implemented current plan administration. Branch price visibility must remain filtered to authorized scope. |
| Staff and assignments | People / Staff and roles | `GET/POST/PATCH /staff`, `PUT /staff/:id/assignments`, enable/disable/password operations | Implemented current staff administration. Do not infer custom-role support; roles are fixed in code. |

## 3. Target domains: implementation truth

The following classification prevents the navigation tree from overstating current capability.

| Target domain | Current implementation evidence | UI migration status |
|---|---|---|
| Core identity, sessions, roles, branches, audit | Auth, branch and permission APIs; audit viewer | Existing capability; AppShell must preserve contracts |
| Members and CRM | Members, profiles, statements, leads/follow-ups | Existing workflow slice; suitable early migration candidate after AppShell |
| Memberships and sales | Plans/prices and embedded subscription lifecycle/sales | Existing backend actions; separate workspace is navigation work, not a new source of truth |
| Finance | Cash sessions, payments, refunds, allocations, invoices read/print, trial balance | Existing partial domain; no unsupported invoice/credit-note issue UI |
| Access and attendance | Check-in API and Reception UI | Existing operational slice; high-risk parity gate |
| Scheduling and classes | No complete current dashboard domain verified | Planned; no fake calendar or booking page |
| Training and fitness | No complete trainer/PT/program workspace verified | Planned; privacy and permission design required |
| Retail, POS and inventory | No complete POS/catalogue/stock/procurement domain verified | Planned; requires finance/stock transaction contracts |
| Staff and HR | Staff profiles and branch-role assignments exist; HR/shift/payroll do not | Staff admin existing; HR functions planned |
| Reports and analytics | Summary, expiring, debtors, trial balance | Existing basic reporting; advanced analytics planned |
| AI intelligence | No production AI workflow in the audited console | Planned; management assistant read-only first |

## 3.1 Owner-directed interaction requirements — target, not current runtime

The owner-direction addendum in open PR #167 contributes the following target behavior. These points are requirements to carry into the next approved IA/workflow slice; they are not claims that the current React shell already implements them.

- **Search:** show the full global search control on the Dashboard only. Other workspaces use a compact floating quick-search action rather than a permanently visible search bar.
- **Barcode / QR access:** make scanning callable from every authorized workspace through an explicit user action and permission-checked flow. Do not install an always-on global keyboard listener that steals scanner input from forms or triggers check-in unexpectedly.
- **Access decision:** scanning a member credential must still call the server-owned check-in workflow and show its ALLOWED/DENIED result. Preserve duplicate and replay protection; a scanner UI does not create access authority.
- **Two QR purposes remain separate:** a stable profile identity code (member/employee number or permanent profile QR) identifies the record; a short-lived signed, expiring, replay-protected access QR authorizes one access attempt. A permanent identity QR is not itself an access credential.
- **Devices and biometrics:** fingerprint/face adapters, employee attendance and ZKTeco integration remain future capabilities. Do not store biometric templates or imply device connectivity until privacy, retention, protocol and authorization contracts are approved.
- **Contextual AI:** remain provider-agnostic and role/branch scoped. Begin with read/analyze and advisory behavior; sensitive finance, access, permission and employment mutations require human approval.

The Dashboard-only search + floating quick-search pattern and cross-workspace scan entry point must be validated in the next single IA and accessibility review. Do not add a new parallel navigation map or make the floating action a dead control before its real search/scanning APIs and permissions are ready.

## 4. Permission and branch-scope crosswalk

### 4.1 Navigation visibility is not authorization

- The frontend may hide a route/action when the current permission set does not include it.
- Every API operation must still enforce permission, actor, branch and resource scope server-side.
- A route that is hidden in the sidebar remains directly addressable; the backend must deny unauthorized requests.
- The active branch is explicit session context, not a permission grant.
- Do not treat `branchId = null` as an implicit selected branch or infer all-branch access from an absent UI value.
- Owner cross-branch summaries must use server-provided aggregates with explicit currency treatment; omit unsafe KPIs.

### 4.2 Current fixed role vocabulary

| Role | Current dashboard orientation | Notes |
|---|---|---|
| OWNER | Organization and branch management | All-branch capabilities derive from backend OWNER policy |
| BRANCH_MANAGER | Selected-branch operations | Effective permissions are branch-specific |
| RECEPTIONIST | Front desk, members/leads and permitted sales/collection | No finance-management assumptions beyond returned permissions |
| ACCOUNTANT | Finance, invoices, reports and audit | Backend permission matrix remains authoritative |
| TRAINER | Limited member read in current role matrix | No trainer portal/classes/PT workflow is implied |
| KIOSK | Check-in only | Not a general staff dashboard |

Roles are fixed in the current code. Custom roles are not part of the current implementation.

### 4.3 Current branch selection behavior

The implemented behavior is:
1. Authenticate staff first.
2. Complete forced password change before branch selection.
3. Retrieve authorized branches from the authenticated API.
4. Non-owner selects an authorized branch before entering the dashboard; the choice remains fixed for the session.
5. OWNER may change branch inside the dashboard.
6. Persist only session-scoped branch context; clear on logout/session invalidation.
7. On owner branch change, invalidate/reload all branch-dependent data before allowing further interactions.
8. Revalidate actor, branch, resource and permission on every API request.

This is current application behavior, subject to backend authorization on every request. It does not modify backend permission semantics.

## 5. Screen migration acceptance contract

A current workflow is not considered migrated until all applicable evidence exists:

- [ ] Route and navigation entry match the approved domain tree and actual permissions.
- [ ] Page reads the canonical existing API; no duplicate frontend-owned business records.
- [ ] Loading, empty, forbidden, validation, network, conflict and server-error states are covered.
- [ ] Mutations prevent duplicate submission and show success only after server confirmation.
- [ ] Branch context is explicit and stale responses are discarded after branch changes.
- [ ] Sensitive actions retain confirmation/reason capture and existing idempotency behavior.
- [ ] Direct API authorization and cross-branch negative tests pass.
- [ ] Browser tests cover the real workflow and regression of the legacy console.
- [ ] RTL/LTR, keyboard, responsive viewport and accessibility requirements pass.
- [ ] Route, browser and readiness checks pass on the resulting main head; the retired legacy console is not a rollback target.

## 6. Catalog maintenance findings

`DASHBOARD-SCREEN-MAP.md`, `ADMIN-ACTION-CATALOG.md`, `RBAC-PERMISSION-MATRIX.md`, `REQUIREMENTS-TRACEABILITY.md`, and `SYSTEM-INTEGRATION-MATRIX.md` were refreshed against the 2026-12-11 maintenance baseline. The screen map describes screens/APIs; the action catalog describes controls; the RBAC matrix remains the backend policy reference.

Maintenance rules:
1. Update each catalog baseline SHA/date when its evidence is re-audited.
2. Keep screen map (what screen/API exists), action catalog (what each control does), and RBAC matrix (who may do it and where) separate but cross-linked.
3. Update all three in the same PR whenever a workflow, API, permission or branch rule changes.
4. Mark planned features explicitly; never add a planned menu destination as an active route.
5. Record open PR behavior as pending until merged and retested on the resulting main commit.

## 7. Historical migration order (superseded by the completed React cutover)

1. UI-01 branch context and React route cutover are complete in current main.
2. React feature workspaces are present for Reception, Members, Leads, Cash, Invoices, Audit, Reports, Import and Administration; presence of a screen does not prove every proposed domain workflow is complete.
3. Preserve the shared navigation and UI primitives; do not create competing component systems.
4. Continue missing domains only after data model, API contract, permission matrix, lifecycle and acceptance tests are approved.
5. Keep AI contextual, permission-aware and read/analyze first; do not authorize autonomous finance or access actions.

**Conclusion:** The target dashboard is a reorganization and gradual extension of one operational system. The current API and domain ownership remain canonical; the React UI must consume them rather than create parallel business logic.


## 8. Financial field privacy and current open dependencies — 2026-12-11

- Member list responses omit phone numbers; phone remains a search key and is available in an authorized individual profile.
- Member balances, subscription prices/currencies and plan prices/currencies are returned only when the caller has the required `invoice.read` permission in the relevant branch scope.
- Member balance calculations are limited to journal-entry branches in the combined `member.read` + `invoice.read` scope.
- Member statement reads require both permissions and expose only ledger rows in that combined scope.
- The API response is the security boundary; hiding fields in React is supplementary.
- Open PRs #146/#147/#149 proposing a subscription register remain pending and are not current implementation. Their contract must omit phone from bulk rows (phone search may remain server-side without echoing the value); price/currency must be optional and appear only when `member.read` + `invoice.read` are both held in the member home branch and the subscription sold-at branch. The UI must handle missing financial fields, with negative and positive API tests for the two permission cases.

PR #141 delivered grouped navigation; PR #143 delivered shared UI primitives; PR #144 fixed recovery after subscription actions when profile refresh fails; PR #170 established the shared coding-agent working agreement. PR #142 (URL-addressable workspaces) remains open. The original sections above are retained as the historical product rationale; current route/runtime facts and the refreshed catalogs take precedence where older statements conflict.
