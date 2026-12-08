# UI-15 — Notifications & Tasks Center Readiness

**Date:** 2026-12-08  
**Status:** BLOCKED — implementation must not start until event delivery and notification persistence prerequisites are complete.  
**Depends on:** EVT-001 (contract defined), EVT-002 (transactional outbox/inbox and worker primitives partially implemented; dispatcher and production delivery are not enabled), NOT-001 (notification preferences/templates/delivery not implemented), AUTO-001 (scheduled tasks not implemented for task aggregation).

## Decision

Do not ship a notification inbox, unread badge, task count, delivery status, or notification preferences UI against the current operational API. The repository now contains a transactional outbox/inbox foundation and delivery-state primitives, but it does not yet run a supervised dispatcher or provide a verified production notification provider, durable user-facing notification store, or notification APIs.

The append-only AuditLog is an accountability record, not a notification feed. It must not be repurposed as one.

## Verified current-state boundary

- **EVT-001:** event envelope, event types, source transactions, minimal payload, idempotency/order, retry and PII rules are documented.
- **EVT-002:** outbox/inbox persistence, transactional producers, bounded claim, lease fencing, retry/dead-letter/replay and consumer idempotency primitives exist. Supervised dispatch, PostgreSQL integration acceptance tests, operator APIs, provider adapters and production runbook remain outstanding.
- **NOT-001:** notification preferences, templates, delivery, member/staff APIs and notification center are TODO / OTP adapter only.
- **AUTO-001:** background reminders and scheduled tasks depend on EVT-002 and NOT-001 and remain TODO.
- `docs/EVENT-CATALOG.md` defines event contracts; it is not evidence that events are externally delivered.

## UI-15 implementation gate

UI-15 may begin only after all of the following are demonstrated in code and CI:

1. EVT-002 writes outbox records in the same database transaction as each source mutation and its audit record.
2. A supervised dispatcher provides at-least-once delivery, bounded retry/backoff, observable dead-letter state, operator-controlled replay, stable event IDs and stale-lease fencing.
3. Consumer inbox/deduplication makes duplicate delivery a no-op and preserves per-aggregate ordering where required.
4. NOT-001 provides persisted, branch-/audience-scoped notification records and preference contracts for staff and/or members.
5. API contracts expose authenticated list, unread/read state and preference operations with explicit permission/audience rules and pagination.
6. Provider delivery states are distinct from business transaction states. A sent/delivered message never proves payment, subscription activation or access.
7. Tests cover opt-in/out, dedupe, retry/provider failure, locale, branch isolation, unauthorized reads, PII redaction and stale client requests.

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
- No notification API, worker, queue, provider or delivery claim until the prerequisite contracts and acceptance tests pass.
- No financial mutation or access decision from a notification.
- No changes to the canonical `/admin/` route or production deployment as part of this readiness document.

## Next dependency order

1. Complete EVT-002 worker supervision, ordering policy, observability and PostgreSQL acceptance tests.
2. Complete NOT-001 provider and persistence/API contracts.
3. Complete AUTO-001 only when scheduled task requirements are approved.
4. Re-open UI-15 with real API contracts and implement inbox and task center as separate permission-scoped experiences.

## Acceptance for this readiness document

- The blocker reflects the actual partial EVT-002 implementation and remaining production gates.
- No unsupported UI or API behavior is introduced.
- UI-15 remains blocked rather than being reported as complete.
