# UI Legacy Retirement — from `/admin/` to `/admin-v2/`

Status: owner decision recorded 2026-12-07 23:04 (Africa/Cairo). Plan for review.

## 1. Owner decision

> «يجب الاستغناء عن التصميم القديم» — the old design must be dispensed with.

Target: `/admin-v2/` (React) becomes the only staff dashboard, and the legacy console in `admin/` is deleted from the repository.

How the decision is carried out:

1. Retirement goes through the gated sequence already in `docs/UI-002-DASHBOARD-INFORMATION-ARCHITECTURE.md` §9 (UI-04 to UI-11). This document only adds:
   - the per-operation tracker;
   - tab-by-tab retirement rules;
   - the legacy freeze.
2. `/admin/` stays the approved operations dashboard until each of its tabs passes its retirement gate.
   - On `main @ cf9e748`, 54 of its 62 operations exist only there, including every money operation: sales, payments, allocations, refunds, reversals and cash sessions.
   - Removing it earlier would stop the front desk from selling and collecting.
3. Retirement is progressive. When a tab's React version is accepted, the legacy tab is removed in the same release. This is not deferred to the end, so the two dashboards never offer the same write action for long.

## 2. Legacy freeze (effective now)

- **No new screens or features in `admin/`.** Every new UI is built in `frontend/` only.
- **Bug, security and data-correctness fixes in `admin/` are still allowed** until its tab is retired.
- **Open work affected:** F-54 (PR #88) adds a «الموارد» screen to the legacy console.
  - Option A (recommended): release the F-54 backend as planned and drop the legacy screen, building it in React under UI-08.
  - Option B: release it as is, port it later, and add it to the tracker.

  The owner chooses between the two at F-54's G7.

## 3. Status at baseline

| Legacy tab | Operations | Target | Status |
|---|---|---|---|
| Session (login, refresh, me, branches, password, logout) | 6 | UI-03 | in `/admin-v2/` on `main` |
| الاستقبال (Reception) | 2 | UI-04 | PR #96 (draft) |
| الأعضاء (Members: profile, statement, sale, subscriptions) | 12 | UI-06 | not started |
| العملاء المحتملون (Leads) | 5 | UI-06 | not started |
| الصندوق والمدفوعات (Cash and payments) | 9 | UI-07 | not started |
| الفواتير (Invoices) | 2 | UI-07 | not started |
| التقارير (Reports) | 4 | UI-05 / UI-07 | not started |
| سجل التدقيق (Audit) | 1 | UI-08 | not started |
| استيراد (Import) | 1 | UI-08 | not started |
| الإدارة (Branches, hours, plans, branch prices, staff) | 20 | UI-08 | not started |
| **Total** | **62** | | 6 done · 2 in review · 54 not started |

Section 6 lists every operation. Ten of them change money or subscription state.

## 4. Retirement rules for one tab

A legacy tab is removed from `admin/` only when all of these hold:

1. **Coverage**
   - Every operation of the tab in section 6 is ticked: reachable in `/admin-v2/` by the same roles and branch scope.
   - No operation has been dropped or added without an owner decision.
2. **Parity tests**
   - The tab's existing browser tests in `test/ui/admin.spec.cjs` are ported to `test/ui/admin-v2.spec.cjs`.
   - Each ported test was shown to fail when the behaviour it covers is broken.
3. **Layout**
   - Browser tests run in Arabic (RTL) and English (LTR), on desktop and on phone.
   - They use `emulateMedia({ reducedMotion: 'reduce' })` or retrying assertions wherever an element animates (see the UI-04 sidebar lesson).
4. **Money tabs** (members sale, cash, invoices) also pass the financial gates of UI-002 §10:
   - idempotency on every consequential action;
   - no browser-side totals across currencies;
   - no success shown before the server confirms.
5. **Release:** owner acceptance at G7 of the feature lifecycle.
6. **Same-release removal**
   - The legacy tab, its render functions and its browser tests are deleted in the same PR.
   - The legacy menu entry is replaced by a link to the React page.
   - Rollback is the previous Render deploy plus `git revert` of that PR.

## 5. Final cutover (UI-11)

When the last tab is retired:

1. Redirect `/` and `/admin/` to `/admin-v2/`. Moving `/admin-v2/` back to the `/admin/` path is a separate, later decision.
2. Delete:
   - the `admin/` directory;
   - its static mount in `src/app.setup.ts`;
   - `test/ui/admin.spec.cjs`;
   - the legacy branch of `test/ui/server.cjs`;
   - the `node --check admin/app.js` CI step.
3. Rehearse the rollback first: deploy the previous release on Render and confirm `/admin/` serves again.
4. Update the API catalog, workflows and runbook references to the new paths.

## 6. Operation tracker

Baseline `origin/main @ cf9e748`: 62 distinct console operations; 6 done on main, 2 in PR #96, 54 not started.

### session (6 operations) - target UI-03 - in /admin-v2/ on main

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/auth/me` |  | `start` | [x] |
| GET | `/branches` |  | `start` | [x] |
| POST | `/auth/logout` |  | `renderPasswordChange` | [x] |
| POST | `/auth/password` |  | `renderPasswordChange` | [x] |
| POST | `/auth/refresh` |  | `refresh` | [x] |
| POST | `/auth/staff/login` |  | `showLogin` | [x] |

### reception (2 operations) - target UI-04 - PR #96 (draft)

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/check-ins` |  | `renderReception` | [ ] |
| POST | `/check-ins` |  | `renderReception` | [ ] |

### members (12 operations) - target UI-06 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/members` |  | `renderMembers` | [ ] |
| GET | `/members/{id}` |  | `renderMembers` | [ ] |
| GET | `/members/{id}/statement` |  | `renderMembers` | [ ] |
| GET | `/plans` |  | `renderMembers` | [ ] |
| PATCH | `/members/{id}` |  | `renderMembers` | [ ] |
| POST | `/members` |  | `renderMembers` | [ ] |
| POST | `/members/{id}/transfer` |  | `renderMembers` | [ ] |
| POST | `/payments` | yes | `renderMembers` | [ ] |
| POST | `/subscriptions` | yes | `renderMembers` | [ ] |
| POST | `/subscriptions/{id}/cancel` | yes | `renderMembers` | [ ] |
| POST | `/subscriptions/{id}/freeze` | yes | `renderMembers` | [ ] |
| POST | `/subscriptions/{id}/unfreeze` | yes | `renderMembers` | [ ] |

### leads (5 operations) - target UI-06 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/leads` |  | `renderLeads` | [ ] |
| PATCH | `/leads/{id}` |  | `renderLeads` | [ ] |
| POST | `/leads` |  | `renderLeads` | [ ] |
| POST | `/leads/{id}/convert` |  | `renderLeads` | [ ] |
| POST | `/leads/{id}/follow-ups` |  | `renderLeads` | [ ] |

### cash (9 operations) - target UI-07 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/cash-sessions` |  | `renderCash` | [ ] |
| GET | `/invoices` |  | `renderCash` | [ ] |
| GET | `/payments` |  | `renderCash` | [ ] |
| GET | `/payments/{id}` |  | `renderCash` | [ ] |
| POST | `/cash-sessions/open` | yes | `renderCash` | [ ] |
| POST | `/cash-sessions/{id}/close` | yes | `renderCash` | [ ] |
| POST | `/payment-allocations/{id}/reverse` | yes | `renderCash` | [ ] |
| POST | `/payments/{id}/allocations` | yes | `renderCash` | [ ] |
| POST | `/payments/{id}/refund` | yes | `renderCash` | [ ] |

### invoices (2 operations) - target UI-07 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/invoices` |  | `renderInvoices` | [ ] |
| GET | `/invoices/{id}` |  | `renderInvoices` | [ ] |

### reports (4 operations) - target UI-05 / UI-07 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/reports/debtors` |  | `renderReports` | [ ] |
| GET | `/reports/expiring` |  | `renderReports` | [ ] |
| GET | `/reports/summary` |  | `renderReports` | [ ] |
| GET | `/reports/trial-balance` |  | `renderReports` | [ ] |

### audit (1 operations) - target UI-08 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| GET | `/audit-logs` |  | `renderAuditLogs` | [ ] |

### import (1 operations) - target UI-08 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| POST | `/imports/members` |  | `renderImport` | [ ] |

### admin (20 operations) - target UI-08 - not started

| Method | Path | Money or subscription state | Legacy function | React |
|---|---|---|---|---|
| DELETE | `/branches/{id}/closures/{id}` |  | `renderBranchSchedule` | [ ] |
| DELETE | `/plans/{id}/branch-prices/{id}` |  | `planBranchPrices` | [ ] |
| GET | `/branches` |  | `renderAdmin` | [ ] |
| GET | `/branches/{id}/schedule` |  | `renderBranchSchedule` | [ ] |
| GET | `/plans` |  | `renderAdmin` | [ ] |
| GET | `/staff` |  | `renderAdmin` | [ ] |
| PATCH | `/branches/{id}` |  | `renderAdmin` | [ ] |
| PATCH | `/plans/{id}` |  | `renderAdmin` | [ ] |
| PATCH | `/staff/{id}` |  | `staffEditor` | [ ] |
| POST | `/branches` |  | `renderAdmin` | [ ] |
| POST | `/branches/{id}/closures` |  | `renderBranchSchedule` | [ ] |
| POST | `/plans` |  | `renderAdmin` | [ ] |
| POST | `/staff` |  | `staffForm` | [ ] |
| POST | `/staff/{id}/${u.status === ` |  | `renderAdmin` | [ ] |
| POST | `/staff/{id}/disable` |  | `renderAdmin` | [ ] |
| POST | `/staff/{id}/enable` |  | `renderAdmin` | [ ] |
| POST | `/staff/{id}/password` |  | `staffEditor` | [ ] |
| PUT | `/branches/{id}/hours` |  | `renderBranchSchedule` | [ ] |
| PUT | `/plans/{id}/branch-prices/{id}` |  | `planBranchPrices` | [ ] |
| PUT | `/staff/{id}/assignments` |  | `staffEditor` | [ ] |

## 7. Regenerate

The tracker is generated from code, so it can be re-checked at any commit:

```
node scripts/audit/ui00-extract.cjs origin/main && node scripts/audit/ui00-join.cjs
```

Then group `/tmp/ui00.json` calls by legacy function, as in the table above. The audit scripts live on PR #91 (`scripts/audit/`).

Update the React column in the PR that ships each tab.
