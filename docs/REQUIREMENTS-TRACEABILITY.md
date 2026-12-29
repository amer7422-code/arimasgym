# ARIMAS GYM — Requirements Traceability Matrix


## 2026-12-29 current audit delta

**Current main baseline:** `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`  
**Evidence:** read-only code/documentation/PR and selected production metadata audit. Main CI run `#2601` was reported successful on this exact SHA. CI success establishes only the checks in that run; it does not prove production deployment, migration application, complete business acceptance or device behavior.

The requirement rows in §2 retain their earlier baseline and must not be treated as freshly revalidated merely because this document has a newer addendum. The following delta records the current verified findings and the evidence still required:

| POS / commerce (F-19, APP-007) | PosModule/PosService, sale/cancel/held-order APIs, React POS and Orders screens exist on main | POS workflow exists; inventory-to-GL asset/COGS/purchase accounting remains partial under INV-01; production availability is separate |
| HR payroll (F-22, HR-PAYROLL-05) | Payroll module, settings, period calculate/review/approve/disburse APIs and PayrollPage exist | Payroll exists; trainer commissions remain absent; payroll/cash-session concurrency needs stronger evidence |
| Staff leave and advances (F-25, HR-LEAVES-04) | Leave types, balances, requests, approval/reject/cancel APIs and LeavesPage exist | Leave workflow exists; staff advances remain absent |
| WhatsApp and AI (F-28, WA-001…WA-009) | WhatsApp templates, accounts, consent, messages and automation APIs/UI exist | WhatsApp domain is partial; contextual AI is not implemented on main; provider/worker delivery must be verified |
| Employee attendance (F-34, HR-SHIFTS-03) | Staff shift templates/plans, attendance scan/events/corrections and reports exist | Employee timekeeping is distinct from member check-in; payroll and correction acceptance remain separate |
| Notifications and messaging (F-35, NOTIF-HUB-01, NOTIF-RBAC-01) | Staff notification center, preferences, member notification inbox APIs and WhatsApp message controls exist | In-app alert/inbox APIs are not proof of external email/SMS/WhatsApp delivery |
| Inventory / procurement (F-49, INV-01) | Catalog, stock, suppliers, purchases, stock transfers and product-profit routes exist | Inventory asset recognition, purchase-receipt posting, COGS and count/transfer accounting remain incomplete; production INV-01 migration was unapplied at audit point |
| Branch operations (F-52/F-53) | Branch hours/closures and plan branch-price APIs/models are present on main | Do not rely on old feature-branch-only notes; production migration/deployment evidence remains distinct |
| Services and bookings (SRV-01…SRV-04) | Service catalog, package inclusions, specialist, staff/member booking and member notification APIs exist | This does not establish general class scheduling/waitlists or a native Flutter app |
| Configurable RBAC (SEC-RBAC-01) | Custom roles and role permission settings/history endpoints exist; AuthGuard resolves settings on every request | Verify route × role × branch × resource and negative path; owner-only role management remains sensitive |
| Financial periods (FIN-PERIOD-01) | Financial period API/service is present | A REVIEW-state bypass risk remains open; do not claim the period control complete |
| Requirement area | Current state | Traceability consequence / missing evidence |
|---|---|---|
| Employee web application | Current source is `frontend/` (React, TypeScript, Vite, Tailwind CSS v4); build output is served from `admin-v2/` at `/admin/`. | Replace older claims that `admin/` vanilla JS is the current source. Verify each screen/action against API, permission and browser test evidence; source presence alone does not prove production availability. |
| Core finance / ledger | Central `LedgerService` remains the ledger writer. POS flow includes atomic sale, inventory, invoice, payment and audit handling with idempotency controls. | Preserve a single ledger path. Trace each business event to journal posting and reconciliation tests; do not infer full inventory accounting from POS atomicity. |
| Inventory accounting | Inventory asset, purchase-receipt posting, COGS, and accounting for counts/transfers remain incomplete/deferred under INV-01. | Mark these accounting requirements PARTIAL / NEEDS EVIDENCE, not IMPLEMENTED. Required links: approved posting contract, migration, service, journal tests and reconciliation evidence. |
| Payroll / HR | Payroll approval and payment locks exist; concurrency around payroll and cash sessions needs stronger proof. Commissions, leave and advances remain incomplete. | Separate existing controls from missing HR workflows. Link race tests and per-capability acceptance evidence before closure. |
| Financial reporting | Historical-period trial balance, tax application, external refund settlement and unified revenue/collection/profit definitions remain incomplete or need evidence. | Do not use a single “reports implemented” status. Trace each metric and accounting period to its source records and reconciliation tests. |
| Period controls | A period-close path can bypass the intended REVIEW state. | Trace state transition guards across API/jobs/UI and add negative tests proving REVIEW cannot be skipped. |
| Payment date semantics | UTC filtering can misclassify branch-local business-day boundaries. | Trace timezone source, date conversion and boundary tests; report semantics must use the branch's approved local day. |
| Authorization / privacy | Member balance/detail scope mismatch, financial/KIOSK disclosure risk and debtor history after member transfer require reconciliation. | Link route × role × branch × resource policy and negative tests; confirm historical journal rows are not lost from authorized debtor reporting after transfer. |
| Production migration/deployment | Main `6fa1b61c` was ahead of the observed production deployment `4c848e39`. Production PostgreSQL 18.7 had 93 applied migrations through `20261225050000_exp_01_expenses`; INV-01 migration `20261225070000_inv_01_costs_suppliers_purchases_transfers` was unapplied at the audit point. | Keep code, CI, deployed commit and applied migration state as separate evidence dimensions. No production migration or deploy is implied. |

