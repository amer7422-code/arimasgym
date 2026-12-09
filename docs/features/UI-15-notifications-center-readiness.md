# UI-15 — Notifications & Tasks Center Readiness

**Date:** 2026-12-09  
**Status:** BLOCKED — UI implementation must not start until durable notification persistence and authenticated API prerequisites are complete.  
**Depends on:** EVT-001 (event contracts defined), EVT-002 (transactional outbox/inbox, dispatcher contract, opt-in worker entrypoint and PostgreSQL integration coverage implemented; production supervision/observability and a real consumer remain outstanding), NOT-001 (channel architecture proposed; persistence, preferences, APIs and delivery adapters not implemented), AUTO-001 (scheduled tasks not implemented).

## Decision

Do not ship a notification inbox, unread badge, task count, delivery status or notification preferences UI against the current operational API. The repository has a transactional outbox/inbox foundation, transactional producers, consumer idempotency primitives, a consumer-scoped dispatcher and an opt-in worker entrypoint. It does not yet provide durable user-facing notification records, authenticated notification APIs, a registered production consumer/provider, or verified production worker supervision and observability.

The append-only AuditLog is an accountability record, not a notification feed. It must not be repurposed as one.

## Verified current-state boundary

- **EVT-001:** event envelope, event types, source transactions, minimal payload, idempotency/order, retry and PII rules are documented.
- **EVT-002 — implemented foundation:** outbox/inbox persistence, transactional producers, bounded PostgreSQL claims, lease fencing, retry/dead-letter/replay, consumer idempotency, consumer-scoped handler registry, one-batch dispatcher and opt-in worker entrypoint exist. PostgreSQL integration coverage exercises core claim/lease/retry/replay/deduplication behavior.
- **EVT-002 — remaining production gates:** no real consumer is registered; no external side effect is enabled; worker process supervision under real deployment conditions, liveness/readiness, operational metrics/alerts, fault-condition validation and operator runbook remain outstanding. The worker refuses to start unless explicitly enabled and at least one real handler is registered.
- **NOT-001:** `docs/features/NOT-001-channel-architecture.md` proposes independent In-App/System, Push and WhatsApp channels, audience/branch authorization, channel-specific preferences/consent, OTP isolation, idempotency and failure boundaries. It is an architecture proposal only: notification persistence, templates, preferences/consent storage, member/staff APIs, consumers and delivery adapters are not implemented. The existing OTP sender interface is not a general notification system.
- **AUTO-001:** background reminders and scheduled tasks depend on EVT-002 and NOT-001 and remain TODO.
- `docs/EVENT-CATALOG.md` defines event contracts; it is not evidence that events are externally delivered.

## UI-15 implementation gate

UI-15 may begin only after all of the following are demonstrated in code and CI:

1. EVT-002 writes outbox records in the same database transaction as each source mutation and its audit record.
2. The dispatcher/worker foundation is validated under real process supervision and PostgreSQL fault conditions; liveness/readiness, metrics, alerts, dead-letter operations and a reviewed operator runbook exist before production activation.
3. At least one approved consumer exists for the notification use case. Consumer inbox/deduplication makes duplicate processing a no-op and preserves per-aggregate ordering where required. External delivery adapters use stable idempotency keys and bounded timeout/retry behavior.
4. NOT-001 has reviewed persistence contracts for recipient-owned notification records, per-channel delivery attempts, device registrations and channel/category preferences/consent where applicable. Branch and audience authorization are server-authoritative.
5. Authenticated staff/member API contracts expose paginated inbox listing, unread/read state and preference/device operations with explicit permission, audience and branch-scope rules.
6. Provider delivery states are distinct from business transaction states. A sent/delivered message never proves payment, subscription activation or access.
7. Tests cover recipient/audience/branch isolation, preference and consent enforcement/withdrawal, deduplication, retry/provider failure, invalid push tokens, locale, unauthorized reads, PII redaction, lock-screen content safety and stale client requests.
8. Data retention/deletion, provider webhook authentication, provider/country support and operational ownership are approved before external channels are enabled.

## UI-15 proposed screen behavior after the gate

- Separate **Notifications** from **Tasks**; they are different domain concepts and must not share a fabricated count.
- Notification inbox: unread/read filters, timestamp, localized safe summary, source reference, read state and retry-safe refresh.
- Channel status and preferences are shown only when backed by persisted, authorized API data; in-app, push and WhatsApp statuses remain distinct.
- Task center: only persisted actionable work items with owner, due date, status, source and authorized action. Do not derive tasks from arbitrary audit rows or notification records.
- Empty, loading, error, offline and permission-denied states.
- Role-aware navigation and server-authoritative access checks.
- Arabic RTL and English LTR; keyboard and screen-reader support.
- No client-side generation of notification or task records.

## Explicit non-goals

- No fake notifications, mock unread counts, fabricated tasks, or AuditLog-to-inbox adapter.
- No notification UI/API, provider delivery or production worker activation until the prerequisite contracts and acceptance tests pass.
- No financial mutation or access decision from a notification.
- No changes to the canonical `/admin/` route or production deployment as part of this readiness document.

## Next dependency order

1. Close EVT-002 operational gates: real process supervision, fault testing, health/metrics/alerts, runbook and an explicitly approved first consumer.
2. Complete NOT-001 persistence, preference/consent, authenticated API and provider-adapter contracts; keep channel providers replaceable.
3. Complete AUTO-001 only when scheduled task requirements, ownership and scheduling guarantees are approved.
4. Re-open UI-15 with real API contracts and implement inbox and task center as separate permission-scoped experiences.

## Acceptance for this readiness document

- The blocker reflects the current implemented EVT-002 foundation and the remaining production gates.
- NOT-001 is accurately represented as an architecture proposal, not an implemented notification service.
- No unsupported UI or API behavior is introduced.
- UI-15 remains blocked rather than being reported as complete.
