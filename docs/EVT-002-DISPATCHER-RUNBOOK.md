# EVT-002 — Dispatcher Operations

**Status:** Dispatcher runtime implemented; production dispatch remains disabled.

## Safety boundary

- PostgreSQL outbox_events remains the durable queue and source of truth.
- The dispatcher claims only event types present in OutboxConsumerRegistry.
- The registry is intentionally empty until a consumer adapter has an approved contract, tests, idempotency strategy and operational owner.
- An empty registry results in zero claims. The worker refuses to start when explicitly enabled without a registered consumer.
- OUTBOX_WORKER_ENABLED defaults to disabled unless set to the exact string true.
- No Render background worker is configured by this change. Do not enable the variable on the API service.

## Local verification

1. Build the application: npm run build.
2. Run unit tests: npm test -- --runInBand.
3. Run PostgreSQL acceptance tests with a disposable test database: npm test -- --runInBand outbox.integration.spec.ts.
4. With the worker flag unset, npm run start:worker exits without connecting to PostgreSQL.
5. With the worker flag set but no registered consumer, startup fails closed and claims no events.

## Runtime settings

| Variable | Default | Bounds / meaning |
|---|---:|---|
| OUTBOX_WORKER_ENABLED | false | Must be exactly true to start the worker |
| OUTBOX_WORKER_ID | arimas-worker:<pid> | Stable worker label; unique per process recommended |
| OUTBOX_BATCH_SIZE | 25 | Claim batch; service caps at 100 |
| OUTBOX_LEASE_SECONDS | 60 | Lease; service caps at 300 seconds and floors at 10 |
| OUTBOX_CONCURRENCY | 4 | In-process parallel handlers; dispatcher caps at 16 |
| OUTBOX_POLL_INTERVAL_MS | 1000 | Idle polling interval; dispatcher bounds it to 250–30000 ms |

These settings do not create a provider integration. A consumer must be registered in application composition before the worker can start.

## Shutdown and recovery

- SIGTERM and SIGINT stop the polling loop and close the Nest application context, which disconnects Prisma.
- An event whose handler exceeds its lease may be reclaimed by another worker. The original lease token is fenced from acknowledging it.
- Consumers with external side effects must pass the immutable event ID as the provider idempotency key where supported. Database projections must use OutboxService.processOnce() in the same transaction as their effects.
- Retry exhaustion and dead-letter replay remain owner-controlled. Replay must be followed by the normal consumer path; never manually mark an event delivered.
- Before enabling any consumer, add PostgreSQL tests for concurrent workers, duplicate delivery, handler failure, lease expiry, shutdown/recovery and aggregate ordering.

## Not yet delivered

No production consumer adapters, provider credentials, external notifications, retention/cleanup job, worker health endpoint, metrics exporter or alert rules are included. Do not describe events as delivered until a consumer adapter and production worker have been separately verified.
