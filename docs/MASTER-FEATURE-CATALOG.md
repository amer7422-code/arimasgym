# ARIMAS GYM — Master Feature Catalog

> **Freshness and authority notice — 29 December 2026:** The current audited source baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. This catalog remains the canonical feature inventory; the current-main correction rows below supersede only the specifically identified stale claims. Other detailed rows retain older evidence and must be revalidated before release decisions.

## Current-main capability reconciliation — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

The following rows correct specific stale claims in the historical inventory above. Evidence is source-presence/contract evidence on the exact main SHA, not a blanket claim of production enablement or end-to-end acceptance.

| Capability family | Verified current-main evidence | Current boundary / remaining gap |
|---|---|---|
| POS and commerce | PosModule/PosService, sale/cancel/held-order APIs and React POS/Orders screens; sale coordinates Finance/Ledger, Catalog/Inventory, invoice/payment and audit effects | POS sale workflow exists; inventory asset/COGS/purchase-receipt and count/transfer accounting remain incomplete under INV-01 |
| Catalog and inventory | CatalogModule, InventoryService, product/category/unit/barcode/image/stock APIs and React catalog/inventory screens | Operational stock exists; accounting recognition and reconciliation remain partial |
| HR | Employee profiles/contracts, teams, shifts/attendance, leave, payroll, staff screens and reports are registered in AppModule | Payroll-to-cash concurrency, commissions, advances and other gaps remain explicit |
| Services and bookings | ServicesModule, service catalog, package inclusions, specialist assignments, staff/member booking routes and React workspaces | This is service booking, not proof of general classes/waitlists or a shipped Flutter app |
| RBAC | RolesModule, custom roles and per-role/per-branch permission settings; AuthGuard resolves settings on every request | Backend enforcement remains authoritative; verify route × role × branch × resource and negative tests |
| WhatsApp and notifications | WhatsappModule, templates/accounts/consent/messages/automations; staff notifications and member inbox APIs | API/UI existence does not prove provider delivery, supervised dispatcher operation or production account health |
| Expenses and purchasing | ExpensesModule, PurchasingModule, supplier/purchase/transfer APIs and expense workflows | Inventory-to-GL asset/COGS treatment remains incomplete; production INV-01 migration was not applied at the audit point |
| Financial periods | FinancialPeriodService and period APIs are present | Audit identified a path that can bypass REVIEW; keep as an open financial-control defect |

