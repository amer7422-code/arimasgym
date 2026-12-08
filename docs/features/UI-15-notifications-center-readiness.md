# UI-15 — Notifications & Tasks Center Readiness

**Date:** 2026-12-08  
**Status:** BLOCKED — implementation must not start until the event-delivery prerequisites are complete.  
**Depends on:** EVT-001 (contract defined), EVT-002 (transactional outbox/inbox — not implemented), NOT-001 (notification preferences/templates/delivery — not implemented), AUTO-001 (scheduled tasks — not implemented for task aggregation).

## Decision

Do not ship a notification inbox, unread badge, task count, delivery status, or notification preferences UI against the current operational API. The current repository has no transactional outbox, event dispatcher, event bus, BullMQ worker, external event publisher, durable notification store, or verified production delivery provider.

The append-only AuditLog is an accountability record, not a notification feed. It must not be repurposed as one. The proposed event taxonomy in `docs/EVENT-CATALOG.md` is a contract only; it is not evidence that events are currently emitted or delivered.

## Verified current-state boundary

- `EVT-001`: event envelope, event types, source transactions, minimal payload, idempotency/order, retry and PII rules are documented.
- `EVT-002`: transactional outbox/inbox, dispatcher, retry/dead-letter/replay and consumer idempotency are TODO.
- `NOT-001`: notification preferences, templates, delivery, member/staff APIs and notification center are TODO / OTP adapter only.
- `AUTO-001`: background reminders and scheduled tasks depend on EVT-002 and NOT-001 and remain TODO.
- `docs/EVENT-CATALOG.md` explicitly states that current audit records are not integration events and that production notification providers are not verified.

## UI-15 implementation gate

UI-15 may begin only after all of the following are demonstrated in code and CI:

1. EVT-002 writes outbox records in the same database transaction as each source mutation and its audit record.
2. Dispatch is at-least-once with bounded retry/backoff, observable dead-letter state, operator-controlled replay, and stable event IDs.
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
- No new backend route, database schema, migration, worker, queue, provider, or delivery claim in this readiness-only change.
- No financial mutation or access decision from a notification.
- No changes to legacy `/admin/`, route cutover, merge, or deployment.

## Next dependency order

1. Complete EVT-002 and its transaction, idempotency, retry, dead-letter and observability acceptance tests.
2. Complete NOT-001 provider and persistence/API contracts.
3. Complete AUTO-001 only when scheduled task requirements are approved.
4. Re-open UI-15 with real API contracts and implement inbox and task center as separate permission-scoped experiences.

## Acceptance for this readiness change

- The blocker is explicit and linked to the canonical execution backlog and event catalog.
- No unsupported UI or API behavior is introduced.
- The UI-14 branch remains the parent; this change does not modify application runtime code.
- UI-15 remains blocked rather than being reported as complete.