### Traceability rules for this delta

- A requirement is **implemented** only when the required product layers and workflow are present in the identified artifact; it is **verified** only when the required evidence exists on the exact SHA/environment.
- API presence, a UI control, a PR, a green CI run, a migration file, or a deployment record alone does not prove the complete requirement.
- For every row, preserve separate links to requirement, API/operation, permission/audience, data owner/model, screen/action, test, CI SHA/run, and deployment/migration evidence where applicable.
- Historical rows in §2 are not silently upgraded or downgraded by this addendum. Reconcile each row from the canonical feature catalog and current code before treating this matrix as a complete current traceability baseline.
- No new parallel feature, API, permission or screen registry is created here; this matrix links to the canonical maps.

---

**Document ID:** DOC-007  
**Historical row baseline:** `main @ 42267311d232f35e338c13bfbe625a967edcf389` (05 December 2026; current delta is recorded above)  
**Sources:** `docs/MASTER-FEATURE-CATALOG.md`, `docs/SYSTEM-INTEGRATION-MATRIX.md`, `docs/DATABASE-RELATIONSHIP-MAP.md`, `docs/openapi.json`, RBAC/screen/action catalogs, source and tests  
**Purpose:** map each feature requirement to implementation evidence and make missing API/UI/permission/model/test links visible. This is a traceability record, not a claim that planned features are implemented.

> **Freshness warning:** the original matrix rows are a 05 December 2026 snapshot. The 29 December audit delta above records selected current findings, not a complete row-by-row refresh. Reconcile each row against current canonical catalogs and exact-head evidence before treating the matrix as current acceptance evidence.

## 1. Status and evidence vocabulary

- **IMPLEMENTED:** current backend and/or UI exists as described in the scope column.
- **PARTIAL:** one or more required product layers or workflows are missing.
- **PLANNED / DECISION REQUIRED:** no current implementation is claimed.
- **API only:** backend endpoint exists but the corresponding native client is absent.
- **UI only / read-only:** presentation exists but the requested write workflow or API is absent.
- Test references identify suite files that cover the domain; they do not imply every validation permutation has a dedicated test.

## 2. Current requirements-to-implementation map

