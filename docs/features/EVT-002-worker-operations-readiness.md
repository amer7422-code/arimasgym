# EVT-002 — Worker Operations Readiness Contract

**Status:** Proposal / production gate; no worker service is enabled by this document.
**Scope:** Dedicated Outbox worker process only. This is not a notification-channel implementation.
**Baseline reviewed:** PR #153 → #159; dispatcher foundation head `9df63b9020214ba323c76927e966c1d70013d085`; heartbeat implementation head `b3400b36f677760c4ab33ca43d36f48617ed13be`.

## 1. Verified implementation boundary

The current worker is an opt-in Nest application-context process. It opens no HTTP listener, refuses to start unless `OUTBOX_WORKER_ENABLED=true`, and refuses to claim events when no handlers are registered. It supports bounded polling, bounded exponential poll-failure backoff with jitter, graceful SIGTERM/SIGINT shutdown, configurable lease and batch settings, and bounded handler concurrency.

The dispatcher claims at most `min(batchSize, concurrency)` events so a claimed event does not wait in a local queue while its lease expires. The current default concurrency is 5 (range 1–25). Unsupported schema versions are dead-lettered with lease fencing. Transient handler failures use retry/backoff; a dead-letter blocks later events for the same aggregate until operator action.

The existing HTTP `/health/live` and `/health/ready` endpoints belong to the web process. They do **not** prove that a separate worker process is alive or making progress. The worker now persists process identity, start/stop timestamps, poll outcomes, consecutive failures, and batch counters in `worker_heartbeats`; `GET /outbox/workers` exposes a bounded metadata projection to OWNER only. This heartbeat shares the outbox PostgreSQL dependency, so it is not independent proof of process health. There is still no dedicated worker readiness signal, metrics exporter, alert rules, external monitor, or worker Render service. The current Render Blueprint describes only the web service.

## 2. Required lifecycle contract

A worker deployment must be a separately supervised process with:

- **Explicit activation:** `OUTBOX_WORKER_ENABLED=true` is set only after an approved consumer, provider configuration, operational owner, and rollback procedure are reviewed.
- **Single responsibility:** run `npm run start:outbox-worker`; do not start the HTTP server in the worker service.
- **Restart policy:** the platform restarts a process that exits non-zero. A crash loop must alert rather than silently restart forever.
- **Graceful stop:** SIGTERM/SIGINT stops new polling, allows the current bounded batch to settle, then closes the Nest application context. The platform termination grace period must exceed the measured worst-case bounded batch drain time.
- **Deployment separation:** worker activation/configuration must not be inferred from web-service deployment. No worker service or environment activation is authorized by this proposal.

## 3. Health and progress signals

Because the worker has no HTTP listener, do not point an HTTP health probe at it. A durable PostgreSQL heartbeat record is implemented with worker ID, process start, last poll, last successful poll, last failure, counters, and stop timestamp; an OWNER-only read API returns a bounded operational projection. The record contains no event payloads or member data. Before production activation, add an independently observable monitor/alert path: because heartbeat writes use the same PostgreSQL dependency as the outbox, database failure can make the heartbeat stale and cannot independently prove process liveness.

Required signals:

| Signal | Meaning | Minimum dimensions |
|---|---|---|
| Worker heartbeat age | Is this process still polling? | worker ID, environment |
| Last successful poll age | Is database polling succeeding? | worker ID |
| Pending queue depth | Work waiting to become eligible | event type, age band |
| Oldest pending age | How stale is the oldest eligible work? | event type |
| Processing lease age / expired leases | Are claims stuck or being recovered? | event type |
| Delivered / failed / dead-letter counts | Dispatch outcomes | event type, outcome |
| Lease-lost count | A worker lost ownership before state transition | event type |
| Handler duration and timeout count | Provider/consumer latency | consumer, outcome |
| Poll-cycle failures and backoff | Database/dispatcher instability | worker ID, error class |

Metric labels must be bounded-cardinality. Never label metrics with event ID, aggregate ID, member ID, phone, email, token, raw error text, or payload values. Logs must use event ID only where operationally necessary, redact secrets and personal data, and retain the existing payload-free policy.

## 4. Alert policy — thresholds require environment-specific calibration

Before activation, set and test alerts for:

