# EVT-002 — Transactional Outbox Foundation

**Status:** Partially implemented; external delivery is not enabled.
**Last reviewed:** 2026-12-08

## Delivered

- PostgreSQL outbox and consumer inbox persistence.
- Versioned, namespaced event envelope with aggregate-local monotonic event versions.
- Append requires the source Prisma transaction and allocates aggregate versions under a transaction-scoped advisory lock.
- Worker primitives: bounded batch claim with `FOR UPDATE SKIP LOCKED`, persisted lease expiry, stale-lease fencing, strict per-aggregate dispatch ordering, bounded retry with jitter, dead-letter and event-ID-preserving replay.
- Consumer inbox idempotency primitive; inbox insert and consumer database effects share one transaction.
- Transactional producers: `identity.staff.created`, `identity.staff.assignments_changed`, all three member lifecycle events, `crm.lead.converted`, subscription sold/frozen/unfrozen/cancelled, payment collected/refunded, explicit allocation create/reversal, invoice issued, credit note issued, cash session closed and access decision recorded.
- Payload validation rejects credential and direct-contact/identity fields. Payloads contain IDs and transition metadata only.

## Guarantees and boundaries

- Producers call `OutboxService.append(tx, ...)` with the exact transaction owning the business mutation and AuditLog write. Rollback removes all three writes.
- Event IDs remain stable through retry and replay. Claims enforce strict per-aggregate ordering: an earlier event in any state other than `DELIVERED` blocks later versions for that aggregate. A dead-letter therefore pauses that aggregate until an authorized replay/operator decision. No global order is promised.
- A claim writes an explicit `lease_expires_at`. Acknowledge and failure transitions are accepted only while the matching lease token is still current and unexpired. Expired claims can be recovered; stale workers cannot acknowledge or reschedule an event after expiry/reclaim.
- Consumer handlers use `processOnce` and keep database effects inside the supplied transaction. External side effects need a separate idempotent adapter and must not run inside a database transaction.
- Replay is privileged and has no HTTP route until authorization and audit contracts exist.
- No tenant identifier is introduced.

## Remaining gates

1. Complete remaining organization events and emit allocation-level events for automatic allocation releases performed during credit-note processing.
2. Implement a supervised dispatcher process with graceful shutdown, bounded concurrency, per-aggregate ordering policy, health checks and operational metrics/alerts.
3. Define provider-independent adapters, timeout semantics and external-side-effect idempotency.
4. Add authorized operator APIs and audit trails for dead-letter inspection/replay.
5. Define retention/cleanup and production runbook.
6. Add PostgreSQL integration tests for transaction rollback, concurrent claims, lease expiry/reclaim, retry exhaustion, replay and consumer deduplication; add producer assertions for every event family.
7. PostgreSQL acceptance tests cover source-transaction rollback, concurrent `SKIP LOCKED` claims, strict aggregate ordering, lease expiry/reclaim with stale-token fencing, consumer deduplication, retry exhaustion to `DEAD_LETTER`, blocking later events in the same aggregate, one-time replay, and aggregate unblocking after successful delivery.

Until those gates pass, this foundation is not a production notification or automation delivery service.
