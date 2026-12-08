# NOT-001 — Internal Notification Center First

**Date:** 2026-12-08  
**Status:** APPROVED DESIGN / IMPLEMENTATION NOT STARTED  
**Decision:** Build the authenticated in-app notification center first. Keep future FCM and WhatsApp delivery as optional adapters behind a channel boundary; do not configure, enable, call, or require either provider in this phase.

## 1. Scope and delivery order

### In scope now
- Durable internal notifications stored in the existing operational PostgreSQL database.
- Staff inbox first, with explicit audience and branch authorization; member inbox may use the same domain contract when member-facing APIs are scheduled.
- Unread/read state, unread count, pagination, safe localized content, source reference, and notification preferences limited to in-app delivery.
- Idempotent creation from approved domain events through the transactional outbox/inbox path.
- Arabic RTL and English LTR presentation, with loading, empty, error, and permission-denied states.
- Audit only administrative changes to notification policy/templates/preferences where required; do not turn the audit log into an inbox.

### Explicitly deferred
- FCM push delivery, device token registration, Firebase messaging SDK/configuration, provider credentials, and push delivery receipts.
- WhatsApp delivery, provider selection, phone-number enrollment/consent workflows, templates approval, credentials, and delivery receipts.
- Email/SMS campaigns, marketing automation, broadcast campaigns, and scheduled reminder automation.
- Any external delivery worker, provider API call, production provider configuration, or provider-dependent user experience.

A notification appearing in the internal inbox is the only delivery outcome promised by this phase. No external message is sent.

## 2. Domain boundaries

Keep four concepts separate:

1. **Notification definition/content** — stable type/code, localized title/body or safe template key, severity, and safe metadata.
2. **Recipient inbox item** — one persisted notification per recipient, with created/read/archived state and branch/audience scope.
3. **Preference** — recipient's choice for the in-app channel and notification category. In-app mandatory operational/security notices may be non-disableable by policy; document each such category.
4. **External channel delivery (future only)** — an independent delivery attempt per recipient and channel. It must not control or rewrite the internal inbox state.

Do not use AuditLog, AccessDecision, or raw event payloads as notification records. Do not expose arbitrary event payloads or sensitive member/financial data in notification text.

## 3. Persistence design constraints

Use PostgreSQL/Prisma as the source of truth for this phase; do not introduce Firestore or another database for notifications.

Proposed logical records (final names and relations are subject to schema review):
- `Notification`: immutable content/type snapshot, locale-independent safe template key or rendered locale snapshot, category, severity, source event ID, entity reference, branch ID when applicable, createdAt, optional expiresAt.
- `NotificationRecipient`: notification ID, recipient user ID, audience, branch scope snapshot, readAt, archivedAt, createdAt.
- `NotificationPreference`: user ID, channel = IN_APP for this phase, category, enabled, updatedAt; enforce unique user/channel/category.
- Future-only `NotificationDelivery`: reserved conceptual boundary for channel-specific attempts (FCM/WHATSAPP). Do not add provider-specific columns, credentials, or active delivery rows as part of the internal inbox implementation unless a separately reviewed ADR requires them.

Required constraints:
- Unique idempotency key for the source event + notification type + recipient so retries cannot create duplicate inbox items.
- Foreign keys and indexes for recipient/time, recipient/read/time, branch/time, and source event lookup.
- Read/archive mutations must be recipient-scoped and idempotent.
- Content is immutable after creation; read state belongs to the recipient record.
- Avoid a single shared mutable read flag on Notification because recipients have independent read states.
- Store only safe metadata and references; no passwords, tokens, OTPs, raw provider payloads, full payment details, or unnecessary PII.
- Retention and expiry must be explicit; no destructive cleanup policy until retention is approved.

Do not create tenant columns or a second user identity model. Reuse current User, StaffAssignment, Member, Branch, permission, and audience boundaries.

## 4. Event and transaction guarantees

- Notification creation is triggered only by an explicitly allowlisted, versioned domain event.
- The source business mutation and outbox event remain atomic in the source transaction.
- A consumer creates notification + recipient rows transactionally and records consumer idempotency in the existing inbox mechanism.
- Duplicate event delivery is a no-op; partial notification fan-out must be safely retryable.
- Per-aggregate ordering is preserved only where the event contract requires it.
- Notification creation/read state never mutates payments, ledger entries, subscriptions, entitlements, or access decisions.
- Do not emit notifications from arbitrary AuditLog rows.
- Do not infer success from an event that represents an attempted or rejected operation; use committed domain events only.

## 5. Authorization and privacy

- Every list, count, read, archive, and preference endpoint authenticates the current actor and applies server-side recipient/audience checks.
- Staff access is constrained by current staff status, permissions, and branch scope. A branch ID supplied by the client never expands scope.
- A staff member cannot read another staff member's inbox by changing an ID.
- Member endpoints, when implemented, use MEMBER audience tokens and the authenticated member-user relationship; staff tokens cannot access member inbox routes and vice versa.
- Return 404 for out-of-scope resource IDs where consistent with the existing IDOR policy.
- Deep links are allowlisted internal route identifiers, not arbitrary URLs.
- Notification content is informational only and cannot authorize a financial or access action.
- Avoid leaking debtor balances, payment methods, health-like personal notes, or other sensitive details into push-ready summaries. Use minimal text and require opening an authorized source screen for detail.

