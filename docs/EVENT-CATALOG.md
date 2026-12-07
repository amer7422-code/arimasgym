# ARIMAS GYM — Event and Audit Catalog

**Document ID:** DOC-009 · **Baseline reviewed:** `main @ 343d243ffdad2051eae2ad86bf4ed2c4c273006f`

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


## 6. Versioned domain-event contracts — DEFINED, NOT IMPLEMENTED

The following are the approved candidate contracts for EVT-002 implementation. They describe the event that a future transactional outbox may publish; **none of these messages is currently emitted, queued or delivered**. Producer names refer to the existing transaction-owning service, not to an active event publisher.

### Common envelope (schema version 1)

| Field | Type | Rule |
|---|---|---|
| eventId | UUID | Globally unique; immutable; primary delivery idempotency key |
| eventType | namespaced string | Stable lowercase domain name from the catalog below |
| schemaVersion | integer | Starts at 1; incompatible payload change requires a new version |
| occurredAt | UTC timestamp | Time of source transaction commit, not dispatch time |
| aggregateType / aggregateId | string / UUID | Aggregate whose lifecycle changed |
| aggregateVersion | integer | Monotonic per aggregate; enables stale/out-of-order detection |
| branchId | UUID or null | Operational branch; null only for organization-wide events |
| actorUserId / actorRoles | UUID or string array | Actor snapshot; nullable for system-originated changes |
| correlationId / causationId | string or null | Request/workflow correlation and triggering event reference |
| currency | ISO 4217 code or null | Required for money-bearing events; never infer from current branch settings |
| payload | versioned object | IDs, state transition and minimal metadata only; no credentials or unnecessary PII |

### Event catalog

| Event type | Producer transaction | Aggregate | Minimal payload | Candidate consumers | Idempotency / ordering |
|---|---|---|---|---|---|
| identity.staff.created | OrgService staff creation + audit | user | userId, assignmentIds, branchIds | Admin alerts, HR projection | eventId; per-user sequence |
| identity.staff.assignments_changed | OrgService assignment replacement + audit | user | userId, addedAssignments, removedAssignments | Permission cache invalidation, HR projection | eventId; per-user sequence |
| member.created | MembersService.create + audit | member | memberId, branchId, memberNo | CRM projection, welcome notification | eventId; per-member sequence |
| member.updated | MembersService.update + audit | member | memberId, branchId, changedFieldNames | CRM projection | eventId; per-member sequence |
| member.transferred | MembersService.transfer + audit | member | memberId, fromBranchId, toBranchId | Branch projections, member notification | eventId; per-member sequence |
| crm.lead.converted | LeadsService.convert transaction | lead | leadId, memberId, branchId | CRM reporting, follow-up automation | eventId; per-lead sequence |
| membership.subscription.sold | SubscriptionsService sale + invoice/ledger effects + audit | subscription | subscriptionId, memberId, branchId, invoiceId, amount, currency | Member app, receipt/reminder workflow | eventId; per-subscription sequence |
| membership.subscription.frozen | SubscriptionsService freeze + audit | subscription | subscriptionId, memberId, branchId, startDate, endDate | Member app, access projection | eventId; per-subscription sequence |
| membership.subscription.unfrozen | SubscriptionsService unfreeze + audit | subscription | subscriptionId, memberId, branchId, effectiveEndDate | Member app, access projection | eventId; per-subscription sequence |
| membership.subscription.cancelled | SubscriptionsService cancel + audit | subscription | subscriptionId, memberId, branchId, reasonCode | Member app, access projection | eventId; per-subscription sequence |
| finance.payment.collected | FinanceService payment + journal + allocation effects + audit | payment | paymentId, memberId, branchId, amount, currency, method | Receipt delivery, reconciliation | eventId; per-payment sequence |
| finance.payment.refunded | FinanceService refund + reversing journal + audit | payment | refundPaymentId, originalPaymentId, memberId, branchId, amount, currency | Receipt delivery, reconciliation | eventId; per-original-payment sequence |
| finance.payment.allocation_created | InvoicesService allocation + audit | payment | allocationId, paymentId, invoiceId, amount, currency | Invoice projection, member statement | eventId; per-payment sequence |
| finance.payment.allocation_reversed | InvoicesService allocation reversal + audit | payment | allocationId, paymentId, invoiceId, amount, currency | Invoice projection, member statement | eventId; per-payment sequence |
| finance.invoice.issued | InvoicesService immutable invoice + journal + audit | invoice | invoiceId, invoiceNo, memberId, branchId, total, currency | Invoice delivery, reporting | eventId; per-invoice sequence |
| finance.credit_note.issued | InvoicesService credit note + reversing journal + audit | credit_note | creditNoteId, invoiceId, total, currency | Invoice delivery, reconciliation | eventId; per-invoice sequence |
| operations.access_decision.recorded | AttendanceService persisted AccessDecision | access_decision | decisionId, branchId, memberId, subscriptionId, result, reason, method | Occupancy/device projection, access analytics | eventId; per-decision sequence; do not retry an access decision itself |
| finance.cash_session.closed | FinanceService close session + reconciliation effects + audit | cash_session | cashSessionId, branchId, countedCash, expectedCash, difference, currency | Daily reconciliation, manager alert | eventId; per-session sequence |

### Delivery and retry contract (for EVT-002)

- The outbox row is inserted in the **same database transaction** as the source mutation and audit row. If the transaction rolls back, the event does not exist.
- Dispatch is at-least-once. A successful external acknowledgement marks delivery; timeouts and retryable failures may cause redelivery.
- Use bounded exponential backoff with jitter, a maximum attempt count, a visible dead-letter state and an operator-controlled replay. Replay keeps the original eventId.
- Every consumer has an inbox/deduplication key on (consumerName, eventId); applying a duplicate must be a no-op.
- Preserve per-aggregate order using aggregateVersion. Do not promise global ordering across branches or aggregates.
- A consumer must validate schemaVersion and eventType, reject unsupported major payload versions, and never infer currency or branch from mutable current records.
- Notification consumers are best-effort side effects. Message delivery is never proof of payment, subscription activation or access authorization.
- PII policy: event payloads contain stable IDs and minimal state, not full names, phone numbers, DOB, passwords, OTPs, tokens, raw requests or payment credentials. Consumers fetch authorized current details through application services.
- Retention, encryption, access to dead-letter payloads and cleanup must be designed before enabling external consumers.

### Source-of-truth boundaries

- The relational database and existing domain services remain authoritative; event consumers are projections/side effects only.
- Ledger entries are still written only through LedgerService. An event cannot post or amend money.
- Access decisions are made synchronously by the backend. Event delivery cannot grant or revoke access.
- AuditLog remains append-only accountability history and is not repurposed as an outbox.
- Do not add `tenant_id`. This event catalog covers operational gym events only; no SaaS control-plane events or integration adapters are in this project's scope.

## 7. Proposed event taxonomy — NOT PUBLISHED

Names and consumers above are contracts proposed for the future outbox, not currently published runtime events. No consumer may depend on them until EVT-002 implements the transactional guarantees and CI validates the payload schemas.

## AI audit and event status

The first read-only Management Assistant does not require domain integration events. AI-specific operational/audit metadata is separate from `AuditLog` and from the future transactional outbox; it is not an event contract and does not imply that an event publisher exists.

No AI event names are approved. Any later event-driven AI use case must define its purpose, minimal payload, privacy/retention policy and consumer guarantees in a separate decision, and must use the transactional outbox only after EVT-002 is implemented and verified. Action-approval events are not part of the first AI release.
