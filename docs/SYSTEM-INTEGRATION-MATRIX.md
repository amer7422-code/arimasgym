# ARIMAS GYM — System Integration Matrix

> **Freshness notice — 29 December 2026:** Current audited source baseline is `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. The detailed rows below retain their earlier baseline; the current registered integration delta is summarized immediately below. Current employee UI source is `frontend/` and build output is served from `admin-v2/` at `/admin/`. Outbox/inbox primitives do not prove an active external publisher.

## Current integration registration delta — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

**Composition root:** `src/app.module.ts` blob `b4bd834acb86edf523972ed202013b1e8850fdd7`; **OpenAPI:** `docs/openapi.json` blob `396e7d0f323c5b2208ec2f70ba45610278cf0ac6`. The complete module registration is owned by [DOMAIN-RELATIONSHIP-MAP §1.1](./DOMAIN-RELATIONSHIP-MAP.md). Current integrations absent from the older table include:

| Capability | Current backend integration | Current staff UI / client surface | Boundary that must not be overstated |
|---|---|---|---|
| Catalog / inventory / POS | CatalogModule, PosModule; InventoryService is the stock writer | Products, Categories, Inventory, POS and Orders React pages | Sale atomicity does not complete inventory accounting |
| Procurement | PurchasingModule, ExpensesModule | Inventory/purchases workspace | INV-01 production migration and inventory-to-GL accounting are separate |
| Configurable RBAC | RolesModule, request-time permission resolution in AuthGuard | Roles workspace | No client-side permission check replaces backend route/resource enforcement |
| HR | Employee contracts, profiles, teams, shifts, attendance, leave, payroll and staff screens modules | HR shifts, attendance, leaves, payroll, employee file and reports | Commissions, advances and payroll concurrency remain gaps |
| Services | ServicesModule | Services and Bookings pages; member APIs | Not general class scheduling or proof of Flutter delivery |
| WhatsApp | WhatsappModule with template/account/consent/message/automation APIs | WhatsApp settings, accounts, templates, messages and automations | Provider configuration and external delivery are runtime facts, not route facts |
| Notifications | NotificationsModule, staff alert APIs and Member-owned notification inbox APIs | Notification bell; member API | In-app notification persistence/read state is not outbound provider delivery |
| Approvals / period controls | ApprovalsModule, FinancialPeriodService | Approvals and finance period API | Financial REVIEW bypass risk remains open |
| Screen layout / dashboard customization | ScreenLayoutsModule, DashboardCustomizationModule | Settings and dashboard preferences | Visibility must be checked against current permission and screen settings |

**Event boundary:** Outbox/Inbox and worker-heartbeat/dead-letter primitives are present. Do not describe a supervised external event dispatcher, provider delivery or consumer receipt as live without exact runtime/production evidence.


**Document ID:** DOC-004  
**Baseline:** `main @ 42267311d232f35e338c13bfbe625a967edcf389`  
**Depends on:** DOC-002 Master Feature Catalog; DOC-003 Domain Relationship Map  
**Source evidence:** `src/domain.modules.ts`, `docs/openapi.json`, `docs/RBAC-PERMISSION-MATRIX.md`, `docs/DASHBOARD-SCREEN-MAP.md`, `docs/ADMIN-ACTION-CATALOG.md`, `prisma/schema.prisma`  
**Last reviewed:** 2026-12-07

> This matrix describes integrations present in the current operational repository. An API route does not prove a mobile app, complete UI workflow, provider connection or production readiness. Missing layers are explicitly marked.

## 1. System boundary and integration rules

- The operational product is one organization with multiple branches. There is no tenant layer in this database.
- NestJS services are authoritative for business rules; PostgreSQL is authoritative for persisted state.
- **Historical UI statement — superseded:** the older matrix baseline described `admin/*` plain JavaScript as the current Admin and React/Vite/Tailwind as a migration target. On the audited baseline `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`, the current employee UI source is `frontend/` (React + TypeScript + Vite + Tailwind CSS v4), with build output in `admin-v2/` served at `/admin/`. Production deployment still requires separate environment evidence.
- Member API endpoints exist, but a Flutter member client is not present. A Flutter staff client is not present.
- Finance mutations must pass through the Finance domain and `LedgerService`; UI clients never post journal entries directly.
- Staff authorization is the combination of permission and backend-enforced branch scope. Hiding a button is not authorization.
- Access is decided by the backend and recorded as an immutable access decision. QR nonce replay protection is not delegated to the client.
- PostgreSQL outbox/inbox persistence and worker-lifecycle primitives are present, but a supervised external dispatcher and production notification providers/consumers are not enabled. POS sale flows exist and integrate inventory, invoice, payment and audit effects; this does not establish complete inventory/procurement accounting, which remains partial/deferred under INV-01. Booking, device and remaining HR capabilities must be evaluated individually against current contracts and evidence; the detailed integration rows below are an older snapshot, not a current absence/completion inventory.
- SaaS control-plane integration remains external/future; no operational tenant identifier is introduced.

## 2. Domain-to-layer integration

| Capability group | NestJS module | Controller / service owner | Persisted models | Current UI / client | Permission / policy boundary | Verification evidence |
|---|---|---|---|---|---|---|
| Identity & sessions | AuthModule | AuthController / AuthService | User, StaffAssignment, RefreshToken, OtpChallenge | ADM-LOGIN; Member auth APIs | Authentication guards; session version; password change policy | test/auth.e2e-spec.ts; permissions suite |
| Organization & staff | OrgModule | BranchesController, StaffController / OrgService | Branch, User, StaffAssignment | ADM-ADMIN | branch.manage; staff.manage for other accounts; staff.self.update for own name/phone/email via /staff/me; backend branch/role grant checks | permissions, operations and staff-security E2E |
| Members & CRM | MembersModule | MembersController, LeadsController / MembersService, LeadsService | Member, Lead, LeadFollowUp | ADM-MEMBERS; ADM-LEADS | member.read/write; lead.manage; branch scope | operations E2E; member/lead browser flows |
| Plans & subscriptions | SubscriptionsModule | PlansController, SubscriptionsController / SubscriptionsService | Plan, PlanBranch, Subscription, SubscriptionFreeze | ADM-ADMIN; ADM-MEMBERS | plan.manage; subscription.sell/freeze/cancel; entitlement validation | subscription lifecycle E2E |
| Finance & documents | FinanceModule | CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController / FinanceService, InvoicesService, LedgerService | CashSession, Payment, PaymentAllocation, Invoice, InvoiceLine, CreditNote, CreditNoteLine, JournalEntry, JournalLine, LedgerAccount | ADM-CASH; ADM-INVOICES; ADM-MEMBERS | cash.session; payment.collect/refund/allocate; invoice.read; all postings through LedgerService | finance and invoice E2E; ledger invariant CI |
| Attendance & access | AttendanceModule | AttendanceController, AttendanceCalendarController, AttendanceAnalyticsController / AttendanceService, AttendanceAnalyticsService | AccessDecision, UsedQrNonce, Member.gender, Lead, Subscription | ADM-RECEPTION; member profile attendance calendar; attendance analytics workspace | checkin.record; checkin.history.read; attendance.analytics.read; attendance.analytics.all_branches (ORG); attendance.report.export; member audience for self-service; central server decision | access/QR replay, calendar, analytics aggregation, RBAC and export E2E |
| Member API | MemberAppModule | MemberAppController / MemberAppService; OTP_SENDER adapter | User, Member, OtpChallenge, AccessDecision | Member app APIs only; no Flutter app in repo | member audience; OTP provider currently configurable and production delivery not verified | auth/access E2E; provider release gate |
| Reporting & audit | ReportsModule | ReportsController, AuditLogsController / ReportsService | Branch, JournalEntry, JournalLine, Payment, Member, Subscription, AccessDecision, AuditLog | ADM-REPORTS; ADM-AUDIT | report.view; audit.read; branch-scoped reads and currency separation | reports and audit E2E; CI |
| Imports | ImportsModule | ImportsController / ImportsService | Member plus normal domain services | Admin import screen | import.run; branch scope; normal member creation path | import validation and operations E2E |
| Health | HealthController | HealthController / Prisma readiness query | PostgreSQL connectivity | Render healthCheckPath /health; /health/ready | Public; readiness query timeout 2 seconds | CI health and deployment smoke test |

## 3. API contract inventory

The operation IDs below are copied from the current `docs/openapi.json` contract. The OpenAPI route/auth drift check runs in CI. Required permission metadata is shown as declared in the contract; service-level branch checks remain mandatory.

| Method + path | Operation ID | Auth audience | Required permission | API tag |
|---|---|---|---|---|
| `GET /health` | `get_health` | public | لا توجد صلاحية إضافية موثقة | Health |
| `GET /health/live` | `get_health_live` | public | لا توجد صلاحية إضافية موثقة | Health |
| `GET /health/ready` | `get_health_ready` | public | لا توجد صلاحية إضافية موثقة | Health |
| `POST /auth/staff/login` | `post_auth_staff_login` | public | لا توجد صلاحية إضافية موثقة | Authentication |
| `POST /auth/refresh` | `post_auth_refresh` | public | لا توجد صلاحية إضافية موثقة | Authentication |
| `POST /auth/logout` | `post_auth_logout` | public | لا توجد صلاحية إضافية موثقة | Authentication |
| `POST /auth/password` | `post_auth_password` | staff | لا توجد صلاحية إضافية موثقة | Authentication |
| `GET /auth/me` | `get_auth_me` | staff | لا توجد صلاحية إضافية موثقة | Authentication |
| `POST /member/auth/otp/request` | `post_member_auth_otp_request` | public | لا توجد صلاحية إضافية موثقة | Member App |
| `POST /member/auth/otp/verify` | `post_member_auth_otp_verify` | public | لا توجد صلاحية إضافية موثقة | Member App |
| `POST /member/auth/refresh` | `post_member_auth_refresh` | public | لا توجد صلاحية إضافية موثقة | Member App |
| `POST /member/auth/logout` | `post_member_auth_logout` | public | لا توجد صلاحية إضافية موثقة | Member App |
| `GET /member/me` | `get_member_me` | member | لا توجد صلاحية إضافية موثقة | Member App |
| `GET /member/me/qr` | `get_member_me_qr` | member | لا توجد صلاحية إضافية موثقة | Member App |
| `GET /member/me/visits` | `get_member_me_visits` | member | لا توجد صلاحية إضافية موثقة | Member App |
| `GET /branches` | `get_branches` | staff | لا توجد صلاحية إضافية موثقة | Organization |
| `POST /branches` | `post_branches` | staff | `branch.manage` | Organization |
| `PATCH /branches/{id}` | `patch_branches_id` | staff | `branch.manage` | Organization |
| `GET /staff` | `get_staff` | staff | `staff.manage` | Organization |
| `POST /staff` | `post_staff` | staff | `staff.manage` | Organization |
| `PATCH /staff/me` | `patch_staff_me` | staff | `staff.self.update` | Organization / own account |
| `PATCH /staff/{userId}` | `patch_staff_userId` | staff | `staff.manage` (another account only) | Organization |
| `POST /staff/{userId}/password` | `post_staff_userId_password` | staff | `staff.manage` | Organization |
| `PUT /staff/{userId}/assignments` | `put_staff_userId_assignments` | staff | `staff.manage` | Organization |
| `POST /staff/{userId}/disable` | `post_staff_userId_disable` | staff | `staff.manage` | Organization |
| `POST /staff/{userId}/enable` | `post_staff_userId_enable` | staff | `staff.manage` | Organization |
| `GET /plans` | `get_plans` | staff | لا توجد صلاحية إضافية موثقة | Subscriptions |
| `POST /plans` | `post_plans` | staff | `plan.manage` | Subscriptions |
| `PATCH /plans/{id}` | `patch_plans_id` | staff | `plan.manage` | Subscriptions |
| `POST /subscriptions` | `post_subscriptions` | staff | `subscription.sell` | Subscriptions |
| `GET /subscriptions/{id}` | `get_subscriptions_id` | staff | `member.read` | Subscriptions |
| `POST /subscriptions/{id}/freeze` | `post_subscriptions_id_freeze` | staff | `subscription.freeze` | Subscriptions |
| `POST /subscriptions/{id}/unfreeze` | `post_subscriptions_id_unfreeze` | staff | `subscription.freeze` | Subscriptions |
| `POST /subscriptions/{id}/cancel` | `post_subscriptions_id_cancel` | staff | `subscription.cancel` | Subscriptions |
| `GET /members` | `get_members` | staff | `member.read` | Members |
| `POST /members` | `post_members` | staff | `member.write` | Members |
| `GET /members/{id}` | `get_members_id` | staff | `member.read` | Members |
| `PATCH /members/{id}` | `patch_members_id` | staff | `member.write` | Members |
| `POST /members/{id}/transfer` | `post_members_id_transfer` | staff | `member.write` | Members |
| `GET /members/{id}/statement` | `get_members_id_statement` | staff | `member.read` | Members |
| `GET /leads` | `get_leads` | staff | `lead.manage` | CRM |
| `POST /leads` | `post_leads` | staff | `lead.manage` | CRM |
| `PATCH /leads/{id}` | `patch_leads_id` | staff | `lead.manage` | CRM |
| `POST /leads/{id}/follow-ups` | `post_leads_id_follow_ups` | staff | `lead.manage` | CRM |
| `POST /leads/{id}/convert` | `post_leads_id_convert` | staff | `lead.manage`, `member.write` | CRM |
| `GET /cash-sessions` | `get_cash_sessions` | staff | `cash.session` | Finance |
| `POST /cash-sessions/open` | `post_cash_sessions_open` | staff | `cash.session` | Finance |
| `POST /cash-sessions/{id}/close` | `post_cash_sessions_id_close` | staff | `cash.session` | Finance |
| `POST /payments` | `post_payments` | staff | `payment.collect` | Finance |
| `GET /payments` | `get_payments` | staff | `payment.collect` | Finance |
| `GET /payments/{id}` | `get_payments_id` | staff | `payment.collect` | Finance |
| `POST /payments/{id}/allocations` | `post_payments_id_allocations` | staff | `payment.allocate` | Finance |
| `POST /payments/{id}/refund` | `post_payments_id_refund` | staff | `payment.refund` | Finance |
| `POST /payment-allocations/{id}/reverse` | `post_payment_allocations_id_reverse` | staff | `payment.allocate` | Finance |
| `GET /invoices` | `get_invoices` | staff | `invoice.read` | Finance |
| `GET /invoices/{id}` | `get_invoices_id` | staff | `invoice.read` | Finance |
| `POST /check-ins` | `post_check_ins` | staff | `checkin.record` | Access |
| `GET /check-ins` | `get_check_ins` | staff | `checkin.record` | Access |
| `GET /reports/summary` | `get_reports_summary` | staff | `report.view` | Reports |
| `GET /reports/expiring` | `get_reports_expiring` | staff | `report.view` | Reports |
| `GET /reports/debtors` | `get_reports_debtors` | staff | `report.view` | Reports |
| `GET /reports/trial-balance` | `get_reports_trial_balance` | staff | `report.view` | Reports |
| `GET /audit-logs` | `get_audit_logs` | staff | `audit.read` | Audit |
| `POST /imports/members` | `post_imports_members` | staff | `import.run` | Imports |
| `GET /outbox/dead-letters` | `list_outbox_dead_letters` | staff | `branch.manage` (OWNER only) | Outbox operations | 
| `POST /outbox/dead-letters/:eventId/replay` | `replay_outbox_dead_letter` | staff | `branch.manage` (OWNER only) | Outbox operations |
| `GET /outbox/workers` | `list_outbox_workers` | staff | `branch.manage` (OWNER only) | Outbox operations |

**Important contract limits:** response schemas are intentionally broad for several endpoints; do not infer a strict response DTO from a successful route registration. Pagination is `page/pageSize` (default 1/50, maximum 100) for high-volume lists and returns `items,total,page,pageSize`. Monetary API values are decimal strings. Error responses use the documented request-correlated envelope.

## 4. UI and client integration coverage

| Surface | Current connected scope | Missing / not verified |
|---|---|---|
| Admin login | Staff login, refresh, logout, authenticated identity | MFA is not implemented |
| Reception | Member/QR lookup and server-side check-in decision | Physical turnstile/device integration |
| Members | Search, pagination, profile, edit, transfer, statement, subscription and payment actions | Full member self-service mobile app |
| Leads | Create, update, follow-up and convert | Automated messaging and campaign engine |
| Cash & payments | Cash sessions, collection, refund, allocation and reconciliation views | External payment gateway settlement adapter |
| Invoices | List, detail and immutable print view | Issue/credit-note UI workflow remains incomplete |
| Reports | Summary, expiring subscriptions, debtors and trial balance | Summary revenue and collections are grouped by transaction currency; legacy scalar fields represent only the branch home currency |
| Audit | Branch-scoped read-only audit history | Export workflow is not claimed |
| Administration | Branch, staff, role/assignment and plan management | Dynamic custom RBAC roles are not implemented |
| Member API | OTP/auth, profile, QR and visits endpoints | Flutter app and production OTP delivery provider |
| Staff mobile | No mobile client surface | Flutter staff app not implemented |

## 5. Cross-domain critical workflows

| Workflow | Entry point | Required API/domain path | State and database effects | Finance / access effects | UI / verification |
|---|---|---|---|---|---|
| Register member | ADM-MEMBERS | `POST /members` → MembersService | Member + home branch; audit event | No ledger posting at profile creation | Member screen; operations E2E |
| Convert lead | ADM-LEADS | `POST /leads/{id}/convert` → LeadsService + MembersService | Lead conversion link + Member | No implicit payment | Leads screen; branch/duplicate tests |
| Sell/renew subscription | Member profile | `POST /subscriptions` → SubscriptionsService → Finance services | Subscription and entitlement snapshot | Invoice/payment/journal effects through LedgerService | Member workflow; subscription/finance E2E |
| Collect payment | ADM-CASH / member profile | `POST /payments` → FinanceService → LedgerService | Payment, receipt, journal entry/lines; optional cash session | Double-entry journal; currency and branch validation | Cash screen; finance E2E |
| Refund payment | ADM-CASH | `POST /payments/{id}/refund` → FinanceService → LedgerService | Refund payment and reversal journal | Refund policy checks unallocated value; immutable original retained | Cash screen; refund tests |
| Allocate payment | ADM-CASH / invoice | `POST /payments/{id}/allocations` → InvoicesService | PaymentAllocation links payment to invoice | Same member/currency and allocation limits validated | Cash/invoice screens; allocation SQL guards |
| Issue access decision | ADM-RECEPTION | `POST /check-ins` → AttendanceService / entitlement | AccessDecision + nonce consumption | Entitlement, balance, branch, subscription and replay checks | Reception; access E2E |
| Member self-service | Member API | `/member/auth/*`, `/member/me*` → MemberAppService | OTP challenge/token and member-scoped reads | No client authority to alter money or grant access | API only; Flutter client absent |
| Reports | ADM-REPORTS | `GET /reports/*` → ReportsService | Read-only aggregates by branch and date | Revenue and collections are grouped by journal/payment currency; no mixed-currency scalar | Reports screen; E2E and browser currency regression tests |
| Audit review | ADM-AUDIT | `GET /audit-logs` → audit read controller | Read-only audit rows | Sensitive data must be redacted; audit is append-only | Audit screen; audit immutability tests |

## 6. Events, queues and notifications

**Current state:** PostgreSQL outbox/inbox persistence, the versioned event catalog, transactional producers, `OutboxService` claim/ack/retry/replay primitives, owner-only dead-letter inspection/replay APIs with audit records, and an owner-only worker heartbeat read API are implemented. `OutboxService` is registered through the global `AuditModule` and is used by transaction-owning domain services. A supervised PostgreSQL-polling dispatcher, production notification provider and external consumers are not enabled. The outbox table is the queue; `claimBatch()` already uses `FOR UPDATE SKIP LOCKED` and persisted leases, so Redis/BullMQ is not a prerequisite.

Therefore:
- Treat an outbox row as a durable event awaiting delivery, not as proof that another service received it.
- Do not promise email/SMS/WhatsApp delivery from the current system.
- OTP sender is an adapter selected by configuration (memory/log/disabled); production delivery is a release dependency, not verified by the API route.
- Any future dispatcher/consumer must preserve source-transaction atomicity, consumer idempotency, bounded retry, aggregate ordering and observable delivery status.
- Notification delivery must never be treated as proof of payment or access authorization.

## 7. External runtime integration and deployment

| Integration | Current configuration / evidence | Readiness status |
|---|---|---|
| PostgreSQL | Prisma datasource uses `DATABASE_URL`; `GET /health/ready` runs `SELECT 1` with a 2-second timeout | Configured in code; actual Render connectivity must be verified in deployed environment |
| Render web service | Service `srv-dcan75e8bjmc73anv25g` (Frankfurt, auto-deploy `main`), domain `www.arimasgym.com` (apex redirects to www); start runs `scripts/migrate-deploy.cjs` (direct connection) then `node dist/main`; `render.yaml` mirrors it with health path `/health/ready` | Verified 2026-12-07: `/health/live` and `/health/ready` 200 on www.arimasgym.com (see `docs/RENDER-READINESS-VERIFICATION.md`) |
| Neon PostgreSQL | Production database (eu-central-1), pooled host for the app, direct host for migrations | Host confirmed from the Render deploy log; credentials only in the Render dashboard |
| GitHub Actions | CI provisions disposable PostgreSQL 18 (production: Neon PostgreSQL 18), validates schema/migrations, lint, typecheck, OpenAPI, build, unit/e2e and browser tests | Latest main run must be checked to completion |
| Secrets | `DATABASE_URL` is declared as non-synced Render environment value; GitHub secret is used only if a workflow explicitly references it | Secret presence reported by operator; value is never read or printed |
| Device / turnstile | No adapter or agent found in current module graph | Planned |
| SaaS control plane | Separate repository boundary | Future only |

## 8. Integration gaps and dependency order

1. **DOC-005:** complete the physical database relationship map and SQL-only constraint inventory.
2. **DOC-006 / DOC-007:** document end-to-end failure paths and requirement-to-test traceability.
3. **API-002:** close response DTO/error/pagination contract gaps; keep OpenAPI and route metadata checks in CI.
4. **FIN-INV-UI:** complete invoice issuance and credit-note issue workflows with immutable print/document rules.
5. **EVT-001 / EVT-002:** define event taxonomy and transactional outbox before queues/notifications.
6. **NOT-001:** choose and verify production OTP/notification providers, consent, retry, and delivery observability.
7. **MOB-M / MOB-S:** build Flutter clients only against approved contracts and the existing authorization model.
8. **OPS-BACKUP-001 / REL-001:** prove backup restore, production smoke, monitoring and rollback before production readiness claims.

## 9. Maintenance and acceptance

Update this matrix in the same PR that changes a module/API/UI integration. Every changed row must include:
- exact operation ID and path;
- controller/service owner and model(s);
- permission and branch-scope behavior;
- actual dashboard/member/staff screen and action ID;
- ledger/access/audit/event/report effects;
- test file/test case and CI run;
- missing provider or operational verification.

A layer that does not exist must remain marked absent/planned. Do not mark a feature end-to-end merely because its backend route exists.
