# ARIMAS GYM — EXECUTION BACKLOG
## Version 1.2.1 — Main-aligned, dependency-aware delivery plan

**Baseline reviewed:** `main @ 343d243ffdad2051eae2ad86bf4ed2c4c273006f` (2026-12-07; PostgreSQL 18 CI run passed)
**Delivery authority:** [MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md](MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md)
**PR reconciliation:** PRs #74 and #76–#81 are merged in this baseline. PR #75 remains open; its review identified a report-heading mismatch when the selected expiry window differs from seven days. Do not start overlapping report work until reconciled.
**Specification:** `MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`  
**Status legend:** DONE = already in main with evidence; IN MAIN / PARTIAL = exists but incomplete; IN PR = candidate implementation exists outside main; TODO = not implemented; BLOCKED = prerequisite/decision required.

> Task paths are the current likely ownership paths based on the main tree. Confirm exact files before editing. “Files affected” is a scope map, not permission to rewrite them wholesale. Existing working functionality must be preserved.

## 0. Delivery rules

- One task should produce one coherent, reviewable outcome.
- Reconcile PR work before starting an overlapping task.
- A task closes only when code/docs/tests and acceptance evidence are attached.
- Never reimplement a DONE capability merely to match new naming.
- No production migration/deployment/backup policy change as an implicit task action.
- Financial, permission and data migrations require explicit review and rollback/recovery plan.
- Prefer extending current NestJS modules; add new modules only when the domain boundary is justified.

## 1. Dependency overview

The previous task-only Mermaid graph is retired because its POS/inventory order and release gates were stale. The phase-level dependency model is in [MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md](MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md) §5. Individual task dependency fields below and the execution sequence at the end of this file are the operative task-level references.

Key dependency chains:

- `SEC-001` → all new sensitive routes and branch-owned operations.
- `FIN-INV-004` → POS, procurement/payables, expenses and payroll posting contracts.
- `CAT-001` → `INV-001` → `POS-001`; `PROC-001` branches from catalogue/inventory; `FIN-AP-001` follows procurement.
- `SCH-001` → `SCH-002` (classes) and `PT-001` (personal training); `VIS-001` adds explicit visit sessions for occupancy and does not gate core access.
- `EVT-001` → `EVT-002` → `NOT-001` and reliable automation consumers.
- `OPS-BACKUP-001` → `DATA-003` production cutover and `REL-001` wider production readiness.
- `ACC-001` is a decision gate for the F-37 cross-currency outstanding-balance policy; it must not be resolved by mixed-currency arithmetic.


---

# EPIC A — GOVERNANCE, BASELINE AND REPOSITORY CONTROL

## DOC-001 — Establish v1.2.1 as the canonical specification
**Priority:** P0 · **Status:** DONE IN MAIN — v1.2.1 is the canonical engineering specification.  
**Dependencies:** none  
**Files:** `docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`, `docs/MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.0-ARCHIVE.md`, `README.md`  
**APIs/UI:** none  
**Tests:** documentation/link review  
**Acceptance:** README identifies v1.2.1 as canonical; v1.0 is preserved as archive and explicitly superseded; no competing current master reference.

## AUD-001 — Reconcile open execution PRs with current main
**Priority:** P0 · **Status:** DONE for historical PRs #6/#7/#8 — accepted work selectively merged and stale source PRs superseded. Newer open PR #75 is tracked separately under UI-004 and remains unresolved.  
**Dependencies:** DOC-001  
**Files:** PR #6/#7/#8 diffs; `.github/workflows/ci.yml`; impacted source/test/docs files  
**APIs/UI:** no new API; PR #6 contains Admin actions and UI tests  
**Tests:** rerun full CI on rebased candidate; compare changed files and behavior against main  
**Acceptance:** each PR is classified as merge, split, close or discard; no duplicate changes; all candidate changes based on current main; no unexplained divergence; no merge until checks and review pass. PR #6 file-by-file reconciliation is recorded in `docs/AUD-001-PR6-RECONCILIATION.md`. PR #10 was merged as `7ed843d`; PR #11 as `8dea506`; PR #12 audit report as `5bd838b`; PR #13 invoice schema as `9ba761e`; and PR #14 invoice runtime as `4f00f64`. PR #7's safe schema/runtime work was ported without its stale stacked history. PR #6 residual UI/observability items remain deferred to UI-001 and OPS-OBS-001. Original PR #6/#7/#8 are closed as superseded; their branch history is retained.

## AUD-002 — Verify working tree and deployment identity
**Priority:** P1 · **Status:** TODO — live `/health/live` and `/health/ready` were documented as 200, but the deployed Render commit SHA has not yet been independently matched to reviewed main. GitHub CI is not deployment identity evidence.  
**Dependencies:** AUD-001  
**Files:** local Codespace/worktree metadata; deployment configuration only if separately authorized  
**APIs/UI:** none  
**Tests:** `git status`, `git rev-parse HEAD`, deployed commit identity check  
**Acceptance:** local worktree state and deployed revision are recorded independently; no claim about either without direct evidence.

---

# EPIC B — SECURITY, AUTHORIZATION AND DATA INTEGRITY

## SEC-001 — Complete branch-scope audit across every endpoint
**Priority:** P0 · **Status:** DONE IN MAIN — current controller inventory audited; PR #16/#17/#22 scope fixes, PR #25 exact route/RBAC policy matrix, PR #26 resource-IDOR regressions and PR #28 attendance/debtor disclosure fixes merged; PR #78 further enforces branch-specific permission narrowing. Ongoing rule: every new/changed route adds scope and negative E2E coverage  
**Dependencies:** AUD-001  
**Files:** `src/auth/staff-scope.ts`, `src/auth/decorators.ts`, `src/common/permissions.ts`, all `src/*/*.controller.ts`, all corresponding services, `test/auth.e2e-spec.ts`, `test/operations.e2e-spec.ts`  
**APIs:** branches, staff, members, leads, plans, subscriptions, payments, cash sessions, check-ins, reports, audit, imports  
**Screens:** all existing Admin tabs and administration forms  
**Tests:** cross-branch GET/POST/PATCH/DELETE-like mutations; role matrix; direct ID access; query branch override; reports/export scope; inactive branch; all-branch role; denied cross-branch attendance disclosure; debtor report journal-entry branch scope  
**Acceptance:** endpoint review and dispositions are recorded in `docs/SEC-001-BRANCH-SCOPE-AUDIT.md`. PR #16 scopes default plan listings and nested staff assignments; PR #17 scopes payment collection by member home branch. PR #22 limits statement rows to visible journal-entry branches and rejects linked subscription/invoice currency or relation mismatches before financial writes; its full CI passed (run `47518077880`). PR #25 adds executable exact route-policy/role-matrix tests and publishes `docs/RBAC-PERMISSION-MATRIX.md` (CI run `47604369589` passed). PR #26 adds cross-branch subscription and cash-session resource IDOR regressions. PR #28 suppresses denied cross-branch attendance identity/balance disclosure and scopes debtor aggregates to visible journal-entry branches; full CI passed on head `17010fc393bedd699da820487127bc803b794362` (run `47606321627`). Complete route × role × branch E2E coverage remains incremental as new endpoints/workflows are added. No RLS is claimed.

## SEC-002 — Formalize permission matrix and permission tests
**Priority:** P1 · **Status:** DONE IN MAIN — exact role matrix, route permission metadata and branch-scope helper tests merged in PR #25; CI passed  
**Dependencies:** SEC-001  
**Files:** `src/common/permissions.ts`, `src/auth/staff-scope.ts`, `src/auth/permissions.spec.ts`, `docs/RBAC-PERMISSION-MATRIX.md`, tests  
**APIs:** all protected operations  
**Screens:** reception, members, leads, finance, reports, imports, administration  
**Tests:** role × action × branch matrix including Owner, Branch Manager, Receptionist, Accountant, Trainer and Kiosk  
**Acceptance:** every endpoint has an explicit access classification (public, member audience, staff-authenticated self/read-only, or permission-protected); all permission-protected routes declare the exact permission set; the role matrix matches code; role changes take effect server-side; no accidental privilege escalation.

