# EVT-002 — Transactional Outbox Foundation

**Status:** Partially implemented; no external delivery is enabled by this slice.

## Delivered

- PostgreSQL outbox and consumer inbox persistence.
- Versioned, namespaced event envelope with aggregate-local monotonic event versions.
- Append requires the source Prisma transaction and allocates aggregate versions under a transaction-scoped advisory lock.
- Worker primitives: bounded batch claim with `FOR UPDATE SKIP LOCKED`, lease recovery, acknowledgement, bounded retry with jitter, dead-letter and event-ID-preserving replay.
- Consumer inbox idempotency primitive; inbox insert and consumer database effects share one transaction.
- Transactional producers: `identity.staff.created`, `identity.staff.assignments_changed`, all three member lifecycle events, `crm.lead.converted`, subscription sold/frozen/unfrozen/cancelled, payment collected/refunded, explicit allocation create/reversal, invoice issued, credit note issued, cash session closed and access decision recorded.
- No HTTP replay endpoint, scheduler, provider, queue, notification UI or external consumer is enabled.

## Guarantees and boundaries

- Producers call `OutboxService.append(tx, ...)` with the exact transaction owning the business mutation and AuditLog write. Rollback removes all three writes.
- Event IDs remain stable through retry and replay. Aggregate versions order emitted events per aggregate; no global order is promised.
- Expired claims are recoverable. A stale worker cannot acknowledge a row after another worker reclaims it because acknowledgement is fenced by `lockedBy`.
- Consumers use `processOnce` and keep database effects inside the supplied transaction. External side effects need a separate idempotent adapter and must not run inside a database transaction.
- Replay is privileged and has no HTTP route until authorization and audit contracts exist.
- Payload validation rejects credential and direct-contact/identity fields. Payloads should contain IDs and transition metadata only.
- No tenant identifier is introduced.

## Remaining gates

1. Complete remaining organization events and emit allocation-level events for automatic allocation releases performed during credit-note processing.
2. Add a supervised dispatcher process and operational metrics/alerts.
3. Define provider-independent adapters, timeout semantics and external-side-effect idempotency.
4. Add authorized operator APIs and audit trails for dead-letter inspection/replay.
5. Define retention/cleanup and production runbook.
6. Add PostgreSQL integration tests for concurrent claims, lease expiry, retry exhaustion, replay and consumer deduplication; add producer assertions for every event family.

Until those gates pass, this foundation is not a production notification or automation delivery service.
