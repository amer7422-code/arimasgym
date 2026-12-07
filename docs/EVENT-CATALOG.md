# ARIMAS GYM — Event and Audit Catalog

**Document ID:** DOC-009 · **Baseline:** `main @ af0a1565a0797d948f62e18da66b7c004c0dea25`

## 1. Audit records are not integration events

- Current durable accountability records are stored in append-only `AuditLog` and written through `AuditService.record()` (owner bootstrap writes its row in the same transaction).
- Current repository has no transactional outbox, event dispatcher, event bus, BullMQ worker or external event publisher.
- Action codes below are audit records. They are not messages delivered to other modules or services.
- Attendance attempts are persisted separately in immutable `AccessDecision`; QR nonce claims are persisted in `UsedQrNonce`.

## 2. Audit record contract

| Field | Meaning / rule |
|---|---|
| action | Stable uppercase action code |
| entity / entityId | Aggregate category and affected record |
| actorUserId / actorRoles | Actor identity and role snapshot; member audience uses MEMBER |
| branchId | Operational branch, null for organization-wide/unresolved cases |
| requestId | Correlation ID from request context |
| data | Minimal safe metadata only; never credentials, password, OTP, tokens, secrets or full request body |
| createdAt | Database timestamp; append-only |

AuditService recursively rejects sensitive key names (password, passphrase, OTP, access/refresh token, token hash, authorization, secret, credential). Sensitive business mutation and audit insert share one transaction; audit failure rolls back the mutation. SQL triggers prohibit UPDATE/DELETE of audit rows.

## 3. Current audit action inventory

| Domain | Action | Entity | Trigger |
|---|---|---|---|
| Organization | `BRANCH_CREATED`, `BRANCH_UPDATED` | branch | Branch create/update |
| Identity | `OWNER_CREATED` | user | First-owner CLI bootstrap |
| Identity | `STAFF_CREATED`, `STAFF_UPDATED`, `STAFF_ASSIGNMENTS_CHANGED`, `STAFF_PASSWORD_RESET` | user | Staff administration |
| Authentication | `STAFF_LOGIN_FAILED`, `STAFF_LOGIN_SUCCEEDED`, `PASSWORD_CHANGED` | user | Staff authentication/password |
| Authentication | `STAFF_LOGOUT`, `MEMBER_LOGOUT` | user | Logout; action selected by token audience |
| Authentication | `REFRESH_TOKEN_REUSED`, `REFRESH_SESSION_REVOKED` | user | Refresh replay or session revocation |
| Member | `MEMBER_CREATED`, `MEMBER_UPDATED`, `MEMBER_TRANSFERRED`, `MEMBER_LOGIN_SUCCEEDED` | member/user | Member lifecycle and member OTP login |
| CRM | `LEAD_CREATED`, `LEAD_UPDATED`, `LEAD_FOLLOW_UP_RECORDED`, `LEAD_CONVERTED` | lead | Lead lifecycle |
| Plans | `PLAN_CREATED`, `PLAN_UPDATED` | plan | Plan administration |
| Subscriptions | `SUBSCRIPTION_SOLD`, `SUBSCRIPTION_FROZEN`, `SUBSCRIPTION_UNFROZEN`, `SUBSCRIPTION_CANCELLED` | subscription | Subscription lifecycle |
| Finance | `CASH_SESSION_OPENED`, `CASH_SESSION_CLOSED`, `PAYMENT_COLLECTED`, `PAYMENT_REFUNDED` | cash_session/payment | Cash and payment mutations |
| Finance | `PAYMENT_ALLOCATED`, `PAYMENT_ALLOCATION_REVERSED`, `INVOICE_ISSUED`, `CREDIT_NOTE_ISSUED` | payment/invoice/credit_note | Allocation and financial documents |
| Imports | `MEMBERS_IMPORTED` | branch | Successful CSV import |

## 4. Current event-delivery architecture

| Capability | Current state |
|---|---|
| Audit storage | PostgreSQL AuditLog |
| Atomic audit writes | Implemented for sensitive mutations |
| Append-only protection | SQL trigger |
| Sensitive audit payload filter | Implemented in AuditService |
| Outbox table | Absent |
| Event publisher / dispatcher | Absent |
| Queue / worker | BullMQ/Redis not wired |
| Consumer deduplication | No event consumer subsystem |
| Retry / dead-letter / replay | Absent |
| Production notifications | No SMS/WhatsApp/email provider verified |

## 5. Proposed future event envelope — NOT IMPLEMENTED

When EVT-002 is approved, use a versioned envelope containing:
- `eventId` (UUID), `eventType` (namespaced), `schemaVersion`, `occurredAt` (UTC);
- `aggregateType`, `aggregateId`, optional `branchId`;
- actor ID and role snapshot, `correlationId`, `causationId`, consumer idempotency key;
- explicit `currency` for money-bearing events;
- minimal versioned payload with no credentials, OTPs, tokens or unnecessary PII.

**Required guarantees:** outbox insert in the same transaction as source mutation; safe claim/dispatch; bounded retry/backoff; consumer idempotency; visible dead-letter and operator replay; retention/cleanup; metrics and alerting. Never treat notification delivery as proof of payment or access.

## 6. Proposed event taxonomy — NOT PUBLISHED

| Proposed event | Source transaction | Potential consumers |
|---|---|---|
| `identity.staff.created` | User + assignments + audit | Admin notifications |
| `member.created`, `member.transferred` | Member + audit | CRM/report projections |
| `crm.lead.converted` | Lead + Member + audit | Follow-up automation |
| `membership.subscription.sold/frozen/unfrozen/cancelled` | Subscription + finance effects + audit | Member app/reminders |
| `finance.payment.collected/refunded` | Payment + journal + audit | Receipts/reconciliation |
| `finance.payment.allocated/allocation.reversed` | Allocation + invoice/payment state | Statements |
| `finance.invoice.issued/credit-note.issued` | Immutable document + journal + audit | Customer documents |
| `access.decision.recorded` | AccessDecision + nonce | Occupancy/device projections |
| `cash.session.closed` | CashSession + journal + audit | Finance reports |

Names above are proposals only. No consumer may depend on them until EVT-001 approves schema, ownership, privacy, ordering and replay semantics. Do not add `tenant_id`; SaaS control plane remains separate.

