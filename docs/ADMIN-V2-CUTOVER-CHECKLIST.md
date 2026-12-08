# Admin V2 Cutover Acceptance Checklist

**As of:** 2026-12-08  
**Status:** Migration implementation is substantially complete in an isolated React dashboard; production cutover is **not approved**.  
**Target:** `/admin-v2/`  
**Legacy fallback:** `/admin/` remains active and must not be removed before every gate below is accepted.

## 1. Legacy feature inventory and React replacement

| Legacy area in `admin/app.js` | React replacement | Delivery reference | Status |
|---|---|---|---|
| Sign-in, password change, session, logout | Shared React auth shell and `AuthProvider` | UI-01 / UI-03 merged | Implemented |
| Branch context and branch switching | Shared branch context and owner/non-owner rules | UI-01 merged | Implemented |
| Reception and check-in | `features/reception/ReceptionPage.tsx` | PR #96 merged/deployed | Implemented |
| Members, profile, edit, transfer, statement | `features/members/MembersPage.tsx` | UI-05A merged; retirement proposal #107 Draft | Implemented; legacy retirement pending |
| Subscription sale, freeze, unfreeze, cancel | Member profile subscription panel | PR #100 merged/deployed | Implemented |
| Payment collection and receipts/refunds | Member profile payment panel | PR #103 merged/deployed | Implemented |
| Leads and follow-ups | `features/leads/LeadsPage.tsx` | PR #108 Draft | Implemented on migration branch |
| Cash sessions, payment details, allocations/reversals, refunds | `features/cash/CashPage.tsx` | PR #109 Draft | Implemented on migration branch |
| Invoice list, detail and print | `features/invoices/InvoicesPage.tsx` | PR #110 Draft | Implemented on migration branch |
| Audit log and filters | `features/audit/AuditPage.tsx` | PR #111 Draft | Implemented on migration branch |
| Reports: summary, expiring, debtors, trial balance | `features/reports/ReportsPage.tsx` | PR #112 Draft | Implemented on migration branch |
| Member CSV import and dry-run | `features/imports/ImportPage.tsx` | PR #113 Draft | Implemented on migration branch |
| Branches, hours, closures, plans, branch prices, staff and assignments | `features/administration/AdministrationPage.tsx` | PR #114 Draft | Implemented on migration branch |

The React replacements above use the existing backend APIs. They do not create a second source of truth for membership, payments, accounting, access decisions or staff permissions.

## 2. Verified engineering gates

- [x] React application is isolated at `/admin-v2/`; legacy `/admin/` remains available.
- [x] Frontend typecheck, unit tests and production build pass in stacked UI-12 CI.
- [x] Backend lint, typecheck, build, unit tests and E2E pass in stacked UI-12 CI.
- [x] Prisma schema validation, empty-database migration checks and schema/migration consistency pass.
- [x] OpenAPI route and authorization metadata checks pass.
- [x] Playwright dashboard suite passes **64/64** in CI run 611.
- [x] Navigation visibility is tested for all six fixed staff roles: OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER and KIOSK.
- [x] Branch-manager administration test verifies that only Staff & access is exposed and only RECEPTIONIST, TRAINER and KIOSK can be selected for assignment.
- [x] Lead conversion is hidden without `member.write` while `lead.manage` still permits follow-up actions.
- [x] Delayed responses from an old branch/record are ignored in Leads, Invoices, Reports, member statements and payment detail workflows.
- [x] Arabic RTL and English LTR shell direction and desktop sidebar placement are tested; mobile navigation open/close is tested.
- [x] Sensitive financial writes use server authority and idempotency keys where required; the browser does not calculate or post ledger decisions.
- [x] CSV import requires a successful dry run, invalidates validation when CSV/branch context changes, and revalidates server-side on commit.

Latest main restoration verification: commit `817a856527a1b88f9ee67ab8c070c96f4c7d3890` passed CI run 607 with **41/41** browser tests. Its Git tree is identical to baseline commit `de96d58f7e5699e403ae113082331d413a02ae82`.

## 3. Remaining acceptance gates before cutover

### 3.1 Functional parity and end-to-end workflows
- [ ] Run seeded, cross-workspace browser journeys against a non-production environment: lead → member → subscription → payment/receipt → invoice allocation → audit event → report.
- [ ] Verify every legacy mutation against its React control and backend permission, including denial paths—not only navigation visibility.
- [ ] Verify every form's required fields, invalid input, duplicate/conflict responses, server errors, retry behavior and success refresh.
- [ ] Verify cash open/close and refund/allocate/reverse flows with seeded financial records and exact currency matching.
- [ ] Verify CSV import with duplicate phones, invalid plans/dates, mixed valid/invalid rows, large files and safe retry.
- [ ] Preserve invoice/credit-note limitations honestly: invoice issue and credit-note issue controls remain absent until supported backend write contracts exist. Printing an issued invoice must remain read-only.

### 3.2 Responsive, localization and accessibility
- [ ] Test each workspace at 320, 390, 768, 1024 and 1440 CSS-pixel widths; confirm no page-level horizontal overflow and that tables scroll within their containers.
- [ ] Complete English LTR verification for every form, table, dialog, error, empty state and print view—not only the shared shell.
- [ ] Complete keyboard-only navigation, visible focus, form-label, dialog focus/escape and screen-reader checks.
- [ ] Verify print output for invoices and receipts on common paper sizes and with Arabic text.

### 3.3 Authorization and data safety
- [ ] Complete action-level role/permission matrix for every write endpoint and every conditional control.
- [ ] Verify branch-scoped read/write denial with two real branches and cross-branch identifiers; confirm the backend rejects tampered branch IDs.
- [ ] Verify disabled staff, inactive branches/plans, owner-protected roles and staff assignment limits end-to-end.
- [ ] Confirm financial values remain exact decimal strings and currency totals are never combined across currencies.
- [ ] Confirm audit events are generated for every relevant mutation and sensitive values are not exposed in audit payloads.

### 3.4 Release, rollback and legacy retirement
- [ ] Review and accept stacked PRs in dependency order (#107 → #108 → #109 → #110 → #111 → #112 → #113 → #114); do not merge a child before its base.
- [ ] Run the full CI suite on the final resulting `main` commit after all accepted PRs are merged.
- [ ] Rehearse rollback in a non-production environment, including route fallback and database migration compatibility.
- [ ] Decide the deployment window and explicitly approve any production deploy.
- [ ] Confirm Render deployment policy before merge: the current `arimasgym` service is configured with auto-deploy **On Commit** from `main`. A push/merge to `main` can therefore deploy automatically. Do not merge until the owner has approved the intended deployment behavior.
- [ ] Keep `/admin/` and its tabs available until parity, permissions, regression, rollback and owner-approval gates are all complete.
- [ ] Only after explicit owner approval, schedule the cutover/redirect and separately approve legacy retirement.

## 4. Current release constraints

- PRs #107–#114 remain Draft and unmerged.
- No legacy production tab has been retired by this migration work.
- No manual Render deploy was triggered for UI-12.
- The main-branch restore commit above was pushed separately and Render's configured On-Commit automation deployed it; the deployed change only restored the browser test file and did not change application runtime code.
- Do not interpret successful CI or a live Render deployment as approval to redirect users or remove the legacy console.