**Source anchors:** `src/app.module.ts` blob `b4bd834acb86edf523972ed202013b1e8850fdd7`, `src/domain.modules.ts` blob `56e2af24d43e9953cd84a94902b22b3d08895933`, `prisma/schema.prisma` blob `30e4cba6ea111d2e44336a117d26050b7fb2c3d9`, `frontend/src/App.tsx` blob `1a5477282d71be290f1cb0a0d3be4bafb0336d47`, and `docs/openapi.json` blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`.


**Document ID:** DOC-002  
**Baseline:** `main @ 97ba122133febdca19592998ee1c40845be97ee8`  
**Specification:** `MASTER-SYSTEM-EXECUTION-SPECIFICATION-v1.2.1.md`  
**Scope:** ARIMAS GYM operational system — one organization, multiple branches  
**Last reviewed:** 2026-12-07

> This catalog distinguishes implemented backend capability, implemented Admin workflow, partial capability, and planned work. A database model, API route, or passing CI check alone does not establish end-to-end product completion. “Verified” means the specific evidence listed has been checked; it does not imply production deployment verification.

## 1. Product boundaries and evidence rules

- ARIMAS GYM is a single-organization, multi-branch operational system. It is not a multi-tenant SaaS core; do not add `tenant_id` to operational models.
- NestJS services and PostgreSQL are authoritative for business rules, money, membership lifecycle, permissions, branch scope and access decisions.
- `LedgerService` is the only financial journal posting path. Monetary values use decimal-safe representations and currency is never silently mixed.
- **Historical UI statement — superseded:** the source inventory on this document's older baseline described `admin/index.html` + `admin/app.js` + `admin/styles.css` as current. On the audited baseline `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`, the current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4); build output is in `admin-v2/` and is served at `/admin/`. This source fact does not by itself prove production deployment.
- Member-facing API routes exist, but no Flutter member application is present in the repository tree reviewed for this baseline. No Flutter staff application is present.
- The original source inventory (`admin/*`) belongs to the older baseline. For current UI source, use `frontend/`; for the delivered build directory, use `admin-v2/` served at `/admin/`. Backend, schema, API, permission and test facts still require their own exact-SHA evidence.
- Status is capability-specific. A feature may have a working API and still be partial because its required UI, provider, operational controls or acceptance evidence is missing.

### Status vocabulary

| Status | Meaning |
|---|---|
| IMPLEMENTED | The capability exists in backend and/or the identified current UI; the scope column states which. |
| PARTIAL | A meaningful part exists, but one or more required layers, workflows or operational integrations are absent. |
| PLANNED | No production implementation was found in the reviewed source baseline. |
| DECISION REQUIRED | Product, provider, legal, accounting or security decision blocks safe implementation. |
| RELEASE GATE | Must be verified operationally before production readiness can be claimed. |

## 2. Feature catalog

| Feature ID | Capability | Domain owner | Current evidence / implementation | Dashboard | Member app | Staff app | Finance / access relationship | Status |
|---|---|---|---|---|---|---|---|---|
| F-01 | Organization and branch management | Organization | `src/org/*`, Branch model, branch administration routes and controls | Branch administration | N/A | Shared staff branch context | Branch owns currency, timezone and operational scope | IMPLEMENTED |
| F-02 | Staff roles and branch assignments | Identity & Access | `src/auth/*`, permissions, staff assignments, role-policy tests | Staff/assignment controls | N/A | Future shared authentication | Backend permission and branch-scope enforcement | IMPLEMENTED |
| F-03 | Member profiles and search | Members | `src/members/*`, member CRUD, transfer, server pagination, duplicate-phone conflict handling | Member list/profile | Member identity API only | Shared member lookup API | Member links to subscriptions, payments, invoices and access | IMPLEMENTED; workflow coverage PARTIAL |
| F-04 | Plans and subscription products | Subscriptions | Plan routes, Plan/PlanBranch models, branch/selected/all-branch eligibility | Plan administration and sale | No full plan-shopping flow | Shared sale workflow | Plan price/currency feeds subscription sale and invoice | IMPLEMENTED |
| F-05 | Subscription lifecycle | Subscriptions | `src/subscriptions/*`, unified sale/renewal, freeze, unfreeze, cancel, concurrency/idempotency tests | Member profile subscription actions | Read-only member API context | Shared staff workflow | Sale/payment/credit-note and entitlement transitions | IMPLEMENTED for current model |
| MEM-PKG-04-S1 | Membership Policy registry, immutable versions and capability settings foundation | Membership Policy | `src/membership-policies/*`, `MembershipPolicy` / `MembershipPolicyVersion`, capability setting/version models, eight typed allow-listed option keys, OWNER-only API, CAS, immutable snapshots and central audit | OWNER-only React workspace for policy drafts/terms; capability settings API is backend-only in this slice | N/A | Registry + capability settings API foundation | No approval, scheduling, subscription, entitlement, check-in or financial behavior is activated; all eight configurable workflows report NOT_IMPLEMENTED when enabled | PARTIAL — registry UI/API and capability settings API implemented; CI run 49119945152 passed on exact head 28bd1bcb7bf762d4f94c1b47c596b80fb226dbcd |
| F-06 | Payments, receipts, invoices and credit notes | Finance | Payments/refunds/cash sessions/ledger and invoice schema/runtime; invoice list/detail/print UI; issuance and credit-note UI gaps remain | Cash, payment, invoice read/detail/print | No complete payment app | Shared API only | LedgerService, allocations, immutable invoice/credit-note accounting | PARTIAL |
| F-07 | Manual attendance | Access & Attendance | `src/attendance/*`, check-in history and ALLOWED/DENIED decisions | Reception | Visit history API | Shared check-in API | Central entitlement/access decision; audit | IMPLEMENTED |
| F-08 | Member QR access | Access & Attendance | Signed short-lived QR with nonce/replay prevention; current implementation uses 60-second validity | Reception scanner | QR endpoint exists | Shared scanner API | Access decision only; no client-side entitlement authority | IMPLEMENTED; target 30-second policy is not adopted |
| F-09 | Branch reports and trial balance | Reporting | `src/reports/*`, summary/expiring/debtors/trial-balance endpoints; lists of instalments, absent members, refunds, sellers and sold subscriptions (REP-LISTS-01) | Reports | N/A | Authorized staff access | Summary groups revenue and collections by transaction currency; legacy KPI scalar is limited to branch home currency; trial balance and debtor balances remain currency-separated | PARTIAL |
| F-10 | Append-only audit log | Audit & Security | `src/audit/*`, immutable DB protection, atomic audit/business transaction tests, safe payload checks | Read-only audit viewer | N/A | N/A | Captures sensitive financial and access actions | IMPLEMENTED |
| F-11 | CSV import with dry run | Imports | `src/imports/*`, CSV validation/dry-run flow | Import screen | N/A | N/A | Imported records must follow normal service/ledger rules | IMPLEMENTED for CSV; XLSX not native |
| F-12 | Arabic/English localization | Experience | Current Admin is Arabic RTL; English/LTR coverage not implemented | Arabic current UI | Future localization | Future localization | Currency/date formatting must remain locale-safe | PARTIAL |
| F-13 | Member self-service application | Member Experience | `src/member-app/*`: OTP, profile, QR and visits APIs; no Flutter client | N/A | API only; app absent | N/A | Reads member entitlement/access state; cannot grant access | PARTIAL |
| F-14 | Staff web console | Staff Experience | Current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), built to `admin-v2/` and served at `/admin/`; screen-level completion remains subject to current route/API/permission/test evidence | Current web console | N/A | Web console is the staff interface; Flutter staff app is separate future scope | Uses backend permission and branch scope | IMPLEMENTED as a web application; individual workflow completeness must be revalidated |
| F-15 | Renewal reminders and follow-up messaging | Notifications | No notification delivery engine/provider found | Future preferences/status | Future preferences | Future task inbox | Must not be treated as payment/access confirmation | PLANNED |
| F-16 | Trainer profiles and personal training | Training | Completed trainer sessions (TRN-SESS-01); trainers page with load, moving members, session list and comparison (TRN-TEAM-01); no trainer profile | Trainers, trainer workspace, member file | Future booking | Future trainer schedule | Sessions may consume entitlement/payment and require audit | PARTIAL |
| F-17 | Nutrition plans | Training & Wellness | No nutrition domain implementation found | Future | Future | Future | No clinical or nutrition decision authority currently | PLANNED |
| F-18 | Trial memberships and day passes | Membership Products | Not found as a dedicated product/entitlement workflow | Future sales controls | Future purchase/pass | Future issue/validate | Requires explicit product and accounting rules | PLANNED |
| F-19 | POS product sales | Commerce | `src/pos/PosModule` / `PosService`; sale, cancellation and held-order APIs; React POS and Orders screens | Store > POS and Orders | No Flutter shop client | Staff cashier workflow | Coordinates Finance/Ledger, Catalog/Inventory, invoice, payment and audit effects; inventory-to-GL accounting remains partial under F-49 | IMPLEMENTED for current web/API sale workflow; production and full accounting evidence remain separate |
| F-20 | Biometric/turnstile/device integration | Devices | No device adapter/agent found | Future device health | N/A | Future scanner/bridge | Device result cannot bypass backend access decision | PLANNED |
| F-21 | Online payment gateways | Payments | No production gateway adapter verified | Future payment reconciliation | Future payment | Future reconciliation | Provider settlement and idempotent ledger posting required | DECISION REQUIRED |
| F-22 | Trainer commissions and payroll | HR & Finance | `PayrollService`, payroll periods/slips, approval and disbursement APIs and React PayrollPage exist; trainer commission calculation/rules are not evidenced | HR > Payroll | N/A | Staff payroll workspace | Payroll postings use LedgerService; payroll/cash-session concurrency remains an audit risk; commissions remain absent | PARTIAL — payroll exists; trainer commissions remain unimplemented |
| F-23 | Churn, retention and peak-usage analytics | Analytics | No dedicated cohort/churn/occupancy analytics implementation found | Future analytics | N/A | Future manager view | KPI definitions must reconcile to source records | PLANNED |
| F-24 | CSV/XLSX/PDF export | Reporting | CSV import exists; report lists, staff reports and attendance analytics download as CSV in the browser; comprehensive report/document export pipeline not found | Future export controls | Future receipts/documents | Future export controls | Exports require permission, filters, currency and audit | PARTIAL |
| F-25 | Staff leave and advances | HR | Leave types, requests, balances, approvals and React LeavesPage exist; staff advances are not evidenced | HR > Leaves | N/A | Staff leave workspace | Leave approval and balance rules exist; advances remain a separate financial workflow requiring approval and LedgerService treatment | PARTIAL — leave workflow exists; advances remain unimplemented |
| F-26 | Branded member mobile application | Member Experience | No Flutter/mobile app workspace found | N/A | Not implemented | N/A | Uses member APIs; no duplicated business rules | PLANNED |
| F-27 | Public gym website and branch pages | Digital Presence | No public website module found in operational source | Future content administration | Public web | N/A | Public content must not expose private member data | PLANNED |
| F-28 | WhatsApp and AI assistance | Automation | WhatsApp templates, accounts, consent, messages and automation APIs/UI exist under `src/whatsapp/*`; no contextual AI assistant implementation is evidenced on main | Marketing > WhatsApp | Member-side app is absent | Staff messaging workspace | Consent, provider status, queue/retry and outbox delivery must be distinguished; AI remains suggestion-only and cannot perform financial/access/permission decisions | PARTIAL — WhatsApp domain exists; AI assistance remains unimplemented / decision-gated |
| F-29 | Shared class scheduling | Scheduling | No scheduling module or reservation schema found | Future calendar | Future schedule | Future schedule | Booking checks membership/entitlement; no double booking | PLANNED |
| F-30 | Waitlist and automatic promotion | Scheduling | No waitlist implementation found | Future class roster | Future waitlist | Future roster | Promotion must be idempotent and respect booking rules | PLANNED |
| F-31 | Class packs / session bundles | Membership Products | Current subscription session counts exist; standalone class-pack product absent | Future product setup | Future wallet | Future sales | Requires entitlement and expiry rules | PARTIAL |
| F-32 | Leads and follow-ups | CRM | `src/members/leads.service.ts`, lead routes, follow-ups and conversion; stages, calendar, report by source and CSV import in `src/members/lead-views.service.ts` (LEADS-01) | Leads screen | N/A | Shared CRM workflow | Conversion creates member through normal member service | IMPLEMENTED |
| F-33 | Expense management | Finance | `ExpensesService` (EXP-01): record, approve, reject, withdraw, reverse, posted through LedgerService | Finance > Expenses; Settings > Finance > Expenses | N/A | The same routes serve a later staff app | Receipt photo, suppliers and recurring expenses are not built | BUILT (EXP-01) |
| F-34 | Employee attendance | HR | Staff shift templates/plans, attendance scan/events, corrections and reports exist under `src/hr/*` | HR > Shifts and Attendance | N/A | Staff attendance workspace | Separate employee attendance from member check-in; payroll consumes shift/absence data | IMPLEMENTED for current staff attendance workflows; exhaustive operational verification remains separate |
| F-35 | Message templates and automation rules | Notifications & WhatsApp | Staff notification center, member notification inbox APIs, WhatsApp template and automation APIs/UI exist | System notifications and Marketing > WhatsApp | Member notification and service-booking APIs exist; no native client | Staff alert center and messaging screens | Durable outbox records are not proof of external delivery; consent, provider health, retry and idempotency remain required | PARTIAL — in-app notifications and messaging controls exist; production delivery must be verified per provider |
| F-36 | Live occupancy | Access & Analytics | Access decisions/check-ins exist; live occupancy projection not implemented | Future occupancy tile | N/A | Future occupancy view | Must define exits, stale sessions and branch-local time | PARTIAL |
| F-37 | Outstanding-balance access policy | Access & Finance | Access decision includes OUTSTANDING_BALANCE and tests | Reception decision | Member state may be displayed | Shared decision API | Currency/branch debt policy must remain explicit | IMPLEMENTED; policy review required for cross-currency cases |
| F-38 | Member risk/profile completeness indicators | CRM & Analytics | No risk scoring/completeness engine found | Future member insights | Future profile completion | Future member insights | Avoid opaque automated adverse decisions | PLANNED |
| F-39 | Emergency contacts and member alerts | Member Safety | Emergency contact fields exist on Member; alert workflow absent | Member profile fields | Future contact/alert | Future alert view | Privacy and consent controls required | PARTIAL |
| F-40 | QR self-registration with staff approval | Member Acquisition | No self-registration approval workflow found | Future pending registrations | Future registration | Future approval queue | Approved record must use normal member creation path | PLANNED |
| F-41 | Digital waiver and signed consent | Compliance | No waiver/signature workflow found | Future document controls | Future signature | Future review | Consent version, timestamp and retention policy required | PLANNED |
| F-42 | Kiosk attendance mode | Access & Attendance | KIOSK role is least-privileged and limited to check-in capability | Kiosk/reception deployment | N/A | Kiosk mode | Backend still computes and records access decision | IMPLEMENTED |
| F-43 | Trainer portal | Training | No trainer portal or trainer-specific workflow found | Future trainer administration | Future trainer discovery | Future trainer portal | Depends on trainer profile and scheduling | PLANNED |
| F-44 | NFC member cards | Devices | No NFC credential/device integration found | Future card management | Future credential | Future reader | Credential must map to central member identity | PLANNED |
| F-45 | Body measurements and progress photos | Member Wellness | No measurement/media workflow found | Future member profile | Future progress | Future coach review | Sensitive data, access and retention controls required | PLANNED |
| F-46 | Progressive training programs | Training | No workout-program domain found | Future program builder | Future training plan | Future coach assignment | Versioned plan and coach/member permissions required | PLANNED |
| F-47 | Exercise library in Arabic | Training Content | No exercise content library found | Future content management | Future exercise library | Future coach library | Media licensing and content provenance required | PLANNED |
| F-48 | Equipment maintenance | Operations | No maintenance work-order module found | Future equipment register | N/A | Future work orders | May later integrate inventory/spares | PLANNED |
| F-49 | Suppliers and purchase orders | Procurement | `PurchasesService` and `TransfersService` (INV-01): suppliers, goods received with average cost, payments as expenses, transfers between branches, counts and product profit | Store > Inventory and purchases | N/A | The same routes serve a later staff app | Purchase orders before delivery, partial returns and an inventory asset account are not built | PARTIAL (INV-01) |
| F-50 | Internal messages and announcements | Communications | No internal messaging/announcement module found | Future announcements | Future member announcements | Future staff inbox | Consent, targeting, delivery status and audit required | PLANNED |

> **F-53 Branch list prices for organization-wide plans** — present in audited `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec` (`PlanBranchPrice` in Prisma and branch-price APIs). Per-branch prices use each branch's currency; do not infer FX conversion or policy overrides.
> **F-52 Branch opening hours, holidays and closures** — present in audited `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec` (`BranchOpeningHours`, `BranchClosure`, `BranchScheduleService`, schedule APIs and attendance gate). Production migration/deployment state remains separate.

## 3. Current implementation map

| Domain | Source of truth | Current interfaces | Main dependencies |
|---|---|---|---|
| Identity & access | `src/auth/*`, `src/common/permissions.ts` | Admin login, member auth API | Users, staff assignments, refresh tokens, OTP challenges |
| Organization | `src/org/*` | Admin branch/staff/plans administration | Branch, StaffAssignment, Plan, PlanBranch |
| Members & CRM | `src/members/*` | Admin members and leads | Member, Lead, follow-ups, subscriptions |
| Membership & entitlement | `src/subscriptions/*`, `src/entitlements/*` | Admin member profile and subscription actions | Plan, Subscription, access decision |
| Attendance/access | `src/attendance/*` | Admin reception; member QR/visits API | Member, Subscription, entitlement, AccessDecision |
| Finance | `src/finance/*` | Admin cash/payments/invoice read views | Payment, Invoice, CreditNote, Allocation, CashSession, JournalEntry/Line |
| Audit | `src/audit/*` | Admin audit viewer | AuditLog, request context |
| Reporting | `src/reports/*` | Admin reports | Ledger, payments, subscriptions, attendance |
| Imports | `src/imports/*` | Admin CSV import | Members and normal domain services |
| Health | `src/health/*` | Liveness/readiness endpoints | Application and database health |

## 4. Cross-system rules

1. **Member identity:** one member record has a home branch and may access other branches only through explicit plan/entitlement and staff scope rules.
2. **Membership state:** subscription lifecycle, payment state and access entitlement are separate state machines.
3. **Access:** every QR/manual attempt is decided server-side and recorded with a reason; UI cannot grant entry.
4. **Finance:** payment/refund/allocation/credit-note flows use decimal-safe amounts, explicit currency and the central LedgerService. Never sum unlike currencies into a scalar KPI.
5. **Branch scope:** every staff read/write uses server-side permissions and branch authorization; hiding UI controls is not authorization.
6. **Audit:** sensitive mutation and audit record must commit or roll back together; audit data must not contain credentials, OTPs or token material.
7. **Idempotency:** financial and other retry-sensitive commands must define idempotency semantics and duplicate behavior.
8. **Mobile:** mobile clients consume the same backend contracts; no duplicated financial, entitlement, branch or access rules.
9. **SaaS boundary:** `arimasgym-platform` remains a future separate control plane. This operational repository remains independent and has no tenant column.
10. **AI boundary:** AI may assist with explanations and drafts but cannot autonomously mutate money, access, prices, permissions, member status or clinical decisions.

## 2.1 MEM-PKG-04 current implementation boundary

The current feature branch contains the Membership Policy registry/version foundation and its OWNER-only React workspace: OWNER-only access, organization/branch-scoped DRAFT records, descriptive-only versioned content, append-only version snapshots and central audit. Approval routing, separation-of-duties defaults, activation, policy evaluation, enforcement, feature toggles, analytics and AI are not implemented by Slice 1. The rejected Evaluation & Decision Transparency and Policy Dependencies Management proposals remain excluded.

## 5. Evidence and verification levels

| Level | Evidence | What it proves |
|---|---|---|
| L0 — Documented | Feature appears in this catalog or design docs | Intent only |
| L1 — UI present | Screen/control exists | Presentation only |
| L2 — API present | Controller/service and route contract exist | Server surface exists |
| L3 — Integrated | UI calls real API and displays server result | Connected workflow |
| L4 — Tested | Automated unit/E2E/browser tests pass | Tested behavior in CI |
| L5 — Operationally verified | Deployed environment, real provider/device and restore/monitoring evidence | Operational readiness for the specific scope |

A feature must not be described as production-ready solely because CI passes. Record evidence per capability in `docs/REQUIREMENTS-TRACEABILITY.md` when that document is completed.

## 6. Known gaps and next dependencies

- Complete CORE-003 member edit/transfer/statement error-state browser coverage.
- Finish invoice issuance/credit-note issue workflows, tax policy and printable document controls before declaring finance UI complete.
- Resolve REP-001 currency-safe summary/KPI contracts before using mixed-currency totals.
- Complete EVT-001 event definitions before introducing outbox, queues or notification automation.
- Decide and test the OTP delivery provider before enabling member OTP in production.
- **Superseded migration plan:** the earlier proposal to introduce a separate `/admin-v2/` route and retain the legacy `/admin/` route is no longer the current source/runtime description. The audited main baseline uses `frontend/` as the React source and serves its `admin-v2/` build output at `/admin/`. Reconcile any remaining screen migration or legacy-retirement work against current code and deployment evidence.
- Build Flutter member/staff apps only against approved API contracts and permission matrices.
- **Current-scope correction:** POS sale flows exist and coordinate inventory, invoice, payment and audit effects; this does not mean the full inventory/procurement accounting lifecycle is complete. Inventory asset recognition, purchase-receipt posting, COGS, and count/transfer accounting remain incomplete/deferred under INV-01. Payroll approval/payment locks exist, while commissions, leave and advances remain incomplete. Scheduling, device bridge and advanced AI runtime capabilities must be checked against their own current contracts and evidence; do not classify all POS, inventory or HR work as wholly unimplemented.
- Backup/restore, deployment identity, production smoke tests and monitoring remain release gates.

## 7. Maintenance

Update this catalog in the same PR that changes a feature's status or cross-domain contract. Every status change must include:
- Feature ID and changed status.
- Source files and database models/migrations.
- API operations and permissions.
- Dashboard/member/staff screen and action IDs.
- Ledger/access/event/reporting effects.
- Automated test names and CI run.
- Remaining operational verification.

Do not mark a feature IMPLEMENTED when its required interface or provider is missing. Do not mark a feature VERIFIED without the evidence appropriate to its risk.