1. No heartbeat for more than 2 poll intervals plus the measured database timeout.
2. Oldest eligible pending event exceeds the consumer's agreed delivery objective.
3. Queue depth or oldest age grows continuously across the agreed observation window.
4. Dead-letter count increases, or any critical event type enters dead-letter.
5. Lease-lost / expired-lease rate exceeds the agreed baseline.
6. Repeated poll-cycle failures or a sustained maximum backoff state.
7. Handler timeouts, provider errors, or delivery latency exceed the consumer's objective.
8. Worker process restarts or enters a crash loop.

Do not hard-code universal alert thresholds in application code. The service owner must record the chosen thresholds, notification destination, severity, and on-call/operator responsibility in the deployment runbook.

## 5. Lease, timeout, and idempotency rules

- There is currently no lease renewal mechanism. Therefore each handler must have a strict end-to-end timeout shorter than the configured lease, leaving a measured budget for acknowledgement and database contention.
- If a consumer cannot guarantee completion inside that bound, implement and test lease renewal/fencing before enabling it; do not merely increase concurrency or assume the lease will remain valid.
- Provider calls must receive the immutable Outbox event ID as their idempotency key whenever the provider supports it.
- Delivery is at-least-once. A provider may accept a request while the worker loses its connection before recording `DELIVERED`; retries/replay can call the provider again. Consumer/provider behavior must tolerate this.
- Database-only consumer effects must use the inbox deduplication primitive in the same transaction as those effects. External network calls must not run inside that database transaction.
- A handler must not claim success until its required side effect is durably accepted according to the provider contract.

## 6. Dead-letter operator workflow

Before enabling a consumer, document:

1. Who may inspect dead-letter events and who may replay them (existing replay primitive is owner-only and audited).
2. How the operator identifies the failure class without exposing payload or personal data.
3. Which reason code is appropriate: `PROVIDER_RECOVERED`, `CONFIGURATION_FIXED`, or `OPERATOR_REVIEWED`.
4. How provider idempotency is verified before replay, especially after an unknown provider outcome.
5. How the aggregate-ordering block is assessed: a dead-letter event blocks later versions for that aggregate.
6. How the operator verifies successful delivery after replay and escalates repeated failure.

Replay must preserve the original event ID. Never create a replacement event merely to bypass a blocked aggregate. Every replay must retain the existing immutable actor-attributed audit record.

## 7. Retention, recovery, and rollback

- Define separate retention periods for delivered events, dead-letter events, consumer inbox records, and operational heartbeat data. Preserve records needed for audit, reconciliation, provider dispute, or replay; no cleanup job is authorized until retention and legal/business requirements are approved.
- Test PostgreSQL disconnect/reconnect, worker process kill during handler execution, lease expiry and reclaim, provider timeout with unknown outcome, duplicate provider acknowledgement, graceful termination during a batch, and dead-letter replay.
- Verify that a worker restart does not create duplicate business effects and that a dead-letter does not silently unblock later aggregate events.
- Rollback must disable/stop the worker process without deleting outbox rows or changing source business records. Re-enable only after the failure is understood and the operator runbook is updated.

## 8. Production activation acceptance checklist

- [ ] At least one approved, real consumer is registered; event type, schema, recipient authorization, and data-minimization contract are reviewed.
- [ ] Provider adapter has documented timeout, error classification, idempotency, and unknown-outcome behavior.
- [ ] Handler timeout is proven shorter than the lease, or lease renewal is implemented and fault-tested.
- [ ] Worker runs as a separately supervised process with restart and termination-grace policies.
- [ ] Durable heartbeat and all required operational signals are implemented and tested.
- [ ] Alert destinations, thresholds, ownership, and escalation are documented.
- [ ] Dead-letter inspection/replay workflow and aggregate-ordering recovery are rehearsed.
- [ ] Retention and cleanup policy is approved; no premature deletion is possible.
- [ ] PostgreSQL, process, lease, provider, duplicate-delivery, and graceful-shutdown fault tests pass.
- [ ] Production rollback is rehearsed; activation is explicitly approved.

Until every applicable item is evidenced, EVT-002 remains a foundation only. A green CI run validates code checks; it does not certify process supervision, provider delivery, monitoring, or production readiness.

## 9. Decisions intentionally left open

- Heartbeat storage/transport and monitor implementation.
- Metrics and alerting provider.
- Worker platform/service definition and restart policy.
- Per-consumer delivery objectives and alert thresholds.
- Retention periods and cleanup ownership.

These choices must be made against the first approved consumer and actual deployment constraints, not guessed in this foundational layer. No tenant model is introduced; ARIMAS remains one organization with multiple branches.