## 6. API contract — internal channel only

Proposed staff routes (confirm exact route naming in API-001/OpenAPI before implementation):
- `GET /notifications` — cursor-paginated inbox; filters limited to read state/category and authorized branch scope.
- `GET /notifications/unread-count` — server-calculated count for the current actor and authorized scope.
- `POST /notifications/:id/read` — mark current recipient item read; idempotent.
- `POST /notifications/read-all` — mark current actor's currently visible inbox items read; bounded and transaction-safe.
- `POST /notifications/:id/archive` — archive current recipient item; idempotent.
- `GET /notifications/preferences` and `PATCH /notifications/preferences` — in-app category preferences only.

Contract requirements:
- Stable cursor pagination ordered by `createdAt DESC, id DESC`; no offset pagination for an expanding inbox.
- Responses include notification ID, type, category, severity, localized safe title/body, createdAt, readAt, optional branch label/reference, and an allowlisted internal action descriptor.
- Do not return provider delivery status in the internal inbox API.
- DTO validation rejects unknown fields; all operations receive route-policy/RBAC and branch-scope tests.
- API names and shapes are proposals, not implemented endpoints.

## 7. UI-15 scope

Implement the internal notification center as a real inbox, not a task manager:
- Header bell and unread count sourced only from the authenticated inbox API.
- Inbox list with unread/read state, category filter, timestamp, localized summary, and optional internal deep link.
- Mark one read, mark visible inbox read, archive, and refresh.
- Empty, loading, error, stale/offline, and access-denied states.
- Arabic RTL / English LTR and keyboard/screen-reader accessible controls.
- No fabricated items/counts, no client-created notifications, no task count derived from notifications.
- Task center remains a separate domain and is not included in NOT-001.

## 8. Future FCM / WhatsApp extension seam

Prepare the architecture without activating external delivery:
- Keep channel-neutral notification type, recipient identity, locale, category, and safe content contract independent from provider SDKs.
- Future adapter interface should accept a notification + recipient + channel-specific consent/config context and return a normalized attempt result; it must not own notification creation or business authorization.
- Future channel identifiers may include `FCM` and `WHATSAPP`, but they are inactive in this phase.
- Provider-specific tokens, credentials, templates, retry policy, rate limits, webhook verification, and delivery receipts belong to separately reviewed channel adapters and secret/config management.
- Future delivery attempts need independent idempotency, bounded retry/backoff, timeout handling, provider error normalization, observability, and opt-in/consent enforcement.
- FCM requires explicit device enrollment/token lifecycle and per-device delivery semantics; WhatsApp requires documented user consent and approved message-template/provider policy.
- External channel failure must never delete, suppress, or mark the internal inbox item failed. Internal inbox creation succeeds or fails independently.
- No external provider dependency should be installed or configured for NOT-001 internal-inbox acceptance.

## 9. Implementation phases and gates

**NOT-001A — Contract and schema**
- Confirm recipient model and staff/member audience mapping.
- Add schema/migration with uniqueness, FK, indexes, and safe rollback plan.
- Define category/type catalog, localization contract, retention, and mandatory-notice policy.
- Acceptance: migration applies to empty and current databases; no existing finance/auth data changes; schema tests pass.

**NOT-001B — Internal notification consumer and APIs**
- Add allowlisted event consumer with transactional persistence and inbox idempotency.
- Add authenticated list/count/read/read-all/archive/preferences endpoints.
- Acceptance: duplicate event, concurrent read, partial fan-out retry, unauthorized recipient, cross-branch access, disabled preference, and source transaction rollback tests pass.

**NOT-001C — Staff UI inbox**
- Integrate the real API into the React staff console.
- Acceptance: no mock counts/items; permission-safe refresh; RTL/LTR; empty/error/loading/offline; browser tests verify read state and count consistency.

**NOT-001D — Member inbox (separate approval/scope)**
- Add MEMBER-audience APIs/client only when the member application workflow is approved.
- Acceptance: audience separation and member identity binding tests pass.

**Future NOT-EXT — External delivery**
- Separate ADR and approval for FCM and/or WhatsApp.
- Must not block or alter internal inbox delivery.
- Requires consent, provider selection, credentials, webhook security, retry/observability, cost controls, and production release review.

## 10. Dependencies and non-goals

- Depends on the accepted EVT-001 event contract and the EVT-002 transactional outbox/inbox guarantees needed by the selected internal consumer.
- Do not make internal inbox UI depend on AUTO-001 scheduled reminders.
- Do not activate the optional EVT-002 dispatcher or create a Render worker solely for this design.
- Do not merge or deploy provider integration as part of this task.
- Do not represent FCM/WhatsApp as configured, connected, tested, or available.

## 11. Acceptance checklist for this decision document

- [x] Internal notification center is the first delivery channel and primary product scope.
- [x] FCM and WhatsApp are explicitly deferred but have a clean future adapter boundary.
- [x] Audit log and task center remain separate concepts.
- [x] Existing PostgreSQL operational data remains the source of truth.
- [x] Authorization, branch isolation, idempotency, privacy, and localization constraints are explicit.
- [x] No provider SDK, credential, worker, production setting, migration, API, or UI implementation is claimed as delivered.
