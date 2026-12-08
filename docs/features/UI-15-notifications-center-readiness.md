# UI-15 — Notifications & Tasks Center Readiness

**Date:** 2026-12-08  
**Status:** NOTIFICATION INBOX DESIGN APPROVED; implementation is staged behind NOT-001 API and persistence gates. Tasks remain separately blocked on AUTO-001.  
**Depends on:** EVT-001 (event contract and catalog), EVT-002 (transactional outbox/inbox primitives; supervised dispatcher is in a separate gated PR), NOT-001 (internal inbox persistence/API/UI), AUTO-001 (scheduled task aggregation only).

## Decision

Build the authenticated **internal notification inbox first**. FCM and WhatsApp are explicitly deferred and are not prerequisites for notification persistence, inbox APIs, unread state, or the staff inbox UI.

Do not build the inbox against AuditLog, fake data, or client-generated notifications. The internal inbox is a durable product feature; external channel delivery is an optional future adapter and must not determine the internal notification state.

The append-only AuditLog is an accountability record, not a notification feed. It must not be repurposed as one.

## Verified current-state boundary

- **EVT-001:** event envelope, event types, source transactions, minimal payload, idempotency/order, retry and PII rules are documented.
- **EVT-002:** PostgreSQL outbox/inbox persistence, transactional producers, bounded claim, lease fencing, retry/dead-letter/replay and consumer idempotency primitives exist on main. The supervised dispatcher is proposed in a separate open draft PR; it is not merged or enabled in production.
- **NOT-001:** the internal-first design is documented in a separate open draft PR. Notification persistence, consumer adapter, APIs and UI are not yet implemented.
- **AUTO-001:** scheduled reminders and actionable task aggregation remain separate future scope. They are not prerequisites for an internal notification inbox.
- `docs/EVENT-CATALOG.md` defines event contracts; it is not evidence that an event was consumed or that a notification was created.

## Internal inbox implementation gates

The staff inbox may be implemented after the following are demonstrated in code and CI:

1. Notification and recipient persistence has explicit foreign keys, unique idempotency constraints, recipient-scoped read/archive state, and indexes for cursor pagination.
2. The selected notification event types are explicitly allowlisted and mapped to safe, versioned content. Never notify from arbitrary AuditLog rows or raw event payloads.
3. Notification creation and consumer-inbox deduplication are atomic. Duplicate delivery is a no-op; a failed fan-out can retry without duplicate recipients.
4. Staff list/count/read/read-all/archive/preferences APIs authenticate the actor and enforce current staff status, permissions, recipient identity, and branch scope on the server.
5. Cursor pagination is stable (`createdAt DESC, id DESC`); unread counts are computed for the authenticated recipient and authorized scope.
6. Tests cover duplicate delivery, handler rollback/retry, concurrent read, cross-user and cross-branch access, stale IDs, preference policy, PII redaction, localization, and bounded pagination.
7. The staff UI consumes only real API data and has loading, empty, error, stale/offline, and permission-denied states.

The dispatcher is one supported way to consume events. Its production activation is a separate operational approval. Do not create or enable a Render worker as an implicit part of NOT-001. Until a production consumer is explicitly enabled, the inbox must not be represented as receiving live event notifications.

## UI-15 staff inbox behavior

- Header bell and unread count sourced only from the authenticated inbox API.
- Inbox list with unread/read state, category filter, timestamp, localized safe summary, and optional allowlisted internal action descriptor.
- Mark one read, mark visible inbox items read, archive, and refresh.
- Empty, loading, error, stale/offline, and access-denied states.
- Arabic RTL / English LTR and keyboard/screen-reader accessible controls.
- No fabricated items/counts, no client-created notifications, no task count derived from notifications.
- No notification may directly authorize a financial or access action.

## Tasks remain a separate domain

- A task is actionable work with an owner, due date, status, source and authorized action.
- Tasks are not inferred from notifications, AuditLog entries, or event rows.
- Task center and task count remain blocked until AUTO-001 defines persisted task semantics and APIs.
- Notification inbox delivery must not depend on scheduled task aggregation.

## Explicit non-goals

- No FCM push delivery, device token registration, Firebase Messaging SDK/configuration, or push receipts.
- No WhatsApp delivery, provider selection, phone enrollment/consent workflow, template approval, credentials, or delivery receipts.
- No email/SMS campaigns, marketing automation, or scheduled reminders.
- No external provider API call, provider worker, production provider configuration, or provider-dependent user experience.
- No fake notifications, mock unread counts, fabricated tasks, or AuditLog-to-inbox adapter.
- No financial mutation or access decision from a notification.
- No changes to the canonical `/admin/` route or production deployment as part of this readiness document.

## Future external delivery boundary

FCM and WhatsApp require a separate approval and channel-specific design covering consent, credentials, provider selection, idempotency, bounded retry, rate limits, webhook verification, delivery receipts, observability and cost controls. External delivery attempts are independent of the internal inbox. An external failure must never delete, suppress, or mark the internal inbox item failed.

## Next dependency order

1. Review and merge the EVT-002 dispatcher/test work only after its own CI and code review gates; keep production worker activation separately disabled.
2. Implement NOT-001 persistence, safe event consumer, recipient-scoped APIs and staff inbox UI.
3. Validate internal notification creation in CI and Staging with the consumer disabled/enabled only in controlled environments.
4. Approve production consumer activation separately after runbook, monitoring, rollback and operator controls are ready.
5. Schedule AUTO-001 independently if task-center functionality is required.
6. Consider FCM/WhatsApp only under a future NOT-EXT approval.

## Acceptance for this readiness document

- Internal inbox is first-class and does not depend on an external provider.
- FCM and WhatsApp are deferred, not represented as configured or available.
- Dispatcher implementation and production activation are distinguished.
- Tasks remain separate from notifications.
- No unsupported UI/API or production readiness is claimed.