| Feature ID | Requirement | API / operation group | Permission / audience | Models / data owner | Screen / action | Test evidence | Status / gap |
|---|---|---|---|---|---|---|---|
| F-01 | Organization and branch management | `get_branches`, `post_branches`, `patch_branches_id` | Staff read with branch scope; `branch.manage` writes | Branch, BranchCounter | ADM-ADMIN; ADM-001/002/012 | `test/operations.e2e-spec.ts`, `test/ui/admin.spec.cjs` | IMPLEMENTED; timezone/currency immutable after creation |
| F-02 | Staff accounts, self-profile and branch assignments | `/staff`, `PATCH /staff/me`, `PATCH /staff/{userId}` (other account), assignments, enable/disable/password | `staff.manage` for administration; `staff.self.update` for own name/phone/email; staff token and branch grantability | User, StaffAssignment, RefreshToken | ADM-ADMIN; ADM-006..011 | `test/auth.e2e-spec.ts`, `test/auth-security.e2e-spec.ts`, `test/operations.e2e-spec.ts`, `test/roles.e2e-spec.ts`, `test/staff-security.e2e-spec.ts`, `test/ui/admin.spec.cjs` | IMPLEMENTED; HR-01 preserves User/StaffAssignment and RBAC semantics; employment profiles and periods remain HR-02 |
| F-03 | Member profiles and search | `get_members`, `post_members`, `get_members_id`, `patch_members_id`, transfer, statement | `member.read`, `member.write` | Member, User, Branch, JournalLine | ADM-MEMBERS; MEM-001..006 | `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin-v2.spec.cjs` | IMPLEMENTED; React member, subscription and payment workflows are merged in #100/#103; legacy tab retirement remains Draft #107; broader role/state coverage remains an acceptance gate |
| F-04 | Plans and subscription products | `get_plans`, `post_plans`, `patch_plans_id` | Staff read; `plan.manage` writes | Plan, PlanBranch, Branch | ADM-ADMIN; ADM-003..005 | `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts` | IMPLEMENTED |
| F-05 | Subscription lifecycle | `post_subscriptions`, `get_subscriptions_id`, freeze/unfreeze/cancel | `subscription.sell`, `member.read`, `subscription.freeze`, `subscription.cancel` | Subscription, SubscriptionFreeze, Plan, Member, Invoice, JournalEntry/Line | ADM-MEMBERS; MEM-007..009 | `test/operations.e2e-spec.ts` | IMPLEMENTED for current lifecycle; class packs absent |
| F-06 | Payments, receipts, invoices and credit notes | payments, cash sessions, invoice reads, allocations/reversals, refunds | `payment.collect`, `payment.refund`, `payment.allocate`, `cash.session`, `invoice.read` | Payment, CashSession, Invoice, InvoiceLine, CreditNote, CreditNoteLine, PaymentAllocation, JournalEntry/Line | ADM-CASH, ADM-INVOICES; CASH-001..008, INV-001..003 | `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin-v2.spec.cjs` | PARTIAL; React cash/payment workspace is Draft #109 and invoice list/detail/print is Draft #110; manual invoice issue and credit-note issue UI remain absent because backend write contracts are not available |
| F-07 | Manual attendance | `get_check_ins`, `post_check_ins` | `checkin.record` for recording; `checkin.history.read` for branch/member history | AccessDecision, Member, Subscription | ADM-RECEPTION; REC-001/002 | `test/operations.e2e-spec.ts` | IMPLEMENTED |
| ATT-CAL-01 | Member attendance calendar and analytics | `get_members_id_attendance_calendar`, `get_attendance_analytics_summary`, `get_attendance_analytics_by_gender`, `get_attendance_analytics_trends`, `get_attendance_analytics_period_comparison`, `get_attendance_analytics_branches` | `checkin.history.read`; `attendance.analytics.read`; `attendance.analytics.all_branches` (ORG); `attendance.report.export` for export | AccessDecision; current Member.gender; Lead for guest-only counts | Attendance calendar and analytics workspace | `src/attendance/attendance-analytics.service.spec.ts`, `test/operations.e2e-spec.ts`, dashboard browser tests, RBAC resolution and OpenAPI verification | IMPLEMENTED in open PR #274; privacy suppression covers filtered cohorts, complementary gender groups, comparisons, exports, and guest metrics under gender filters; CI #2061 and #2062 passed on current head `ec656db2`; PR remains unmerged and production deployment/migration not performed |
| F-08 | Member QR access | `get_member_me_qr`, `post_check_ins` | MEMBER audience for QR; `checkin.record` for scanner | UsedQrNonce, AccessDecision, Member, Subscription | ADM-RECEPTION; REC-002 | `test/operations.e2e-spec.ts` | IMPLEMENTED; 60-second TTL, 30-second target not adopted |
| F-09 | Branch reports and trial balance | `get_reports_summary`, `get_reports_expiring`, `get_reports_debtors`, `get_reports_trial_balance` | `report.view` | JournalEntry/Line, Payment, Branch, Member, Subscription, AccessDecision | ADM-REPORTS; REP-001..004 | `test/operations.e2e-spec.ts`, `test/ui/admin-v2.spec.cjs` | PARTIAL; React summary, expiring subscriptions, debtors and trial balance are in Draft #112; currency separation is preserved; export workflows and comprehensive report reconciliation remain incomplete |
| F-10 | Append-only audit log | `get_audit_logs` | `audit.read` | AuditLog, User | ADM-AUDIT; AUD-UI-001 | `test/audit.e2e-spec.ts`, `test/operations.e2e-spec.ts`, `test/ui/admin.spec.cjs` | IMPLEMENTED; read-only, no export claim |
| F-11 | CSV import with dry run | `post_imports_members` | `import.run` | Member and normal member/subscription/finance services | Admin import screen; IMP-001/002 | `test/operations.e2e-spec.ts` | IMPLEMENTED for CSV; XLSX native import absent |
| F-12 | Arabic/English localization | No dedicated localization API | Authenticated UI locale; no extra permission | Admin presentation layer | React source `frontend/`; build output `admin-v2/` served at `/admin/` on the audited main baseline | `test/ui/admin-v2.spec.cjs` (historical row reference; revalidate exact current suite) | PARTIAL; Arabic RTL/English LTR foundations exist, while comprehensive translation, screen-by-screen LTR and accessibility acceptance require current exact-head evidence |
| F-13 | Member self-service application | `post_member_auth_otp_request`, verify/refresh/logout, `get_member_me`, QR, visits | MEMBER audience; public OTP exchange | User, Member, OtpChallenge, RefreshToken, AccessDecision | Member API only; no ADM screen | `test/operations.e2e-spec.ts`, `test/auth.e2e-spec.ts`, `test/audit.e2e-spec.ts` | PARTIAL; Flutter member client absent and production OTP provider disabled |
| F-14 | Staff web console | Existing staff auth + member/CRM/subscription/finance/access/report/admin routes | Per-operation RBAC matrix; staff audience and branch scope | Current operational models | Admin screens ADM-LOGIN through ADM-ADMIN | `test/ui/admin-v2.spec.cjs` plus domain E2E suites | PARTIAL migration: React UI-04 is merged/deployed (#96), member workflows are merged (#100/#103), and UI-06..UI-12 are implemented in stacked Draft PRs #108..#114; no cutover or legacy retirement has been merged |
| F-15 | Renewal reminders and follow-up messaging | No notification delivery route/worker | No permission model implemented | No notification/outbox model | No screen | No provider test | PLANNED; delivery provider and consent/retry design required |
| F-16 | Trainer profiles and personal training | No PT API | No PT permission | No PT model | No trainer/PT screen | No PT tests | PLANNED |
| F-17 | Nutrition plans | No nutrition API | No nutrition permission | No nutrition model | No nutrition screen | No nutrition tests | PLANNED; product/legal scope decision required |
| F-18 | Trial memberships and day passes | No dedicated pass API | No dedicated permission | No pass model | No pass issue/validate screen | No pass tests | PLANNED |
| F-19 | POS product sales | No POS API | No POS permission | No POS order/product model | No POS screen | No POS tests | PLANNED |
| F-20 | Biometric/turnstile/device integration | No device adapter API | No device credential model | No device/agent model | No device health screen | No protocol simulation tests | PLANNED; exact hardware/protocol verification required |
| F-21 | Online payment gateways | No production gateway adapter | Provider scopes undecided | No gateway settlement model | No gateway settings/reconciliation screen | No provider sandbox tests | DECISION REQUIRED |
| F-22 | Trainer commissions and payroll | No payroll API | No payroll permission | No payroll model | No payroll screen | No payroll tests | PLANNED |
| F-23 | Churn, retention and peak-usage analytics | No dedicated cohort/occupancy API | No analytics permission model | No analytics projection | No analytics screen | No KPI reconciliation tests | PLANNED |
| F-24 | CSV/XLSX/PDF export | CSV member import exists; no complete export API | Export permission not defined | No export-job model | No export workflow | No export tests | PARTIAL; comprehensive exports absent |
| F-25 | Staff leave and advances | No leave/advance API | No HR permission | No leave/advance model | No HR screen | No HR tests | PLANNED |
| F-26 | Branded member mobile application | Member APIs exist; no mobile client routes beyond API contracts | MEMBER audience | Existing Member/User/access models only | No Flutter workspace | No mobile app tests | PLANNED; API does not equal application |
| F-27 | Public gym website and branch pages | No public content API | Public content permissions not defined | No CMS model | No public site in this repository | No public site tests | PLANNED |
| F-28 | WhatsApp and AI assistance | No WhatsApp/AI workflow API | Automation authority not defined | No automation job/audit model | No assistant controls | No safety/approval tests | DECISION REQUIRED |
| F-29 | Shared class scheduling | No scheduling API | Booking permission not defined | No class/session/booking model | No schedule UI | No scheduling tests | PLANNED |
| F-30 | Waitlist and automatic promotion | No waitlist API | No waitlist permission | No waitlist model | No waitlist UI | No waitlist tests | PLANNED |
| F-31 | Class packs / session bundles | Subscription remaining-session field exists; no standalone class-pack API | Current subscription permissions only | Subscription; no class-pack model | Existing subscription screens only | Subscription E2E only | PARTIAL; standalone pack lifecycle absent |
| F-32 | Leads and follow-ups | leads list/create/update/follow-up/convert APIs | `lead.manage`; conversion also `member.write` | Lead, LeadFollowUp, Member | ADM-LEADS; LEAD-001..005 | `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin-v2.spec.cjs` | Backend and React workflow implemented; React UI-06 is Draft #108 and the legacy tab remains active in main |
| F-33 | Expense management | `/expenses` routes (EXP-01) | `expense.*`, `notify.expenses` | `Expense`, `ExpenseCategory`, `ExpenseSettings` | Finance > Expenses, Settings > Finance > Expenses | `src/finance/expenses.spec.ts`, `test/expenses.e2e-spec.ts`, `ExpensesPage.test.tsx`, `ExpenseSettingsPanel.test.tsx` | BUILT (EXP-01) |
| F-34 | Employee attendance | Member check-in API only; no employee timekeeping API | No HR attendance permission | No employee timecard model | No employee attendance screen | No employee attendance tests | PLANNED |
| F-35 | Message templates and automation rules | No template/automation API | No messaging permission | No template/outbox model | No template/rule screen | No delivery/retry tests | PLANNED |
| F-36 | Live occupancy | Check-in/access decisions only; no occupancy projection API | `checkin.record` covers attendance, not occupancy analytics | AccessDecision; no occupancy session model | Reception history only | No occupancy tests | PARTIAL; exits and live projection absent |
| F-37 | Outstanding-balance access policy | `post_check_ins` server decision | `checkin.record` | AccessDecision, Member, JournalEntry/Line | ADM-RECEPTION; REC-002 | `test/operations.e2e-spec.ts` | IMPLEMENTED; currency/branch policy remains explicit |
| F-38 | Member risk/profile completeness indicators | No scoring API | No risk permission | No risk score model | No risk indicator screen | No scoring tests | PLANNED |
| F-39 | Emergency contacts and member alerts | Member DTO supports emergency contacts; no alert delivery API | `member.read/write` for profile | Member | ADM-MEMBERS profile fields | `test/operations.e2e-spec.ts`, `test/ui/admin.spec.cjs` | PARTIAL; alert delivery absent |
| F-40 | QR self-registration with staff approval | No self-registration API | No pending-registration permission | No registration-request model | No approval queue | No registration workflow tests | PLANNED |
| F-41 | Digital waiver and signed consent | No waiver/signature API | Consent permissions not defined | No waiver/version model | No signature screen | No consent tests | PLANNED |
| F-42 | Kiosk attendance mode | `post_check_ins`, `get_check_ins` | `checkin.record` via KIOSK role | AccessDecision, UsedQrNonce | Kiosk/reception deployment | `test/operations.e2e-spec.ts` | IMPLEMENTED for software kiosk role; physical kiosk device not included |
| F-43 | Trainer portal | No trainer portal API | Trainer-specific permission not defined | No trainer profile/portal model | No trainer portal | No portal tests | PLANNED |
| F-44 | NFC member cards | No NFC credential/device API | No NFC credential permission | No credential/device model | No card management UI | No NFC tests | PLANNED |
| F-45 | Body measurements and progress photos | No measurement/media API | Sensitive wellness permission not defined | No measurement/media model | No progress UI | No media privacy tests | PLANNED |
| F-46 | Progressive training programs | No workout program API | Coach/program permission not defined | No workout/program model | No program builder | No program tests | PLANNED |
| F-47 | Exercise library in Arabic | No exercise content API | Content permission not defined | No exercise library model | No exercise library screen | No content tests | PLANNED |
| F-48 | Equipment maintenance | No maintenance API | Maintenance permission not defined | No equipment/work-order model | No maintenance screen | No maintenance tests | PLANNED |
| F-49 | Suppliers and purchase orders | `/suppliers`, `/purchases`, `/stock-transfers`, `/inventory/stock`, `/inventory/profit`, `/inventory/counts` (INV-01) | `purchase.*`, `supplier.manage`, `stock.transfer`, `stock.cost.read` | `Supplier`, `Purchase`, `PurchaseLine`, `StockTransfer`, `StockTransferLine` | Store > Inventory and purchases | `src/purchasing/purchasing.spec.ts`, `test/purchasing.e2e-spec.ts`, `InventoryPage.test.tsx` | PARTIAL (INV-01); purchase orders before delivery absent |
| F-50 | Internal messages and announcements | No internal messaging API | Message targeting/consent permissions not defined | No message/announcement model | No staff/member inbox | No delivery tests | PLANNED |

## 3. Orphan and gap rules

- **Orphan requirement:** a feature with no API, UI, permission, model or test where one is required. Planned features are not orphans if they are explicitly marked PLANNED and their missing layers are recorded.
- **Orphan endpoint:** an OpenAPI operation without a domain owner, permission/audience classification, branch-scope policy, UI/client consumer or explicit API-only rationale.
- **False completion:** never promote API-only member self-service to a mobile app; never promote invoice read/print to invoice issuance; never promote a KIOSK role to a physical turnstile integration.
- **Test coverage:** suite-level evidence is not a claim that every edge case is covered. Add named test cases as they are introduced.
- **Security:** missing permission/branch checks are P0; missing money/currency/reversal tests are P0; missing routine UI polish is lower priority unless it blocks safe operation.

## 4. Required traceability for future changes

Every implementation PR must update:
1. Feature ID and requirement description.
2. OpenAPI operation ID(s), DTO/error contract and controller/service owner.
3. Permission and branch-scope policy.
4. Prisma model/migration and SQL constraints.
5. Dashboard/member/staff screen ID and action ID.
6. Ledger, access, audit, event, report and notification effects.
7. Named unit/E2E/browser tests and passing CI run.
8. Remaining provider/device/deployment verification.

A requirement is not DONE until all required layers are present and verified. An explicitly deferred or planned capability remains PLANNED and is not included in production feature claims.


## Staff console migration status — 2026-12-08

- `/admin/` remains the production console on `main`; no legacy tab has been removed and no cutover/deployment has been performed.
- React UI-04 Reception is merged/deployed in PR #96. Member and subscription/payment workflows are merged in PRs #100 and #103.
- Legacy Members-tab retirement is proposed in Draft PR #107. Leads, Cash, Invoices, Audit, Reports, Import and Administration are implemented in stacked Draft PRs #108–#114.
- Current UI-12 branch head passed full CI in run **611**, including **64 Playwright browser tests**. The suite covers all six staff-role navigation permission sets, branch-manager administration section/grant limits, lead conversion gating without `member.write`, and delayed-response branch-switch regressions for leads, invoices and reports.
- Draft PRs are not production delivery. Final acceptance still requires stacked-PR review/merge order, owner approval, regression on the resulting main head, explicit rollback verification and a separate cutover decision.