## SEC-003 — Audit sensitive actions and verify append-only behavior
**Priority:** P1 · **Status:** DONE IN MAIN — PR #27 merged; full CI passed on `17e56362197be05b3006340ad0ee08fda10b9b6e` (run `47605708538`)  
**Dependencies:** SEC-001  
**Files:** `src/audit/audit.service.ts`, `src/auth/auth.service.ts`, `src/auth/tokens.service.ts`, `src/member-app/member-app.service.ts`, `src/org/org.service.ts`, `src/members/members.service.ts`, `src/members/leads.service.ts`, `src/subscriptions/subscriptions.service.ts`, `src/finance/finance.service.ts`, `test/audit.e2e-spec.ts`, `docs/SEC-003-AUDIT-INTEGRITY-REVIEW.md`  
**APIs:** staff changes, plan/price changes, subscription state, payments/refunds, cash close, manual check-in, imports, exports  
**Screens:** all sensitive confirmation dialogs and audit viewer  
**Tests:** audit actor/role/branch/request ID; nested secret-bearing payload keys rejected centrally; injected audit failure rolls back business writes, token revocation and OTP consumption; DB UPDATE/DELETE rejection — all CI passed  
**Acceptance:** sensitive business mutations and their audit rows commit/rollback together; authentication/session state, OTP consumption and token issuance are atomic; every event records actor, role, entity, branch, request ID and safe metadata; no secrets enter audit payloads; append-only DB guarantee remains effective. Verified by PR #27 and CI run `47605708538`.

## SEC-004 — Authentication/session hardening and recovery decisions
**Priority:** P1 · **Status:** PARTIAL — PR #29 delivered forced password change/session-version baseline; PR #32 completed strict session-version claims, legacy refresh revocation and role/status invalidation; PR #77 strengthened scrypt parameters with rehash-on-login; PR #78 tightened per-branch permission evaluation. Full CI passed in runs `47606698027` and `47607725767`. TOTP MFA, production member OTP provider and OWNER recovery remain release gates  
**Dependencies:** SEC-002  
**Files:** `src/auth/*`, `src/org/org.service.ts`, `prisma/migrations/20261206110000_revoke_legacy_refresh_sessions/`, `admin/app.js`, `docs/SEC-004-AUTH-SESSION-DECISION.md`, `test/auth.e2e-spec.ts`, `test/auth-security.e2e-spec.ts`  
**APIs:** existing `/auth/*`; future password recovery/MFA only after ADR  
**Screens:** login, password change, session-expired states  
**Tests:** throttling, refresh rotation/reuse/concurrency, expired and audience-mismatched refresh, missing session-version claim, disabled/re-enabled user, role/branch change, password change/reset, forced password change, cross-audience session revocation, logout, migration safety  
**Acceptance:** new/admin-reset staff accounts must change temporary passwords; all access tokens require a matching session-version claim; password, role, branch and status changes invalidate old access and all refresh audiences; only /auth/me and /auth/password are available until change; legacy refresh rows are revoked by migration; MFA/recovery decision is explicit; no insecure self-service recovery is exposed. Forced-change controls verified in PR #29; strict version checks, legacy refresh revocation and role/status invalidation verified in PR #32. MFA, provider integration and OWNER recovery remain release gates.

---

# EPIC C — CURRENT CORE AND REGRESSION PROTECTION

## CORE-001 — Preserve multi-currency ledger isolation
**Priority:** P0 · **Status:** DONE IN MAIN; regression protection required  
**Dependencies:** none  
**Files:** `src/finance/ledger.service.ts`, `src/finance/finance.service.ts`, `src/members/members.service.ts`, `src/member-app/member-app.service.ts`, `src/attendance/attendance.service.ts`, `src/subscriptions/subscriptions.service.ts`, `src/reports/reports.service.ts`, `test/operations.e2e-spec.ts`  
**APIs:** member statement, payment/refund, subscription/access, debtor reports  
**Screens:** member statement, payment balance, attendance decision, reports  
**Tests:** SDG/USD isolation, statement running balances, branch currency, debtor grouping, payment/refund effects  
**Acceptance:** already implemented by commits `a1c250f` and `5cca3c9`; CI run `47503250447` succeeded on current HEAD. Do not rebuild; keep tests and add regression tests only if a new uncovered path is found.

## CORE-002 — Complete subscription lifecycle contract
**Priority:** P1 · **Status:** DONE FOR THE CURRENT SUBSCRIPTION MODEL — PR #33 merged; full CI run `47609174012` passed. Keep lifecycle regression tests mandatory for new subscription products/workflows.  
**Dependencies:** SEC-001, CORE-001  
**Files:** `src/subscriptions/subscriptions.controller.ts`, `subscriptions.dto.ts`, `subscriptions.service.ts`, `state.ts`, `test/operations.e2e-spec.ts`, `docs/SUBSCRIPTION-LIFECYCLE-DECISION.md`  
**APIs:** existing `POST /subscriptions` is the unified sale/renewal operation; `GET /subscriptions/:id`, freeze/unfreeze/cancel retain their contracts. No separate renew endpoint.  
**Screens:** member detail, subscription history and actions  
**Tests:** first sale, automatic renewal after latest end, explicit overlap, frozen-subscription renewal guard, unfreeze date extension/overlap rejection, freeze-vs-renewal guard, concurrent sale serialization, idempotency, freeze limits, cancel, payment failure, currency  
**Acceptance:** lifecycle transitions and dates are deterministic; one POST /subscriptions operation handles both first sale and renewal; no overlapping non-cancelled periods; new sales remain blocked until every FROZEN subscription is unfrozen or cancelled; freeze cannot extend into a later sale; unfreeze cannot extend across a legacy later sale; same-member sale/freeze/unfreeze/cancel operations serialize; audit and financial effects remain atomic. Verified in PR #33 (CI run `47609174012`).

## CORE-003 — Complete member management UI/API gaps
**Priority:** P1 · **Status:** DONE FOR CURRENT MEMBER CRUD / TRANSFER / STATEMENT FLOWS — Admin Playwright covers edit, transfer, statement currency labels, create and duplicate-phone failure; PR #58 adds PostgreSQL/NestJS E2E coverage for update validation, duplicate-phone rollback, branch visibility changes, member identity preservation and audit history. Full CI passed. Broader profile capabilities remain future scope, not gaps in the current routes.  
**Dependencies:** SEC-001  
**Files:** `src/members/members.controller.ts`, `members.dto.ts`, `members.service.ts`, `admin/app.js`, tests  
**APIs:** existing member routes; any new route only after gap confirmation  
**Screens:** members list, member detail, edit, transfer, statement  
**Tests:** update, transfer, pagination/search, duplicate phone, branch scope, statement currency; Playwright verifies SDG/USD statement labels, successful member creation and a 409 duplicate-phone response without false success.  
**Acceptance:** each visible member action works end-to-end; current CRUD/transfer/statement reused; statement amounts are never shown without currency; no duplicate profile module.

## CORE-004 — Complete branch/staff administration controls
**Priority:** P1 · **Status:** DONE IN MAIN — PR #34 merged as `fcc2e32be7ec16146b9321963a87f695c8fa3cc1`; full CI run `47630372954` passed  
**Dependencies:** SEC-001, SEC-002  
**Files:** `src/org/org.controller.ts`, `org.dto.ts`, `org.service.ts`, `admin/app.js`, tests  
**APIs:** existing branches/staff routes  
**Screens:** administration → branches/staff/assignments  
**Tests:** edit branch name/address/phone; deactivate/reactivate and active-branch listing; immutable currency/timezone; multi-assignment, role change, branch access, owner protection (E2E + Playwright passed)  
**Acceptance:** owner can edit branch profile and activation state through real API controls; inactive branches are omitted from normal branch selection and remain visible to authorized administration; currency/timezone stay immutable; all branch assignments validated; protected owner/system invariants preserved.

## CORE-005 — Verify current reception and attendance workflows
**Priority:** P1 · **Status:** DONE IN MAIN — PR #35 merged as `782d8b3636a87af896ed9759c7c86186a685621b`; full CI run `47630797379` passed, and main CI run `47631013985` passed  
**Dependencies:** SEC-001  
**Files:** `src/attendance/*`, `src/entitlements/*`, `admin/app.js`, `test/operations.e2e-spec.ts`  
**APIs:** `POST/GET /check-ins`, member QR endpoint  
**Screens:** reception, scanner/manual entry, daily check-in list  
**Tests:** allowed/denied reason, duplicate window, QR expired/reused/invalid, inactive member, no subscription, frozen, sessions exhausted, outstanding balance, wrong branch; E2E assertions verify that expired/no-subscription/inactive/exhausted attempts are persisted in check-in history with the exact reason. PR #35 full CI passed.  
**Acceptance:** each attempt is recorded; the response reason is accurate; repeated scan cannot grant extra access; kiosk remains least-privileged.


