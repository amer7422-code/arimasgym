# UI-15 — Notifications & Tasks Center Readiness

**Date:** 2026-12-08  
**Status:** BLOCKED — implementation must not start until supervised event delivery and notification persistence/API prerequisites are complete.  
**Depends on:** EVT-001 (contract defined), EVT-002 (transactional outbox, consumer inbox, PostgreSQL acceptance tests and owner-only dead-letter operations implemented; supervised dispatcher and provider delivery not enabled), NOT-001 (notification preferences/templates/delivery not implemented), AUTO-001 (scheduled tasks not implemented for task aggregation).

## Decision

Do not ship a notification inbox, unread badge, task count, delivery status, or notification preferences UI against the current operational API. The repository contains a transactional outbox/inbox foundation, tested delivery-state primitives and owner-controlled dead-letter inspection/replay. It does not yet run a supervised dispatcher or provide a verified production notification provider, durable user-facing notification store, or notification APIs.

The append-only AuditLog is an accountability record, not a notification feed. It must not be repurposed as one.

## Verified current-state boundary

- **EVT-001:** event envelope, event types, source transactions, minimal payload, idempotency/order, retry and PII rules are documented.
- **EVT-002:** outbox/inbox persistence, transactional producers, bounded PostgreSQL claim batches, lease fencing, strict per-aggregate ordering, bounded retry/dead-letter/replay primitives, PostgreSQL integration acceptance tests, and owner-only dead-letter list/replay APIs are implemented.
- **EVT-002 remaining:** no supervised PostgreSQL-polling dispatcher, production consumer adapters, provider delivery, worker health/metrics/alerts, retention policy or production worker runbook is enabled. The outbox table is the durable queue; Redis/BullMQ is not required for the current design.
- **NOT-001:** notification preferences, templates, durable notification records, provider delivery, member/staff notification APIs and notification center are TODO / OTP adapter only.
- **AUTO-001:** background reminders and scheduled tasks depend on EVT-002 and NOT-001 and remain TODO.
- `docs/EVENT-CATALOG.md` defines event contracts; it is not evidence that events are externally delivered.
- The owner-only dead-letter endpoints are operational recovery controls, not a general notification API or proof of active delivery.

## UI-15 implementation gate

UI-15 may begin only after all of the following are demonstrated in code and CI:

1. EVT-002 writes outbox records in the same database transaction as each source mutation and its audit record.
2. A supervised dispatcher provides at-least-once delivery, graceful shutdown, bounded concurrency, per-aggregate ordering, health checks, operational metrics/alerts, bounded retry/backoff, stable event IDs, stale-lease fencing and operator-controlled recovery.
3. Consumer inbox/deduplication makes duplicate delivery a no-op and preserves per-aggregate ordering where required. The current database primitives and PostgreSQL acceptance tests cover these invariants; the live dispatcher/consumer integration remains outstanding.
4. Provider-independent adapter contracts define timeout behavior and external-side-effect idempotency before any SMS, WhatsApp, email or push provider is enabled.
5. NOT-001 provides persisted, branch-/audience-scoped notification records and preference contracts for staff and/or members.
6. API contracts expose authenticated list, unread/read state and preference operations with explicit permission/audience rules and pagination.
7. Provider delivery states are distinct from business transaction states. A sent/delivered message never proves payment, subscription activation or access.
8. Tests cover opt-in/out, dedupe, retry/provider failure, locale, branch isolation, unauthorized reads, PII redaction and stale client requests.

## UI-15 proposed screen behavior after the gate

- Separate **Notifications** from **Tasks**; they are different domain concepts and must not share a fabricated count.
- Notification inbox: unread/read filters, timestamp, localized safe summary, source reference, read state and retry-safe refresh.
- Task center: only persisted actionable work items with owner, due date, status, source and authorized action. Do not derive tasks from arbitrary audit rows.
- Empty, loading, error, offline and permission-denied states.
- Role-aware navigation and server-authoritative access checks.
- Arabic RTL and English LTR; keyboard and screen-reader support.
- No client-side generation of notification or task records.

## Explicit non-goals

- No fake notifications, mock unread counts, fabricated tasks, or AuditLog-to-inbox adapter.
- No notification API, provider delivery or production worker activation until prerequisite contracts and acceptance tests pass.
- No financial mutation or access decision from a notification.
- No changes to the canonical `/admin/` route or production deployment as part of this readiness document.

## Next dependency order

1. Define and review the supervised PostgreSQL-polling dispatcher contract, lifecycle, concurrency and health/metrics model; keep it disabled until a real consumer adapter is registered.
2. Implement provider-independent consumer/adapter contracts, timeout semantics and idempotent external-side-effect boundaries.
3. Define retention/cleanup and an operational worker runbook, including alerting and recovery procedures.
4. Complete NOT-001 persistence, preferences, templates and authenticated API contracts.
5. Complete AUTO-001 only when scheduled task requirements are approved.
6. Re-open UI-15 with real API contracts and implement inbox and task center as separate permission-scoped experiences.

## Acceptance for this readiness document

- The blocker reflects the actual EVT-002 implementation and remaining production gates.
- Existing owner-only dead-letter list/replay APIs and PostgreSQL acceptance tests are credited as implemented.
- No unsupported UI, worker or external-delivery behavior is represented as live.
- UI-15 remains blocked rather than being reported as complete.
