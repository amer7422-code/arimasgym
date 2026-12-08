# EVT-002 — Supervised PostgreSQL Outbox Dispatcher

**Status:** IMPLEMENTED AS AN ISOLATED, GUARDED WORKER FOUNDATION; NOT ENABLED IN PRODUCTION.  
**Date:** 2026-12-08  
**Runtime:** Node.js 22 / Nest application context / PostgreSQL outbox.  
**Queue decision:** PostgreSQL remains the durable queue. Redis/BullMQ is not required for this single-process dispatcher foundation.

## Delivered in this change

- Separate worker entry point: `src/events/worker.main.ts`.
- Separate Nest module: `OutboxWorkerModule`; it does not start the HTTP server.
- Explicit event-type consumer registry. Duplicate handlers and invalid event contracts fail initialization.
- Consumer-scoped SQL claiming: only event types with registered handlers can be claimed. Unknown/unregistered event types remain pending and do not block unrelated aggregates.
- Existing `FOR UPDATE SKIP LOCKED`, aggregate ordering, lease expiry/fencing, bounded retries and dead-letter transitions remain the delivery-state authority.
- Single-event claims (1 event, 300-second lease) avoid pre-expiring later events in a sequential batch. Consumer adapters must enforce a bounded operation timeout below the lease.
- Retryable consumer errors flow through the existing bounded retry/dead-letter mechanism. Logs contain event IDs and error class/state, not event payloads or raw provider errors.
- Graceful Nest shutdown hooks stop new polling and wait for the current polling cycle to finish.
- Worker refuses startup unless `OUTBOX_WORKER_ENABLED=true` and at least one consumer is registered.
- Unit tests cover empty registry behavior, duplicate/invalid consumer registration, scoped claims, successful acknowledgement and failed-consumer retry handling.

## Safety boundaries

- No consumers are registered in the default worker module. This is deliberate: starting the worker without an approved consumer must not claim and strand events.
- No provider (SMS, WhatsApp, email, push), webhook, or external side effect is implemented or enabled.
- No Render background worker is provisioned or deployed by this change.
- No production environment variable is added. `OUTBOX_WORKER_ENABLED` is an opt-in guard for a future separately reviewed worker deployment.
- External consumer implementations must use the immutable `event.id` as the provider idempotency key and must define timeout/uncertain-result behavior before registration.
- Database projections must use `OutboxService.processOnce()` and the unique consumer inbox key within the same transaction as their projection writes.
- A successful consumer call followed by a lost lease can be redelivered. Therefore external consumers must be idempotent; this worker does not claim exactly-once external delivery.
- No financial posting, access authorization, or source-of-truth mutation is permitted from an event consumer.

## Run command

After at least one production-reviewed consumer is registered in `OutboxWorkerModule`, deploy the worker as a separate Render Background Worker with:

- Build command: `npm install && npm run prisma:generate && npm run build`
- Start command: `npm run start:outbox-worker`
- Environment: same production `DATABASE_URL` and required application environment, plus `OUTBOX_WORKER_ENABLED=true`.

Do not add this worker service to production until provider-independent consumer contracts, idempotency behavior, alerts, retention, and operator runbooks have passed review. Do not run it as a second web process.

## Remaining production gates

1. Implement and review actual event consumers; register only the event types each consumer can safely process.
2. Add provider-independent idempotency and timeout contracts before any external integration.
3. Add operational metrics/alerts and a worker health/heartbeat signal.
4. Define retention/cleanup, event payload access controls, and dead-letter recovery runbook.
5. Add integration tests with PostgreSQL for competing workers, stale lease, crash/restart, duplicate external side effects (through a fake idempotent adapter), aggregate ordering and shutdown.
6. Provision a separate Render Background Worker only after all above gates pass.
7. Verify delivery end-to-end in a non-production environment before enabling production consumers.

## Acceptance criteria for this foundation

- The API process remains unchanged and does not start the dispatcher.
- No event is claimed when no consumer is registered.
- A worker claims only registered event types.
- Unregistered event types remain pending.
- Consumer success is acknowledged only while the lease token is current.
- Consumer failure enters the existing bounded retry/dead-letter path.
- Worker initialization fails closed when disabled or when no consumers are registered.
- Graceful shutdown does not begin another polling cycle.
