# ARIMAS GYM — End-to-End Workflow Catalog


> **Freshness notice — 29 December 2026:** The workflow rows below retain their earlier baseline and have not all been re-executed or revalidated on `main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. Use them as workflow specifications, not proof of current production behavior. The current audit delta in [MAIN-RECONCILIATION](./MAIN-RECONCILIATION-v1.2.1.md) identifies known financial, period-control, reporting and scope risks that must remain open until linked to exact API, permission, test and environment evidence.


**Document ID:** DOC-006  
**Baseline:** `main @ 42267311d232f35e338c13bfbe625a967edcf389`  
**Sources:** `src/domain.modules.ts`, controllers/services, `docs/openapi.json`, `docs/RBAC-PERMISSION-MATRIX.md`, `docs/ADMIN-ACTION-CATALOG.md`, E2E/browser tests  
**Scope:** workflows implemented in the current operational application. Future workflows are listed as planned and are not represented as live.

## 1. Workflow execution rules

1. Backend services own validation, authorization, branch scope, lifecycle transitions, money and access decisions.
2. The UI sends commands and renders authoritative responses; it does not optimistically declare success.
3. Retry-sensitive mutations use `Idempotency-Key`; same key/same request replays the stored response, while key reuse with a different request is rejected.
4. Every staff operation must pass both permission and branch-scope checks.
5. Sensitive business mutation and audit record are committed atomically. Audit failure rolls back the business mutation.
6. Journal entries are posted only through `LedgerService`; journal rows and issued financial documents are immutable. Corrections use reversals/credit notes.
7. Currency is an explicit dimension. No aggregation may silently combine unlike currencies.
8. Access is decided by the backend and recorded; the client cannot grant entry.
9. API route existence does not imply a Flutter app, notification provider, external gateway or device adapter exists.

## 2. Implemented workflows

## 2.1 Current-main workflow additions — main @ 6fa1b61cb8116399e3fdd94e74e4875ab7a89cec

The earlier WF-001…WF-011 descriptions are retained as workflow specifications, not proof that every current workflow has been re-executed. The following additional workflow families are present in the current main code/API surface; detailed transaction, race, recovery and acceptance rules remain owned by their feature specifications and domain services.

| Workflow family | Current entry points / owner | Cross-domain effects | Known acceptance / release boundary |
|---|---|---|---|
| POS sale, cancellation and held-order recovery | `src/pos/PosService`; `frontend/src/features/store/*`; `/pos/*` | Catalog stock, Finance/Ledger, invoice/payment, audit, idempotency and held-order claims | Inventory-to-GL asset/COGS accounting remains incomplete; held-order concurrency/recovery requires exact test evidence |
| Product catalog and stock | `src/catalog/*`; `/catalog/*`, `/inventory/*` | Product/barcode/image, stock movements, thresholds and reporting | Operational stock capability is not full inventory accounting |
| Supplier purchase and branch stock transfer | `src/purchasing/*`; `/purchases/*`, `/stock-transfers/*` | Inventory service plus expense/payment paths | Purchase receipt, COGS, inventory asset and count/transfer ledger treatment remain partial; production migration state is separate |
| Expense lifecycle | `src/finance/expenses.service.ts`; `/expenses/*`; EXP-01 | Approval, audit and LedgerService posting | Do not infer all expense attachments/recurrence or reporting semantics are complete |
| Financial period lifecycle | `src/finance/financial-period.service.ts`; `/finance/periods/*` | Period status and financial posting controls | REVIEW bypass risk is open; preserve as a financial-control defect |
| Employee shifts and attendance | `src/hr/shifts.service.ts`, `staff-attendance.service.ts`; `/hr/shifts/*`, `/hr/attendance/*` | Staff schedules, attendance events/corrections, payroll inputs | Staff attendance must remain separate from member access/check-in |
| Employee leave | `src/hr/leaves.service.ts`; `/hr/leaves/*` | Leave types, allowance/balance, requests and approvals | Advances are not part of this workflow |
| Payroll | `src/hr/payroll.service.ts`; `/hr/payroll/*` | Calculation, review, approval, payslips and LedgerService disbursement | Payroll/cash-session concurrency evidence remains insufficient; commissions remain absent |
| Services and bookings | `src/services/*`; `/services/*`, `/service-bookings/*`, `/member/services/*` | Package service balances, specialist availability, booking, payment/refund and member self-service API | General classes/waitlists and native member app are not implied |
| WhatsApp messaging and automation | `src/whatsapp/*`; `/whatsapp/*` | Consent, templates, accounts, queue, automation and outbox integration | A persisted message/outbox row is not proof of provider delivery or successful recipient receipt |
| Roles and permission settings | `src/roles/*`, `src/auth/staff-loader.ts`; `/roles/*` | Role settings are resolved into request-time staff scope | Owner-level role management and route × role × branch negative tests remain security-sensitive |

### WF-001 — Staff authentication and session lifecycle

- **Actors:** OWNER, BRANCH_MANAGER, RECEPTIONIST, ACCOUNTANT, TRAINER, KIOSK.
- **Preconditions:** active User; valid password; at least one valid staff assignment.
- **API:** `POST /auth/staff/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password`.
- **Permission:** login/refresh/logout are public token lifecycle endpoints; protected requests require STAFF audience. Permissions are evaluated separately.
- **State:** User last-login/session-version state; hashed RefreshToken family, rotation and revocation.
- **Success:** access/refresh token pair; current role assignments and branch scope are loaded from database on authenticated requests.
- **Failure paths:** bad password/disabled user/no staff assignment → unauthorized; throttling → 429; spent refresh token replay revokes the family; audit write failure rolls back login/session mutation.
- **Security:** member-audience tokens cannot be used as staff tokens. New/reset passwords require password change before normal staff routes.
- **UI:** ADM-LOGIN; AUTH-001/002/003.
- **Tests:** `test/auth.e2e-spec.ts`, `test/auth-security.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin.spec.cjs`.

### WF-002 — Create member and open profile

- **Actor:** staff with `member.write`; reading requires `member.read`.
- **Preconditions:** selected home branch is in caller scope; phone is valid E.164 and unique.
- **API:** `POST /members`, `GET /members`, `GET /members/{id}`.
- **State:** Member with generated member number and home-branch FK; audit row in same transaction.
- **Success:** server returns the persisted member profile; UI refreshes from API.
- **Failure paths:** duplicate phone → conflict; unknown/out-of-scope branch or resource → rejected/not found; audit failure → member creation rolled back.
- **Currency/ledger:** profile creation alone does not post a journal entry.
- **UI:** ADM-MEMBERS; MEM-001/002/003.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin.spec.cjs`.

### WF-003 — Member edit and branch transfer

- **Actor:** staff with `member.write`; member must be visible in caller branch scope.
- **API:** `PATCH /members/{id}`, `POST /members/{id}/transfer`, with `GET /members/{id}` refresh.
- **State:** editable profile fields or homeBranchId update; audit captures before/after or transfer metadata.
- **Success:** UI requires explicit confirmation for transfer and refreshes persisted profile.
- **Failure paths:** IDOR/out-of-scope member or target branch is rejected; invalid/duplicate phone is rejected; audit failure rolls back.
- **Finance/access:** transfer does not rewrite historical payment/journal/access branch attribution.
- **UI:** ADM-MEMBERS; MEM-004/005.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin.spec.cjs`.

### WF-004 — Lead follow-up and conversion

- **Actor:** staff with `lead.manage`; conversion also requires `member.write`.
- **API:** `POST /leads`, `PATCH /leads/{id}`, `POST /leads/{id}/follow-ups`, `POST /leads/{id}/convert`.
- **State:** branch-scoped Lead, append-only LeadFollowUp records, optional unique convertedMemberId.
- **Success:** lead converts through the normal member creation service; generated member number is returned.
- **Failure paths:** out-of-scope lead/branch, duplicate conversion, duplicate member phone or audit failure prevents partial conversion.
- **Finance:** conversion does not itself sell a subscription or collect payment.
- **UI:** ADM-LEADS; LEAD-001 through LEAD-005.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`.

### WF-005 — Plan setup and subscription sale/renewal

- **Actors:** OWNER manages plans; staff with `subscription.sell` sells within permitted branch scope.
- **API:** `POST /plans`, `PATCH /plans/{id}`, `GET /plans`, `POST /subscriptions`, `GET /subscriptions/{id}`.
- **Preconditions:** active plan; plan currency matches sale branch currency; branch/plan eligibility and member visibility are valid.
- **State:** Subscription snapshots plan price, currency, dates, branch-access policy, allowed branch IDs, remaining sessions and freeze limits. Invoice and journal effects are created through finance services.
- **Idempotency:** sale requires `Idempotency-Key`; same request does not sell twice.
- **Renewal:** sequential renewal is allowed; overlapping dates are rejected; concurrent sales are serialized per member.
- **Failure paths:** duplicate request, overlap, inactive plan, invalid branch/currency, out-of-scope member or audit/ledger failure aborts transaction.
- **UI:** ADM-ADMIN and ADM-MEMBERS; MEM-007.
- **Tests:** `test/operations.e2e-spec.ts`; finance and ledger invariants in the same suite.

### WF-006 — Freeze, unfreeze and cancel subscription

- **Actor:** `subscription.freeze` for freeze/unfreeze; `subscription.cancel` for cancellation.
- **API:** `POST /subscriptions/{id}/freeze`, `POST /subscriptions/{id}/unfreeze`, `POST /subscriptions/{id}/cancel`.
- **State:** Subscription status and SubscriptionFreeze history; freeze days are checked against plan limits.
- **Unfreeze:** duration extension/credited days are calculated by backend; UI does not edit dates directly.
- **Cancel:** cancellation reverses the related sale financial effect through finance/ledger services; immutable posted rows are not edited.
- **Failure paths:** invalid state transition, freeze-limit violation, unauthorized branch, already-cancelled or concurrent state change is rejected.
- **UI:** ADM-MEMBERS; MEM-008/009.
- **Tests:** `test/operations.e2e-spec.ts`.

### WF-007 — Collect payment, allocate credit and refund

- **Actors:** `payment.collect`, `payment.allocate`, `payment.refund`.
- **API:** `POST /payments`, `GET /payments/{id}`, `POST /payments/{id}/allocations`, `POST /payment-allocations/{id}/reverse`, `POST /payments/{id}/refund`, `GET /invoices`.
- **Preconditions:** collecting branch in scope; member and optional subscription/invoice links visible and consistent; payment currency equals branch currency; invoice/member/subscription currency and identity match.
- **State:** Payment and receipt, optional CashSession link, JournalEntry/JournalLine via LedgerService, PaymentAllocation records and optional refund Payment.
- **Allocation:** same-member and same-currency invoice only; allocation amount cannot exceed unallocated payment credit or invoice outstanding amount; FIFO is used by the current allocation workflow where applicable.
- **Refund:** server prevents exceeding paid amount and SQL guard prevents refunding allocated value.
- **Failure paths:** closed/missing cash drawer for cash collection, currency mismatch, branch mismatch, invalid linked invoice/subscription, duplicate idempotency request, over-allocation, allocation reversal conflict or audit/ledger failure.
- **UI:** ADM-CASH and ADM-INVOICES; CASH-001 through CASH-008.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin.spec.cjs`.

### WF-008 — Cash session open, close and reconciliation

- **Actor:** `cash.session`.
- **API:** `POST /cash-sessions/open`, `GET /cash-sessions`, `POST /cash-sessions/{id}/close`.
- **Preconditions:** branch is in scope; only one open session per branch is allowed by the open-marker uniqueness constraint.
- **State:** CashSession opening float, operator, close time, counted cash, expected cash and difference.
- **Close:** expected amount is calculated server-side from cash movements; shortage/overage posts to the configured ledger account through LedgerService.
- **Failure paths:** branch mismatch, already-closed/nonexistent session, concurrent close or audit/ledger failure prevents partial close.
- **UI:** ADM-CASH; CASH-001/002/008.
- **Tests:** `test/operations.e2e-spec.ts`, `test/ui/admin.spec.cjs`, `test/audit.e2e-spec.ts`.

### WF-009 — Manual/QR check-in and entitlement decision

- **Actors:** staff with `checkin.record` may record; staff with `checkin.history.read` may read branch/member history. KIOSK can record but cannot read history. Member QR is obtained through member audience.
- **API:** `POST /check-ins` (`checkin.record`), `GET /check-ins` (`checkin.history.read`, optional `memberId`), `GET /member/me/qr`, `GET /member/me/visits`.
- **Preconditions:** branch in caller scope; member identified exactly once; QR signature, TTL and nonce valid when QR is used.
- **Decision:** backend evaluates member status, active subscription, dates, freeze state, remaining sessions, branch access, debt policy and recent duplicate entry.
- **State:** immutable AccessDecision with ALLOWED/DENIED and reason; QR nonce is consumed to prevent replay.
- **Failure paths:** unknown/inactive member, no subscription, frozen/expired subscription, no sessions, branch denied, outstanding balance, expired/invalid/reused QR or recent duplicate.
- **Important:** current QR TTL is 60 seconds; a 30-second target is not implemented. No physical turnstile/device bridge exists.
- **UI:** ADM-RECEPTION; REC-001/002.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`.

### WF-010 — Member OTP and self-service API

- **Actor:** member; token audience is MEMBER.
- **API:** `POST /member/auth/otp/request`, `POST /member/auth/otp/verify`, `POST /member/auth/refresh`, `POST /member/auth/logout`, `GET /member/me`, `GET /member/me/qr`, `GET /member/me/visits`.
- **State:** OtpChallenge hash/expiry/attempts/consumption and member-audience refresh session.
- **Failure paths:** rate limit, invalid/expired/consumed code, wrong token audience or audit failure; OTP consumption/token issuance are atomic with audit.
- **Provider:** OTP sender supports configured memory/log/disabled adapters. Production SMS/WhatsApp delivery is not connected; production defaults to disabled.
- **Client:** API exists, but no Flutter member app is in the repository. No Flutter staff app exists.
- **Tests:** `test/operations.e2e-spec.ts`, `test/auth.e2e-spec.ts`, `test/audit.e2e-spec.ts`.

### WF-011 — Reports, imports and audit review

- **Actor:** `report.view`, `import.run`, `audit.read` respectively.
- **API:** `GET /reports/summary`, `GET /reports/expiring`, `GET /reports/debtors`, `GET /reports/trial-balance`, `POST /imports/members`, `GET /audit-logs`.
- **Reports:** branch scope and local date/timezone are applied. Monetary outputs are currency-aware; report summary groups revenue and collections by transaction currency (REP-001 merged in PR #50); scalar compatibility fields are limited to branch home currency.
- **Import:** CSV dry-run validates all rows before commit; validation errors mean no partial member writes. Commit uses normal domain services.
- **Audit:** read-only, branch-scoped, paginated; audit rows are append-only and sensitive secrets are not recorded.
- **Failure paths:** invalid date/range, branch outside scope, malformed CSV, duplicate records, permission denial or audit persistence failure.
- **UI:** ADM-REPORTS, ADM-AUDIT and import screen; REP-001..004, AUD-UI-001, IMP-001/002.
- **Tests:** `test/operations.e2e-spec.ts`, `test/audit.e2e-spec.ts`, `test/ui/admin.spec.cjs`.

## 3. Cross-cutting failure and transaction guarantees

| Failure | Expected behavior | Verification |
|---|---|---|
| Audit insert fails during sensitive mutation | Entire business transaction rolls back | `test/audit.e2e-spec.ts` |
| Idempotency key reused for same request | Stored response is replayed; no duplicate financial/member mutation | `test/operations.e2e-spec.ts` |
| Idempotency key reused with different request | Reject as conflict/semantic mismatch | idempotency tests in operations/auth suites |
| Caller has permission but wrong branch | Reject or conceal resource as not found | `test/operations.e2e-spec.ts`, `test/auth.e2e-spec.ts` |
| Mixed currencies | Keep independent buckets; never add unlike amounts | `test/operations.e2e-spec.ts`; REP-001 browser/E2E coverage |
| Journal unbalanced or mutated | Database rejects insert/update/delete as appropriate | operations E2E and SQL triggers |
| QR nonce replay | Deny and record reason | operations E2E |
| OTP/audit failure | No partially consumed OTP or issued member session | audit E2E |
| Browser/API network or permission error | Display error and retry; do not show false success | `test/ui/admin.spec.cjs` |

## 4. Explicitly planned workflows — not implemented

The following are product backlog items, not current executable workflows:
- Class scheduling, booking, waitlists and class packs.
- Personal training, trainer portal, workout plans and nutrition programs.
- POS product sales, inventory, suppliers, purchase orders and receiving.
- Employee timekeeping, leave, advances, commissions and payroll.
- Turnstile/biometric/NFC adapters and GymBridge offline synchronization.
- WhatsApp/SMS/email notification automation and transactional outbox.
- Public website, branded Flutter member app and Flutter staff app.
- AI automation and SaaS control-plane provisioning.

Each planned workflow requires a domain/API/permission/data design, UI integration, failure paths and tests before its status can move from PLANNED.

## 5. Acceptance and maintenance

A workflow is DONE only when its happy path, permission denial, branch denial, validation failure, retry/idempotency behavior, transaction rollback and UI result are verified to the level appropriate to risk. Update this catalog in the same PR as any workflow or API lifecycle change. Record missing clients/providers as missing rather than implied.
