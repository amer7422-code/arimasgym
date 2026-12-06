# SEC-003 — Audit Integrity and Mutation Atomicity Review

**Date:** 2026-12-06  
**Baseline:** `main @ 3c1bfe09991e0fce95e338938c0f48c3b0700c76`  
**Architecture:** NestJS modular monolith, PostgreSQL, append-only audit rows enforced by database triggers.

## 1. Objective

A sensitive business mutation and its required audit record must commit or roll back together. A successful business write without its audit record is not an acceptable partial success. Audit payloads must not contain passwords, OTP values, refresh/access tokens, token hashes, or raw request bodies.

## 2. Findings at baseline

The baseline already used a central `AuditService` and append-only database triggers. Several critical flows already passed the transaction client to audit writes (subscription sale/freeze/unfreeze/cancel, member update/transfer, payment collection/refund, invoice/credit-note issuance, payment allocation/reversal, cash-session close and member import).

The review found these gaps where a mutation could commit before its audit write, or an event had no audit entry:

- Branch creation.
- Staff creation, assignment replacement, profile update, password reset, enable/disable and session revocation.
- Member creation when called directly (lead conversion already supplied an outer transaction).
- Plan creation and update.
- Lead creation, update and follow-up recording.
- Cash-session opening.
- Staff password change and successful-login state/token issuance.
- Member OTP consumption, identity linking, login audit and token issuance.
- Refresh-token rotation/reuse handling and logout revocation.

## 3. Remediation in this change set

| Domain / operation | Atomicity disposition |
|---|---|
| Branch create/update | Create and audit now share a transaction; update was already atomic |
| Staff create/assign/update | Mutation and audit share a transaction |
| Staff password reset / disable | Password or status change, refresh-token revocation and audit share one transaction |
| Member create/update/transfer | Create now starts its own transaction by default; update/transfer were already atomic; lead conversion can reuse its parent transaction |
| Plans create/update | Plan and allowed-branch rows plus audit share one transaction |
| Leads create/update/follow-up/convert | Each business change and audit share one transaction; follow-up now emits `LEAD_FOLLOW_UP_RECORDED` |
| Cash session open/close | Both operations are atomic with audit; close was already atomic |
| Payments, refunds, allocations, invoices and credit notes | Existing transaction boundaries retained; audit remains inside the transaction |
| Staff password change | Password update, staff-session revocation and audit share one transaction |
| Staff login success | lastLoginAt, audit and refresh-token creation share one transaction |
| Member OTP login | OTP consumption, user/member identity link, audit and refresh-token creation share one transaction |
| Refresh token rotation | Old-token consumption and replacement-token creation share one transaction; reuse revocation and audit are atomic |
| Logout | Session-family revocation and logout audit share one transaction |

## 4. Audit payload rules

- Never record password values, password hashes, OTP codes, access/refresh tokens, refresh-token hashes, or complete request bodies.
- Staff password reset/change events record the action and user identifier only.
- Login success records actor, user and IP; login failure records a normalized reason and IP, never the supplied password.
- Staff profile changes retain before/after values for the changed profile fields; access to audit rows remains subject to branch scope.
- Financial events record stable entity IDs, branch, currency/amount/receipt or allocation metadata, not payment credentials.
- Lead follow-up audit stores the lead ID, status transition and next-follow-up timestamp, not the free-text note.
- Audit rows carry request ID, actor ID, actor roles and branch from the request context when available; public staff/member authentication flows now pass their verified role and branch context explicitly.

## 5. Verification added

`test/audit.e2e-spec.ts` injects an audit-write failure and verifies rollback for:

- Branch creation.
- Staff creation.
- Member creation.
- Plan creation.
- Lead creation and lead follow-up.
- Cash-session opening.
- Staff login success and refresh-token issuance.
- Member OTP consumption, identity linking and token issuance.
- Password change and session revocation.
- Logout session revocation.
- Staff disable and session revocation.

Existing tests continue to verify audit actor/roles/request ID, absence of temporary passwords from audit data, and database rejection of audit UPDATE/DELETE.

## 6. Remaining controls / limitations

1. Audit visibility remains an authorization concern: all audit-log queries must remain branch-scoped; no unscoped export is authorized by this review.
2. The audit service still permits a non-transactional call for event-only records (for example failed login attempts, which do not mutate business state). New business mutations must pass the transaction client explicitly.
3. PII in staff profile before/after metadata is retained for accountability. The audit UI must not expose records beyond the caller's branch scope.
4. This work does not add PostgreSQL RLS, external log shipping, retention automation, or an immutable off-site archive.
5. Full CI passed on the merged PR #27 head `17e56362197be05b3006340ad0ee08fda10b9b6e` (run `47605708538`); PR #27 is merged into `main` as `47514fc46b3fc9a1cc3e476b2ce1159b65c1a554`.