## ACC-001 — Decide cross-currency outstanding-balance access policy
**Priority:** P1 · **Status:** DECISION REQUIRED — F-37 is implemented for current same-currency behavior; cross-currency policy must be explicit before broad rollout  
**Dependencies:** CORE-001, CORE-005, FIN-INV-004  
**Files:** `docs/SCOPE.md` or ADR, `src/attendance/*`, `src/finance/*`, `docs/MASTER-FEATURE-CATALOG.md`, E2E tests  
**APIs:** existing `POST /check-ins`; no new endpoint unless the policy requires it  
**Screens:** reception decision reason and member statement  
**Tests:** member has SDG debt and enters an SDG branch; member has USD debt and enters an SDG branch; multiple branch debts in different currencies; owner versus branch staff; no FX rate; no cross-currency sum; exact denial reason and no sensitive cross-branch disclosure  
**Acceptance:** owner chooses and documents whether any outstanding currency blocks access or only the relevant branch currency does. No implicit FX conversion or mixed-currency sum is permitted. The API, UI reason, audit record and E2E tests all follow the same policy.

---

# EPIC D — FINANCE: INVOICES, CREDIT NOTES AND ALLOCATIONS

## FIN-INV-001 — Reconcile and complete invoice implementation candidate
**Priority:** P1 · **Status:** CORE IMPLEMENTATION MERGED (PR #13 schema + PR #14 runtime)  
**Dependencies:** AUD-001, SEC-001, CORE-001  
**Files:** candidate `prisma/schema.prisma`, new invoice migration, `src/finance/invoices.controller.ts`, `invoices.dto.ts`, `invoices.service.ts`, `finance.service.ts`, `ledger.service.ts`, `subscriptions.service.ts`, `test/operations.e2e-spec.ts`  
**APIs:** candidate invoice list/detail/issue, payment allocation, credit note; reconcile exact routes before approval  
**Screens:** invoice list/detail, member financial statement, payment allocation and credit note dialogs (not yet in main)  
**Tests:** schema migration from empty DB, invoice issuance, existing sale migration/backfill, totals, credit note, allocation, over-allocation, over-credit, same-member/currency, concurrency, idempotency, branch IDOR, ledger reconciliation  
**Acceptance:** subscription invoices, FIFO/direct allocations, allocation-aware refunds, credit-note cancellation, immutable documents, branch-scoped reads and permission/idempotency checks are implemented on main. CI passed Prisma migration, lint, typecheck, build, unit and E2E. No production migration or historical backfill. Manual invoice/opening-balance issuance, non-subscription credit notes, tax policy, pagination and printable invoice UI remain separate follow-up scope.

## FIN-INV-003 — Validate linked-subscription payment branch and currency
**Priority:** P1 · **Status:** DONE IN MAIN — PR #22 validates linked subscription/member/invoice branch and currency relationships; CI run `47518077880` passed
**Dependencies:** FIN-INV-001, SEC-001
**Files:** `src/finance/finance.service.ts`, `src/finance/invoices.service.ts`, `test/operations.e2e-spec.ts`
**APIs:** `POST /payments`, `POST /payments/:id/allocations`, invoice detail
**Tests:** subscription belongs to member; sold-at branch is in caller scope; collecting branch currency equals subscription/invoice currency; when invoiceId is supplied it must reference the selected subscription; without invoiceId allocation targets only that subscription invoice; mismatches rejected without journal/payment/receipt side effects; allocation stays branch-scoped and idempotent
**Acceptance:** linked subscription currency equals collecting branch currency; caller is authorized for subscription sold-at branch; optional invoice belongs to same member/currency/subscription; no-invoiceId subscription-linked payment cannot FIFO-allocate to another subscription; cross-branch same-currency collection is allowed only when all involved branches are in caller scope; no FX conversion is implied.

## FIN-INV-002 — Resolve invoice E2E failures and contract disagreements
**Priority:** P1 · **Status:** PARTIAL — original PR #7 failure root cause documented; clean PR #14 E2E passes; remaining feature contracts listed under FIN-INV-001  
**Dependencies:** FIN-INV-001  
**Files:** invoice service, payment service, subscription service, test expectations and fixtures  
**APIs:** invoice, payment, refund, cash session, report endpoints  
**Screens:** finance, invoice, member statement  
**Tests:** reproduce the nine failing E2E cases; classify each as regression, obsolete expectation or implementation defect; add assertions for receipt numbering, access denial, cancellation/refund, cash drawer and report totals  
**Acceptance:** original stacked-branch failures are classified in `docs/AUD-001-PR7-RECONCILIATION.md`; clean current-main implementation passes full E2E. Remaining invoice feature scope must be added with explicit contracts and tests, not inferred from unused enums/permissions.

## FIN-INV-005 — Invoice and payment allocation UI
**Priority:** P1 · **Status:** PARTIAL — PR #37 merged payment detail, server-calculated unallocated amount, manual allocation and allocation reversal UI (full CI and main CI passed). PR #38 merged the browser-printable immutable invoice copy using the existing detail API; full CI and browser verification passed. Manual invoice issue, credit-note issue and server-generated PDF remain out of scope until backend contracts are designed.  
**Dependencies:** FIN-INV-001, UI-001  
**Files:** `admin/app.js` initially or React app after ADR; finance API clients/components  
**APIs:** invoice list/detail/issue, payment detail/allocation/reversal, credit note, member statement  
**Screens:** finance invoices, member account, payment detail/allocation  
**Tests:** PR #37 Playwright allocation/reversal flow; PR #38 Playwright invoice print content/action; partial payment; unallocated credit; over-allocation; wrong currency; forbidden action; server-calculated unallocated amount  
**Acceptance:** issued invoices remain immutable; payment detail exposes unallocated balance by currency from backend; allocation/reversal refresh server truth; invoice print is read-only and prints persisted source values with currency; all financial mutations are permissioned, idempotent and audited. Manual invoice/credit-note issue and server-generated PDF require separate backend/API and tax-policy decisions.

## FIN-INV-004 — Financial reconciliation and tax-ready schema verification
**Priority:** P1 · **Status:** PARTIAL — trial-balance aggregation by journal-entry currency and its per-branch/per-currency balancing E2E regression are already in main. Remaining scope is invoice-to-ledger reconciliation, member receivable reconciliation across payments/credits/refunds, and the tax activation/effective-date policy; tax remains zero until approved.  
**Dependencies:** FIN-INV-001  
**Files:** `src/reports/reports.service.ts`, `test/operations.e2e-spec.ts`, `docs/ARCHITECTURE.md`, new `docs/TRIAL-BALANCE-CURRENCY-DECISION.md`, finance docs, invoice/ledger services, SQL constraints  
**APIs:** statements and trial balance  
**Screens:** member statement and financial reports  
**Tests:** trial balance per branch/currency; per-member/per-currency reconciliation; tax zero today; effective-date tax activation test fixture  
**Acceptance:** trial balance totals never mix currencies and each branch/currency group independently balances; ledger = invoice balances - credits - payments + refunds under documented accounting conventions; tax remains zero until separately approved.

---

# EPIC E — API CONTRACTS AND DEVELOPER EXPERIENCE

## API-001 — Publish OpenAPI from actual controllers
**Priority:** P1 · **Status:** DONE — PR #21 merged as `13442d8`; OpenAPI 3.1 for 63 routes and CI drift checker pass
**Dependencies:** SEC-001, FIN-INV-001
**Files:** `docs/openapi.json`, `docs/API-CONTRACT-CATALOG.md`, `scripts/verify-openapi-routes.cjs`, `package.json`, `.github/workflows/ci.yml`, actual DTOs/controllers
**APIs:** all 63 routes discovered from current NestJS controller decorators on baseline `da7cf616`
**Screens:** developer-facing contract; Admin/member/staff clients consume the same routes
**Tests:** `npm run api:verify` parses controller decorators using the already-installed TypeScript compiler API and compares route methods/paths, auth audience and permission metadata with OpenAPI; CI runs it
**Acceptance:** no invented endpoints; every actual controller route appears once; auth and permissions match decorators; request DTO constraints are represented; broad response schemas are explicitly labeled incomplete. Full typed response models, stable error envelope, runtime Swagger UI and versioning remain open follow-ups.

## API-002 — Standardize error envelopes and pagination/filtering
**Priority:** P1 · **Status:** DONE IN MAIN — error envelope PR #23 and pagination PR #24 merged; CI passed on both
**Dependencies:** API-001
**Files:** `src/common/api-exception.filter.ts` (merged PR #23), `src/app.setup.ts` (merged), `src/common/pagination.ts`, list DTOs/services/controllers, `admin/app.js`, OpenAPI error/page schemas
**APIs:** all exception responses; high-volume list/search/report endpoints
**Screens:** all Admin screens and future mobile clients
**Tests:** stable codes and envelope for validation/auth failures; preserve legacy message keys; request ID echo; pagination totals, multiple pages, max pageSize and branch filters added for high-volume lists; PR #24 full CI passed (run `47520364821`)
**Acceptance:** exception responses use statusCode/code/message/error/timestamp/path/method/requestId; validation details structured; 5xx redacted; legacy Admin parsing compatible. High-volume lists use page/pageSize/total/items with bounded pageSize and server-side branch filtering. Small reference lists and bounded reports remain intentionally unpaginated; sorting is server-defined, not client-controlled.

## API-004 — Typed response DTOs and OpenAPI response parity
**Priority:** P1 · **Status:** DONE — all 63 current OpenAPI operations are inventoried and every JSON success response has an endpoint-specific schema; no success response uses the generic `SuccessPayload` or `PageResult` placeholders. Coverage was completed incrementally by PRs #56/#60 (reports), #63 (members), #64 (finance/invoices), #66 (plans/subscriptions), #67 (leads/attendance), #68 (branches/staff), #69 (auth/member app/health), and #70 (audit/imports). The 204 endpoints correctly have no response body. CI runs `npm run api:verify` and asserts the typed response refs and pagination contracts.
**Dependencies:** API-001, API-002, REP-001
**Files:** `src/reports/reports.response.ts`, `src/members/members.response.ts`, `src/finance/finance.response.ts`, `src/finance/invoices.response.ts`, corresponding services/controllers, `docs/openapi.json`, `scripts/verify-openapi-routes.cjs`
**Tests:** report/member/finance E2E plus Playwright; `npm run api:verify` asserts each typed response reference and pagination schema.
**Acceptance:** typed contract matches runtime response; mixed currencies are never represented by an unlabelled scalar; remaining controllers are migrated endpoint-by-endpoint without global schema assumptions.

## API-003 — Define versioning and compatibility policy
**Priority:** P2 · **Status:** DONE — decision recorded in docs/API-VERSIONING-DECISION.md and linked from the API Contract Catalog; PR #59 merged at `e485ec184bb88a5d1f67be11a41bfff09d60f03a`. Current unprefixed routes remain stable; a future major prefix is gated on independently deployed clients and a concrete breaking-change need.
**Dependencies:** API-001  
**Files:** docs/API-VERSIONING-DECISION.md, docs/API-CONTRACT-CATALOG.md, docs/openapi.json; runtime routing only when the version-introduction gate passes  
**APIs:** current Admin routes; future Member/Staff public API  
**Screens:** future mobile release compatibility  
**Tests:** npm run api:verify remains the current route/auth/permission drift gate; client-specific OpenAPI contract tests are required when independently released clients are introduced.
**Acceptance:** versioning is introduced only with a documented client compatibility need; current routes are not renamed gratuitously; breaking changes have parallel-version support and a published sunset plan.

---

# EPIC F — ADMIN UI REAL FUNCTIONALITY

## UI-001 — Reconcile all existing Dashboard controls against Backend
**Priority:** P0 · **Status:** PARTIAL — member/invoice/staff/payment flows, audit viewer, trial-balance screen, cash-session history, core-list empty states, and accessible retryable initial-load errors are implemented in main. PR #72 adds cross-screen Playwright coverage for retry after 403 on reception, members, leads, payments, invoices, audit, reports and administration (CI run `47739470298` passed). Remaining gaps: manual invoice/credit-note issue until backend write contracts exist, per-form and offline states, exhaustive role/viewport coverage, and final action-by-action reconciliation.  
**Dependencies:** AUD-001, SEC-001  
**Files:** `admin/app.js`, `admin/index.html`, `admin/styles.css`, controllers/services, new `test/ui/*` from PR #6  
**APIs:** current routes used by Reception, Members, Leads, Cash/Payments, Invoices, Reports, Import and Administration  
**Screens:** current screen inventory is recorded in `docs/DASHBOARD-SCREEN-MAP.md`; audit in `docs/UI-001-ADMIN-CONSOLE-AUDIT.md`  
**Tests:** PR #19 covers member edit/transfer and invoice list/detail; PR #30 covers multi-branch staff assignments; PR #37 covers payment allocation/reversal; PR #38 covers invoice print; main CI covers audit-log filters/pagination/safe payload detail and PR #41 covers trial-balance account rows and debit/credit status. PR #42 covers branch-scoped cash-session history and expected/counted/difference display. PR #43 verifies explicit empty states for reception, member search, leads and payments. This PR verifies the accessible retry action after a report permission error. Expired session, permission denial, empty/error states and every action still need broader coverage.  
**Acceptance:** selected-branch member search/pagination, member edit/transfer, invoice list/detail, report branch filters, staff role filtering and multi-assignment editing are implemented. UI-001 remains partial until all visible controls and error states are covered and missing workflows are either implemented or explicitly marked planned.

## UI-002 — Complete screen map and action catalog
**Priority:** P1 · **Status:** DONE FOR CURRENT MAIN INVENTORY — Dashboard screen map and Admin action/API catalog are present; DOC-006 documents 11 current end-to-end workflows and DOC-007 traces all 50 catalog features to APIs, permissions, models, screens/actions and test suites. This closes documentation/traceability scope, not implementation gaps tracked by UI-001/UI-004 or the future mobile epics.  
**Dependencies:** UI-001  
**Files:** `docs/DASHBOARD-SCREEN-MAP.md`, `docs/ADMIN-ACTION-CATALOG.md`, `docs/REQUIREMENTS-TRACEABILITY.md`, `docs/END-TO-END-WORKFLOWS.md`  
**APIs/UI:** all current screens and actions  
**Tests:** doc-to-code route check/manual review  
**Acceptance:** current screen/action IDs and API links are recorded in `docs/DASHBOARD-SCREEN-MAP.md` and `docs/ADMIN-ACTION-CATALOG.md`; missing screens are marked planned, not implemented. Requirement-level traceability and exhaustive role/state browser coverage remain.

## UI-003 — Decide React + Tailwind migration architecture
**Priority:** P1 · **Status:** DECISION RECORDED — React + TypeScript + Vite + Tailwind target merged in PR #11; runtime migration not started  
**Dependencies:** UI-001, API-001  
**Files:** ADR, `docs/FRONTEND-DESIGN-SYSTEM.md` candidate in PR #8, frontend workspace config  
**APIs:** current API contracts; no API redesign required solely for UI migration  
**Screens:** existing seven tabs, phased replacement  
**Tests:** build, component, visual regression and Playwright E2E  
**Acceptance:** choose incremental React migration or maintain vanilla JS with explicit rationale; define routing, state, forms, API client, RTL/LTR, design tokens and coexistence; do not claim React exists until shipped.

## UI-004 — Implement complete report filters and exports
**Priority:** P2 · **Status:** PARTIAL — PR #75 is open with the configurable expiring-window filter; review found the heading remains fixed at seven days when another window is selected. Fix and verify the heading/test before merging; the candidate is not in main.  
**Dependencies:** REP-001, SEC-001  
**Files:** `src/reports/*`, UI, export service  
**APIs:** report filters and export endpoints after contracts defined  
**Screens:** reports  
**Tests:** date/timezone, branch, currency, permission, export consistency  
**Acceptance:** on-screen and exported totals match; currency is grouped; scope enforced.

---

# EPIC G — MEMBER AND STAFF APPLICATIONS

## MOB-M-001 — Define Member App contract and screen flows
**Priority:** P2 · **Status:** PARTIAL — member endpoints are included in OpenAPI; dedicated app screen map and provider readiness remain  
**Dependencies:** API-001, SEC-001, CORE-002  
**Files:** `src/member-app/*`, `docs/MEMBER-APP-SCREEN-MAP.md`, future Flutter workspace  
**APIs:** existing `/member/*`; add only approved gaps  
**Screens:** login/OTP, home, membership, QR, visits, booking, payments, notifications, profile  
**Tests:** API contract, auth audience, member ownership, expiry, OTP sender disabled behavior  
**Acceptance:** screen map covers real API and unavailable-provider states; no claim of app delivery until Flutter app exists.

## MOB-M-002 — Build Flutter Member App
**Priority:** P2 · **Status:** TODO  
**Dependencies:** MOB-M-001, API-001, AUTH provider decision  
**Files:** new `apps/member/` or approved mobile workspace, shared client contracts  
**APIs:** member auth/profile/QR/visits and later booking/payment APIs  
**Screens:** all member screens  
**Tests:** Flutter unit/widget/integration tests; backend E2E; QR replay/expiry  
**Acceptance:** authenticated member can complete supported journeys; no business rule duplicated client-side; Arabic/English and session recovery work.

## MOB-M-003 — Configure OTP delivery provider
**Priority:** P2 · **Status:** BLOCKED on provider decision/credentials  
**Dependencies:** MOB-M-001  
**Files:** `src/member-app/otp-sender.ts`, config/env, provider adapter tests  
**APIs:** OTP request/verify  
**Screens:** OTP login  
**Tests:** provider success/failure/timeout/rate-limit/duplicate request; no code logging  
**Acceptance:** delivery provider is explicitly selected and tested in non-production; disabled state is honest; secrets managed outside repository. WhatsApp is a later owner preference, not assumed available.

## MOB-S-001 — Define Staff App role workflows
**Priority:** P2 · **Status:** PARTIAL — shared staff endpoints and permission metadata are catalogued; role workflow map remains  
**Dependencies:** API-001, SEC-002, UI-001  
**Files:** `docs/STAFF-APP-SCREEN-MAP.md`, future Flutter workspace  
**APIs:** member lookup, attendance, subscriptions, bookings, class sessions, tasks  
**Screens:** login, branch selection, member lookup, check-in, schedule, tasks  
**Tests:** role/branch matrix, workflow contracts  
**Acceptance:** every role sees only authorized workflows; APIs are shared with Admin.

## MOB-S-002 — Build Flutter Staff App
**Priority:** P3 · **Status:** TODO  
**Dependencies:** MOB-S-001  
**Files:** new `apps/staff/`  
**APIs:** approved Staff APIs  
**Screens:** defined in MOB-S-001  
**Tests:** Flutter and backend E2E  
**Acceptance:** real staff workflows complete with branch-safe permissions and recoverable offline/network states.

---

# EPIC H — EVENTS, NOTIFICATIONS AND AUTOMATION

## EVT-001 — Define domain event catalog
**Priority:** P1 · **Status:** CONTRACTS DEFINED — PR #61 merged `docs/EVENT-CATALOG.md` with the versioned envelope, event types, source transactions, aggregate, minimal payload, candidate consumers, idempotency/order rules, retry/dead-letter behavior, PII boundaries and source-of-truth invariants. Runtime publishers and delivery remain explicitly absent; EVT-002 owns implementation.
**Dependencies:** API-001, FIN-INV-001  
**Files:** `docs/EVENT-CATALOG.md`; runtime files are part of EVT-002 only  
**APIs:** internal contracts; no public endpoint required  
**Screens:** event status admin only if justified  
**Tests:** schema/version tests become required with EVT-002 implementation  
**Acceptance:** each proposed event has producer transaction, consumer, payload, version, trigger, retry and idempotency contract; no message is claimed as published before outbox implementation.

## EVT-002 — Implement transactional outbox/inbox
**Priority:** P1 · **Status:** TODO  
**Dependencies:** EVT-001  
**Files:** Prisma schema/migration, event module, worker/dispatcher  
**APIs:** internal  
**Screens:** operational monitoring only if justified  
**Tests:** transaction rollback, retry, duplicate delivery, poison message, ordering where required  
**Acceptance:** committed domain transaction cannot lose its required event; consumers are idempotent; no queue introduced without operational plan.

## NOT-001 — Notification preferences, templates and delivery
**Priority:** P2 · **Status:** TODO / OTP adapter only  
**Dependencies:** EVT-001, EVT-002, provider decisions  
**Files:** notification module, schema, templates, provider adapters  
**APIs:** member/staff notification preferences and delivery status  
**Screens:** notification center/preferences  
**Tests:** opt-in/out, retry, provider errors, dedupe, locale, no sensitive leakage  
**Acceptance:** notifications are traceable and never treated as transaction confirmation.

## AUTO-001 — Background reminders and scheduled tasks
**Priority:** P2 · **Status:** TODO  
**Dependencies:** EVT-002, NOT-001  
**Files:** scheduler/worker module, config, tests  
**APIs:** internal job contracts  
**Screens:** automation configuration later  
**Tests:** timezone, duplicate execution, retries, missed run recovery  
**Acceptance:** expiring-subscription reminders and cleanup jobs run idempotently; job scheduler choice justified.

---

# EPIC I — SCHEDULING, CLASSES AND TRAINING

## SCH-001 — Shared scheduling domain and schema
**Priority:** P2 · **Status:** TODO  
**Dependencies:** SEC-001, API-001  
**Files:** new `src/scheduling/`, Prisma schema/migration, `docs/DOMAIN-RELATIONSHIP-MAP.md`  
**APIs:** availability, schedules, resources, reservations  
**Screens:** admin calendar and staff schedule  
**Tests:** overlap, timezone, capacity, concurrent reservation, branch scope  
**Acceptance:** scheduling invariants enforced server/database side; no double booking.

## VIS-001 — Explicit gym visit sessions and occupancy
**Priority:** P3 · **Status:** TODO — future analytics/operations feature; not a release blocker for core access  
**Dependencies:** CORE-005, SEC-001, API-001  
**Files:** attendance domain extension or separate visit-session module after ownership review, Prisma schema/migration, reports  
**APIs:** open visit, close visit, visit history, occupancy summary  
**Screens:** reception visit status and future occupancy dashboard  
**Tests:** duplicate entry, out-of-order exit, timeout/abandoned visit, branch timezone, cross-branch member, concurrency, staff correction/audit  
**Acceptance:** access decisions remain immutable allow/deny records; a separate visit session tracks entry and exit. Occupancy is calculated from explicit active visit sessions and a documented timeout/reconciliation policy, never inferred from a QR decision alone.

## SCH-002 — Group classes, capacity and waitlist
**Priority:** P2 · **Status:** TODO  
**Dependencies:** SCH-001, EVT-001  
**Files:** scheduling/classes services/controllers/DTOs  
**APIs:** class CRUD, schedule, reserve, cancel, waitlist  
**Screens:** dashboard classes, member booking, staff attendance  
**Tests:** full capacity, cancellation window, waitlist promotion, no-show, duplicate booking  
**Acceptance:** a member can reserve/cancel and staff can record attendance through shared rules.

## PT-001 — Trainer profiles and personal training
**Priority:** P2 · **Status:** TODO  
**Dependencies:** SCH-001, CORE-002  
**Files:** trainer/services/controllers/schema, member/staff contracts  
**APIs:** trainer profile, availability, PT booking, session completion  
**Screens:** trainer admin, staff schedule, member PT  
**Tests:** trainer availability, entitlement/payment, cancellation, attendance  
**Acceptance:** each session links member, trainer, branch, entitlement/payment and audit.

---

# EPIC J — PRODUCT CATALOG, COMMERCE, INVENTORY, PROCUREMENT AND EXPENSES

## CAT-001 — Product and service catalogue foundation
**Priority:** P2 · **Status:** TODO  
**Dependencies:** SEC-001, API-001  
**Files:** new `src/catalog/`, Prisma schema/migration, catalogue contract documentation  
**APIs:** product/service categories, SKU/barcode, branch price lists, tax classification  
**Screens:** catalogue administration  
**Tests:** duplicate SKU scope, price validity/effective dates, branch scope, currency and tax-class validation  
**Acceptance:** catalogue owns product/service identity and pricing metadata; it does not own stock quantity, POS sale or ledger posting. It is reusable by POS, inventory, procurement and bookable services.

## INV-001 — Inventory movement engine
**Priority:** P2 · **Status:** TODO  
**Dependencies:** CAT-001, SEC-001  
**Files:** new `src/inventory/`, Prisma schema/migrations  
**APIs:** stock locations, movements, reservations, counts, adjustments, transfers  
**Screens:** inventory list, stock movement, count/adjustment  
**Tests:** negative stock policy, concurrent reservation/consumption, transfer, adjustment approval, branch scope  
**Acceptance:** stock changes are traceable movements; no silent quantity overwrite; stock is not stored as an unprotected editable quantity.

## POS-001 — Point of sale and retail transactions
**Priority:** P2 · **Status:** TODO  
**Dependencies:** CAT-001, INV-001, FIN-INV-004, SEC-001  
**Files:** new `src/pos/`, sale/return models, ledger and invoice application integration  
**APIs:** cart validation, sale, return, receipt and sale history  
**Screens:** POS terminal, receipt, sale history  
**Tests:** price tampering, stock race, discount permission, payment failure, duplicate sale, ledger and invoice reconciliation  
**Acceptance:** a completed sale atomically coordinates sale record, stock movement, payment/invoice and LedgerService posting; retries cannot duplicate any effect.

## PROC-001 — Suppliers, purchase orders and receiving
**Priority:** P3 · **Status:** TODO  
**Dependencies:** CAT-001, INV-001, FIN-INV-004  
**Files:** new `src/procurement/`, supplier and purchase schema  
**APIs:** suppliers, purchase requests/orders, partial/full receiving, supplier returns  
**Screens:** procurement and receiving  
**Tests:** partial receiving, return, duplicate receipt, quantity/cost variance, branch scope  
**Acceptance:** received goods create inventory movements; supplier invoice and payable settlement remain behind FIN-AP-001 until their accounting contract is approved.

## FIN-AP-001 — Supplier payables and vendor settlement
**Priority:** P3 · **Status:** TODO  
**Dependencies:** PROC-001, FIN-INV-004  
**Files:** finance payable services/models, procurement integration, account mapping and decision record  
**APIs:** supplier bills, payable ageing, vendor payments and reconciliation  
**Screens:** supplier account and payable review  
**Tests:** invoice/receipt matching, currency, duplicate settlement, reversal, ledger reconciliation  
**Acceptance:** supplier obligations are distinct from member receivables; all postings use LedgerService and reconcile by supplier, branch and currency.

## EXP-001 — Expense management
**Priority:** P2 · **Status:** TODO  
**Dependencies:** FIN-INV-004, SEC-002  
**Files:** finance expense domain or dedicated expense module after ownership decision  
**APIs:** expense draft, approval, attachment, posting and reversal  
**Screens:** expense entry, approval and expense reports  
**Tests:** approval separation, attachment authorization, currency, idempotency and ledger posting  
**Acceptance:** expense records are not journal entries by themselves; only approved expenses post through LedgerService with audit and supporting evidence.

---

# EPIC K — HR AND OPERATIONS

## HR-001 — Staff profile and operational records
**Priority:** P2 · **Status:** PARTIAL foundation (User/StaffAssignment only)  
**Dependencies:** SEC-002  
**Files:** org domain and new HR module/schema after design  
**APIs:** employee profile, employment status, shift, leave  
**Screens:** HR/staff profile  
**Tests:** branch assignment, role change, leave approval, privacy  
**Acceptance:** employee business profile is not conflated with login identity.

## HR-002 — Employee attendance and shifts
**Priority:** P3 · **Status:** TODO  
**Dependencies:** HR-001  
**Files:** HR module, schedule integration  
**APIs:** clock-in/out, shifts, timesheets  
**Screens:** staff attendance and manager review  
**Tests:** timezone, shift overlap, duplicate punches, corrections/audit  
**Acceptance:** employee attendance is distinct from member attendance.

## HR-003 — Payroll and payout integration
**Priority:** P3 · **Status:** TODO  
**Dependencies:** HR-001, FIN-INV-004 and approved jurisdiction/payroll policy  
**Files:** payroll module and LedgerService integration  
**APIs:** payroll periods, calculation, approval, payment  
**Screens:** payroll approval and history  
**Tests:** decimal calculation, approval roles, duplicate payout, ledger  
**Acceptance:** no payroll disbursement bypasses LedgerService.

## OPS-001 — Maintenance, incidents and daily operations
**Priority:** P3 · **Status:** TODO  
**Dependencies:** HR-001  
**Files:** operations module, schema, audit  
**APIs:** task/maintenance/incident lifecycle  
**Screens:** tasks, equipment maintenance, shift handover  
**Tests:** assignment, status, due date, branch scope, audit  
**Acceptance:** operational work orders are assignable, trackable and auditable.

---

# EPIC L — REPORTING, FILES AND CUSTOMER DATA

## REP-001 — Reporting catalog and calculation contracts
**Priority:** P1 · **Status:** DONE — merged via PR #50 at `42267311d232f35e338c13bfbe625a967edcf389`. Revenue is grouped by journal-entry currency and collections by payment currency; scalar compatibility fields remain limited to the branch home currency. Admin report rows display separate currency buckets.
**Dependencies:** FIN-INV-001, SEC-001
**Files:** `src/reports/reports.service.ts`, `test/operations.e2e-spec.ts`, `admin/app.js`, `test/ui/admin.spec.cjs`, `docs/DASHBOARD-SCREEN-MAP.md`, `docs/MASTER-FEATURE-CATALOG.md`
**APIs:** `GET /reports/summary` (adds `revenueByCurrency` and `collectionsByCurrency`; existing scalar fields retained for branch home currency)
**Tests:** E2E fixture inserts a USD revenue journal entry in an SDG branch and asserts independent currency buckets; browser test verifies report currency labels and values.
**Acceptance:** no scalar amount combines unlike currencies; currency dimensions remain visible in the Admin report. Verified by PR #50 CI, E2E and browser tests; merged at `42267311d232f35e338c13bfbe625a967edcf389`.

## REP-002 — Export pipeline
**Priority:** P2 · **Status:** TODO  
**Dependencies:** REP-001, SEC-002  
**Files:** report export service, storage adapter if large files  
**APIs:** CSV/XLSX/PDF exports  
**Screens:** report export controls  
**Tests:** filters, permission, large result, encoding/RTL, currency  
**Acceptance:** exported values equal filtered report results and export actions are audited.

## DATA-001 — Files and media management
**Priority:** P2 · **Status:** TODO  
**Dependencies:** SEC-001, privacy/retention ADR  
**Files:** storage adapter, file metadata schema, upload validation  
**APIs:** upload, download, delete/archive access  
**Screens:** member documents/profile image  
**Tests:** MIME/size, malware policy, signed URL expiry, IDOR, retention  
**Acceptance:** files are private, authorized, size/type restricted and never stored as public unguarded assets.

## DATA-002 — Person registry, duplicate resolution and consent decision
**Priority:** P2 · **Status:** DECISION REQUIRED  
**Dependencies:** DATA-001, MOB-M-001  
**Files:** ADR, possible `src/people/`, schema only after approved migration plan  
**APIs:** merge/identity mapping only if approved  
**Screens:** duplicate review/consent  
**Tests:** identity collision, audit, referential integrity  
**Acceptance:** do not import a second operational core from SaaS; choose incremental identity mapping or retain current User/Member model with explicit rationale.

## DATA-003 — Production data migration and cutover
**Priority:** P1 · **Status:** TODO — required only when importing legacy member/subscription/financial data before wider rollout  
**Dependencies:** OPS-BACKUP-001, CORE-001, CORE-002, current CSV import verification  
**Files:** `src/imports/*`, import templates/mapping docs, validation scripts and cutover runbook  
**APIs:** existing dry-run/import contract; add a batch/job API only if measured file size requires it  
**Screens:** import preview, duplicate review and reconciliation summary  
**Tests:** phone normalization, duplicate detection, branch/currency mapping, subscription dates/sessions, opening balances through LedgerService, idempotent re-run, all-or-nothing batch behavior and rollback  
**Acceptance:** source data is profiled and mapped; dry-run is reviewed; duplicates are resolved explicitly; no direct production SQL writes are used for business records; imported counts and opening balances reconcile by branch/currency; backup is verified before cutover; owner signs off the final reconciliation and rollback window.

---

# EPIC M — DEVICES AND OFFLINE INTEGRATION

## DEV-001 — Device compatibility and adapter specification
**Priority:** P3 · **Status:** TODO  
**Dependencies:** ACC workflows, API-001  
**Files:** device docs, adapter interface  
**APIs:** internal device gateway contract  
**Screens:** device management/health  
**Tests:** protocol simulation, auth, disconnect, invalid command  
**Acceptance:** each exact device model/protocol is verified before implementation.

## DEV-002 — GymBridge-Agent and offline synchronization
**Priority:** P3 · **Status:** TODO  
**Dependencies:** DEV-001, EVT-002, MOB-S-001  
**Files:** new agent workspace, SQLite schema, sync contract  
**APIs:** authenticated sync endpoints  
**Screens:** device/connection status  
**Tests:** offline queue, duplicate replay, retry, conflict, clock skew, data expiry  
**Acceptance:** bounded offline policy, auditable reconciliation and no unlimited local access authorization.

## INT-001 — Keep the separate SaaS repository out of this product scope
**Priority:** OUT OF SCOPE · **Status:** BOUNDARY ONLY — no implementation task in `arimasgym`  
**Dependencies:** none  
**Files:** this boundary note only; no integration adapters or shared schema  
**APIs:** none  
**Screens:** none  
**Tests:** no runtime integration tests are required because no integration is planned  
**Acceptance:** `arimasgym` remains a single-organization, multi-branch operational system; no `tenant_id`, `GymInstance`, tenant provisioning, SaaS billing or cross-repository runtime dependency. Revisit only if the owner creates a separate explicit scope decision.

---

# EPIC N — OBSERVABILITY, BACKUP AND RELEASE

## OPS-OBS-001 — Structured logging, metrics and error tracking
**Priority:** P1 · **Status:** PARTIAL — health/readiness and request correlation exist; structured logs, error tracking and actionable alerts are not yet evidenced as complete. PR #6 has historical candidate observability additions; re-evaluate against current main before reuse.  
**Dependencies:** AUD-001  
**Files:** `src/app.setup.ts`, `src/common/`, config, CI, deployment configuration  
**APIs:** health/readiness and internal metrics endpoint if approved  
**Screens:** operations/health view only if needed  
**Tests:** request correlation, redaction, health dependencies, alert simulation  
**Acceptance:** structured safe logs, request IDs, error tracking and actionable alerts; secrets and sensitive PII redacted.

## OPS-BACKUP-001 — Backup and restore proof
**Priority:** P0 RELEASE GATE · **Status:** NOT VERIFIED  
**Dependencies:** deployment/provider access and explicit operational plan  
**Files:** backup runbook/configuration outside repository secrets; docs/operations  
**APIs/UI:** none  
**Tests:** scheduled backup evidence, restore into isolated database, row/schema verification, RPO/RTO measurement  
**Acceptance:** a real backup exists and a restore has been successfully rehearsed before wider production rollout, production data cutover or expansion of valuable member/financial data. SCOPE S-8 records the owner's temporary deferral for the limited current pilot; this is an acknowledged risk, not evidence of hardened readiness. Do not change the provider plan or production settings without separate authorization.

## REL-001 — Production readiness and release gate
**Priority:** P0 RELEASE GATE · **Status:** TODO  
**Dependencies:** all P0/P1 critical tasks, OPS-BACKUP-001  
**Files:** release checklist, CI, deployment runbook  
**APIs/UI:** all production flows  
**Tests:** full CI, smoke tests, restore drill, security review, load/performance, E2E  
**Acceptance:** no unresolved P0 security/financial defect; backup/restore proven; monitoring active; migration/release rollback documented; no unsupported feature advertised as available.

---


---

# EPIC P — AI PLATFORM AND CORE REVIEW (TARGET; NOTHING IMPLEMENTED)

Source: [AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md](AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md). Product AI = full strategic direction with staged use-case releases; Development Agents = controlled; Provider Strategy = agnostic. Core changes are allowed only when evidence proves measurable benefit and preserves integrity/compatibility. All tasks below remain TODO unless a status is explicitly recorded with evidence.

| ID | Task | Dependencies | Priority | Primary files / evidence |
|---|---|---|---|---|
| AI-ARCH-001 | Record target AI architecture, authority boundaries and provider-neutral design | Owner decisions | P0 | AI architecture; master plan; master spec |
| AUD-BASE-001 | Reconcile current main, open PRs (#75, #82, #83) and the local worktree | Current main | P0 | [PR reconciliation 2026-12-07](PR-RECONCILIATION-2026-12-07.md), PR diffs, main SHA |
| CORE-ARCH-001 | Review module boundaries, dependency direction and data ownership; identify only evidence-backed refactors | AUD-BASE-001 | P0 | Domain map, module graph, tests |

**AUD-BASE-001 status: PARTIAL (2026-12-07).** GitHub main/PR metadata, diffs, changed-file inventories, comparisons and available CI runs were reconciled in [PR-RECONCILIATION-2026-12-07.md](PR-RECONCILIATION-2026-12-07.md). Local worktree inspected on 2026-12-07 (report §8): an unpushed 6-commit stack (Stage 0, OPS-BACKUP-001, OPS-OBS-001, SEC-004b, SEC-005, OPS-RUNBOOK) and 3 documentation conflicts with #82/#83 are recorded. Remaining before DONE: review of #82 and #83.
| CORE-SEC-001 | Verify authentication, per-branch RBAC, report scope and IDOR protections end-to-end | CORE-ARCH-001 | P0 | RBAC matrix, auth/scope services, negative E2E |
| CORE-FIN-001 | Obtain explicit accounting decision on sale-time vs deferred subscription revenue and review ledger invariants | CORE-ARCH-001 | P0 | Financial architecture, ledger tests; no migration before decision |
| AI-SEC-001 | Approve data classification, minimum context, provider contract/privacy review, redaction, retention/deletion and prompt-injection controls | AI-ARCH-001 | P0 | Data policy and provider assessment; no production data before approval |
| AI-USE-001 | Specify Management Assistant v1 as read-only; define supported questions, exclusions, user roles and pilot workload | AUD-BASE-001, CORE-SEC-001 | P0 | Use-case specification and owner-approved evaluation questions |
| AI-DATA-001 | Map supported questions to existing report services/read models; define branch, currency, date and timezone semantics | AI-USE-001, CORE-SEC-001 | P0 | Source-to-answer mapping; no direct SQL |
| AI-API-001 | Design internal Gateway/provider/output contracts and proposed endpoint only if required by AI-USE-001 | AI-SEC-001, AI-DATA-001 | P1 | Contract tests; OpenAPI proposal remains non-authoritative until implementation |
| AI-PROV-001 | Implement first provider adapter behind neutral interface after provider assessment | AI-API-001, AI-SEC-001 | P1 | Adapter contract tests; provider failure tests |
| AI-EVAL-001 | Build fixed evaluation set and score correctness, leakage, unsupported claims, latency and cost | AI-USE-001, AI-DATA-001 | P1 | Reproducible dataset, baseline and evaluation report |
| AI-GW-001 | Implement bounded Gateway in NestJS Modular Monolith with timeout, limits, kill switch and safe degradation | AI-API-001, AI-SEC-001 | P1 | Unit/integration tests; core regression |
| AI-PILOT-001 | Pilot read-only Management Assistant using approved aggregate reports only | AI-GW-001, AI-PROV-001, AI-EVAL-001, AI-DATA-001 | P1 | Pilot report; owner approval; operational evidence |
| AI-AUD-001 | Add minimal AI-specific audit metadata, separate logically from operational AuditLog and ledger | AI-PILOT-001 design, AI-SEC-001 | P1 | Redaction, access and retention tests |
| AI-DEV-001 | Define isolated development-agent environment and repository permissions | AUD-BASE-001 | P2 | Threat model and permission test |
| AI-DEV-002 | Enable agent-assisted code/test/PR workflow with mandatory human review and no self-merge/deploy | AI-DEV-001 | P2 | PR policy and audit evidence |
| AI-BI-001 | Expand to additional BI use cases only after separate scope and evaluation approval | AI-PILOT-001 | P2 | New use-case specification and metrics |
| AI-CRM-001 | CRM suggestions/drafts only after consent, data policy and approval design | AI-PILOT-001, AI-SEC-001 | P2 | Separate consent and messaging tests |
| AI-FIN-001 | Read-only finance explanations only after CORE-FIN-001 and data classification approval | CORE-FIN-001, AI-PILOT-001 | P2 | Reconciliation fixtures and negative permission tests |

**First-release success targets (proposed, not measured):** ≥99% exact numeric agreement on the approved evaluation set; zero cross-branch disclosures; zero invented numeric values; source/branch/date-range/currency shown for every numeric answer; material correction rate ≤2%; p95 latency ≤8 seconds under the defined pilot workload; cost per successful answer measured and capped by an owner-approved budget before activation.

**First-release common acceptance:** aggregate read-only report access only; server-derived actor and branch scope; strict schema/output validation; no model-generated SQL; no write tools or approvals; provider privacy assessment passed; kill switch and graceful degradation proven; core operations unaffected; tests cover multiple branches, currencies, time zones, empty periods and comparative ranges; no completion claim without CI and evaluation evidence.

**Future approval workflow:** not part of AI v1. If later authorized, approvals must be single-use, time-limited, bound to an exact immutable action payload/version, invalidated by relevant state or permission changes, and revalidated server-side at execution. Finance posting, access decisions, prices and permission grants remain non-autonomous.

---

# EPIC O — REQUIRED LIVING DOCUMENTATION CATALOG

These tasks complete the twelve mandatory documents named in the master specification. They are living artifacts: update them when implementation changes. Do not invent future capabilities as implemented.

## DOC-002 — Master Feature Catalog
**Priority:** P1 · **Status:** DONE — merged via PR #46 at `42267311d232f35e338c13bfbe625a967edcf389`. `docs/MASTER-FEATURE-CATALOG.md` contains 50 feature IDs with domain ownership, implementation evidence, dashboard/member/staff surfaces, finance/access relationships, cross-system rules and verification levels.
**Dependencies:** AUD-001
**Files:** `docs/MASTER-FEATURE-CATALOG.md`
**Acceptance:** baseline catalog and exact API operation IDs, permission/audience, model names, screen/action IDs and test-suite traceability are recorded across DOC-004 and DOC-007.

## DOC-003 — Domain Relationship Map
**Priority:** P1 · **Status:** DONE — merged via PR #46 at `42267311d232f35e338c13bfbe625a967edcf389`. `docs/DOMAIN-RELATIONSHIP-MAP.md` maps current NestJS module ownership, Prisma model inventory, dependency direction, financial/access invariants and planned future domains.
**Dependencies:** DOC-002
**Files:** `docs/DOMAIN-RELATIONSHIP-MAP.md`
**Acceptance:** current and planned domains are distinguished; detailed FK/cardinality/index/delete-behavior mapping is completed in DOC-005.

## DOC-004 — System Integration Matrix
**Priority:** P1 · **Status:** DONE — merged via PR #47 at `d591a57aab7272bd77f7bd88a333c20a92a33857`. Maps 63 OpenAPI operations to modules/services/models, UI surfaces, permissions/branch scope, workflows, event/queue gaps and deployment dependencies.
**Dependencies:** DOC-002, DOC-003
**Files:** `docs/SYSTEM-INTEGRATION-MATRIX.md`
**Acceptance:** implemented API and UI layers are distinguished from absent mobile apps, events, queues and providers; no planned integration is represented as live.

## DOC-005 — Database Relationship Map
**Priority:** P1 · **Status:** DONE — merged via PR #47 at `d591a57aab7272bd77f7bd88a333c20a92a33857`. Documents 27 Prisma models, declared relations, FK cardinality/delete behavior, indexes and SQL-only checks/triggers from six migrations.
**Dependencies:** DOC-003
**Files:** `docs/DATABASE-RELATIONSHIP-MAP.md`, `prisma/schema.prisma`, migration SQL references
**Acceptance:** current schema is distinguished from proposed schema; database constraints and lifecycle rules are documented from Prisma and SQL migration sources.

## DOC-006 — End-to-End Workflow Catalog
**Priority:** P1 · **Status:** DONE — merged via PR #51 at `dfa85e22efe1db7f30e97627a43c2599a05bd893`. `docs/END-TO-END-WORKFLOWS.md` documents 11 current workflows: staff authentication, member create/edit/transfer, lead conversion, plan/subscription sale and lifecycle, payment/allocation/refund, cash sessions, access/QR, member OTP API, reports/import/audit. Each includes actor, preconditions, API, permission, state/model, ledger/access/audit effects, failure paths, UI and test evidence. Future scheduling/POS/stock/HR/device/notification/mobile workflows remain explicitly planned.
**Dependencies:** DOC-002, DOC-004, DOC-005
**Files:** `docs/END-TO-END-WORKFLOWS.md`
**Tests:** links to current E2E, audit, auth and browser suites; no unimplemented workflow is represented as tested.
**Acceptance:** implemented workflows show actor, preconditions, APIs, data/ledger/access effects, permission, failure paths and tests; future workflows are clearly separated.

## DOC-007 — Requirements Traceability Matrix
**Priority:** P1 · **Status:** DONE — merged via PR #51 at `dfa85e22efe1db7f30e97627a43c2599a05bd893`. `docs/REQUIREMENTS-TRACEABILITY.md` traces all 50 catalog features to current API operations, permission/audience, models, screen/action and test suites. Implemented/partial features are distinguished from planned or decision-required features; missing mobile/provider/device/finance UI layers remain visible.
**Dependencies:** DOC-002 through DOC-006
**Files:** `docs/REQUIREMENTS-TRACEABILITY.md`
**Tests:** reviewable orphan requirement/endpoint and coverage-gap rules; named test suites linked for current features.
**Acceptance:** no critical requirement is silently orphaned; missing tests or UI/API links remain visibly OPEN/PLANNED rather than being marked complete.

## DOC-008 — API Contract Catalog
**Priority:** P1 · **Status:** DONE — existing `docs/API-CONTRACT-CATALOG.md` reconciled to current baseline; route inventory, auth modes, permissions, branch scope, idempotency, DTOs, error/pagination rules and response-schema gaps recorded. Currency-safe report fields documented after REP-001.
**Dependencies:** API-001, API-002
**Files:** `docs/API-CONTRACT-CATALOG.md`, `docs/openapi.json`

## DOC-009 — Event and Audit Catalog
**Priority:** P1 · **Status:** DONE — merged via PR #53 at `45aea487af02cd9e9cbe7eef1618f9656eee00cd`. `docs/EVENT-CATALOG.md` separates current append-only audit action codes and AccessDecision records from unpublished domain events; records absence of outbox, dispatcher, workers, retry/dead-letter and production notification delivery. Proposed event taxonomy is explicitly NOT IMPLEMENTED.
**Dependencies:** AUD-001, DOC-004, DOC-006
**Files:** `docs/EVENT-CATALOG.md`, `src/audit/audit.service.ts`, domain services

## DOC-010 — Member App Screen Map
**Priority:** P1 · **Status:** DONE — merged via PR #53 at `45aea487af02cd9e9cbe7eef1618f9656eee00cd`. `docs/MEMBER-APP-SCREEN-MAP.md` maps current MEMBER-audience OTP/profile/QR/visits APIs to proposed screens; clearly marks Flutter client absent, OTP production provider disabled, and payment/booking/profile-edit APIs unavailable.
**Dependencies:** DOC-008, MOB-M-001, MOB-M-003
**Files:** `docs/MEMBER-APP-SCREEN-MAP.md`, `src/member-app/*`

## DOC-011 — Staff App Screen Map
**Priority:** P1 · **Status:** DONE — merged via PR #53 at `45aea487af02cd9e9cbe7eef1618f9656eee00cd`. `docs/STAFF-APP-SCREEN-MAP.md` maps current staff APIs and permissions to future mobile screens; explicitly separates current Admin web console from absent Flutter staff app and records offline/device gaps.
**Dependencies:** DOC-008, MOB-S-001
**Files:** `docs/STAFF-APP-SCREEN-MAP.md`, `docs/RBAC-PERMISSION-MATRIX.md`, `src/domain.modules.ts`

# 2. Initial execution sequence

1. DOC-001 — canonical specification and document authority. **DONE**; Master Delivery Plan is now the release/architecture overlay.
2. AUD-001 + PR #75 — reconcile the open report-filter PR and its heading defect; avoid overlapping report changes.
3. AUD-002 — verify the exact deployed Render commit against reviewed main and record live readiness evidence.
4. Production hardening gates before wider rollout/cutover: OPS-BACKUP-001 (respecting temporary SCOPE S-8 pilot deferral), OPS-OBS-001 and REL-001. No production migration or valuable-data expansion without the applicable gate.
5. SEC-004 — finish privileged MFA, owner recovery and verified member OTP provider; preserve existing session/password controls.
6. CORE-001/002/003/004/005 — preserve current core and finish only proven gaps; do not rebuild merged functionality.
7. FIN-INV-004/005 + ACC-001 — close invoice/ledger/member receivable reconciliation, invoice UI gaps and the cross-currency access-policy decision.
8. UI-001/UI-004 — close remaining Admin actions, report filters and all loading/error/empty/permission states. React migration remains modernization, not a core release prerequisite.
9. DATA-003 — execute controlled legacy-data profiling, dry-run, reconciliation and cutover only if data migration is required; OPS-BACKUP-001 must pass first.
10. API-002 and REP-002 — close response/error/pagination contracts and export accuracy.
11. MOB-M-001/002 then MOB-S-001/002 — build Flutter clients against approved contracts, verified OTP and the existing permission model; basic app journeys do not wait for the notification engine.
12. EVT-001/002 + NOT-001 — event taxonomy, transactional outbox and provider delivery before reliable reminders, waitlist promotion, campaigns or push automation are enabled.
13. SCH-001/002, PT-001 and VIS-001 — shared scheduling, classes, PT and explicit visit-session/occupancy model.
14. CAT-001 → INV-001 → POS-001; PROC-001 follows catalogue/inventory; FIN-AP-001 follows procurement; EXP-001 remains a separate finance extension.
15. HR-001/002/003 and OPS-001 — employee profiles, shifts, leave, maintenance and payroll only after jurisdiction policy.
16. REP-001/002, DATA-001/002 and engagement/analytics extensions — reports, files, consent, retention, notifications and member insights.
17. DEV-001/002 — device compatibility, GymBridge and bounded offline integration after stable APIs.
18. Optional candidates — nutrition/wellness, loyalty, referral, guest/family memberships, digital waivers, public website and AI assistance; none blocks the daily core.
19. INT-001 — remains out of scope and is not an execution dependency.

## 3. Task closure template

For each task, append:
- Status and date.
- Commit/PR.
- Files changed.
- APIs and screens changed.
- Database/migration impact.
- Permissions/branch scope impact.
- Tests run and exact result.
- CI run link.
- Acceptance checklist.
- Known limitations.
- Rollback/recovery note.

A task cannot be marked DONE if any required acceptance item is unverified.
