# NOT-001 — Notification Persistence and API Contract Proposal

**Status:** Contract baseline approved for implementation review; no schema, API or runtime is implemented by this document.  
**Depends on:** `NOT-001-channel-architecture.md`, EVT-001/EVT-002 and current authentication/branch-scope contracts.  
**Repository baseline:** current `docs/not-001-channel-architecture` branch.

## 1. Verified source facts

The current implementation establishes these constraints:

- `User` is the shared authenticated identity. A user may have staff assignments and/or one linked `Member`.
- `Member.userId` is nullable and unique. A member is linked to a user during the member OTP login flow; therefore member-facing inbox ownership must not assume every member already has a user account.
- Access tokens have distinct STAFF and MEMBER audiences. The global auth guard validates the audience and reloads current user/member status and staff assignments from PostgreSQL on every authenticated request.
- Staff branch scope and permissions are resolved server-side from current `StaffAssignment` records. Client-supplied roles or branch IDs are not authoritative.
- The current permission catalog has no notification-specific permission.
- `OutboxEvent` and `ConsumerInbox` already provide event persistence and consumer/event deduplication primitives. They are not user-facing notification records.
- `AuditLog` is append-only accountability history, not a notification inbox.
- The member API uses `/member` routes guarded by `@MemberRoute()` and `@CurrentMemberId()`; staff routes use staff authentication and permission metadata.

## 2. Proposed ownership model

Do not use a generic `recipientId` without a foreign key, and do not make a notification owned only by a device token.

Use an explicit recipient kind with nullable foreign keys and a database CHECK constraint enforcing exactly one owner:

- Staff notification: `userId` set, `memberId` null.
- Member notification: `memberId` set, `userId` null.

The owner key is immutable after creation. A member inbox remains attached to `Member.id` even before the member completes OTP login and receives a linked `User`. Once linked, the member reads that same inbox through the authenticated MEMBER audience. Staff inbox records belong to `User.id`.

A device registration is different: it belongs to an authenticated `User.id` plus a server-validated token audience (STAFF or MEMBER). The member audience must resolve to the active member linked to that user. Never accept a client-provided recipient ID to register a device for another person.

Avoid a polymorphic `principalType + principalId` pair without referential integrity. If a future schema review prefers separate staff/member inbox tables, compare its query and migration costs before implementation; do not create both models pre-emptively.

## 3. Proposed records and invariants

### Notification (durable in-app inbox record)

Required conceptual fields:

- `id` UUID primary key.
- Exactly one of `userId` or `memberId`, with real foreign keys.
- `category` from a versioned allow-list; do not accept arbitrary client categories.
- `contentKey` and constrained JSON `contentParams`; do not persist rendered HTML or untrusted markup.
- `sourceEventId` as the immutable source-event UUID scalar where applicable; it is a historical/idempotency reference, not an owning foreign-key relationship to `OutboxEvent`. Pruning an outbox row must not delete or mutate the notification. Do not copy the source event payload into the inbox.
- `sourceType` and `sourceId` as a safe navigation reference, never as proof of authorization.
- Optional `branchId` as origin/context only; it does not grant access to the branch or recipient.
- `createdAt`, nullable `readAt`, nullable `archivedAt`.
- Do not add `expiresAt` to the first slice. Any future per-record expiry must follow an approved purpose-based retention schedule.

Idempotency:
- For event-derived records, enforce uniqueness separately for each concrete owner because the other owner FK is NULL. The migration should use two partial unique indexes (using the actual snake_case database column names):
  ```sql
  CREATE UNIQUE INDEX notifications_member_event_category_key
    ON notifications (member_id, source_event_id, category)
    WHERE member_id IS NOT NULL AND source_event_id IS NOT NULL;

  CREATE UNIQUE INDEX notifications_staff_event_category_key
    ON notifications (user_id, source_event_id, category)
    WHERE user_id IS NOT NULL AND source_event_id IS NOT NULL;
  ```
- Do not rely on one ordinary composite UNIQUE(user_id, member_id, source_event_id, category): PostgreSQL's default NULL-distinct behavior would not enforce the intended per-owner invariant.
- For records without a source event, require a separately generated stable idempotency key with an explicit uniqueness scope and a matching partial unique index; do not silently allow duplicate POST creation.
- A replayed event must not create a second inbox row.
- Preserve the source-event identity independently of OutboxEvent row retention; do not use `ON DELETE CASCADE` or make inbox lifetime depend on outbox cleanup.

Read semantics:
- Read/archive operations are recipient-owned state changes; they do not mutate source business state.
- Read/archive/unlink do not trigger retention deletion. A separately approved, purpose-based lifecycle governs expiry, valid erasure requests and lawful retention exceptions.
- Read and archive timestamps are server-generated.
- Archiving does not erase audit history or delivery-attempt history.
- Do not add a general-purpose client endpoint to create arbitrary system notifications.

### DeliveryAttempt (per-channel asynchronous attempt)

Required conceptual fields:

- `id`, `notificationId`, `channel` (PUSH or WHATSAPP; IN_APP is the durable inbox record, not an external provider attempt).
- Provider adapter key and provider message reference, both non-secret.
- State such as QUEUED, SENDING, ACCEPTED, DELIVERED, FAILED, SUPPRESSED; document provider mapping and do not equate ACCEPTED with DELIVERED.
- Attempt number, `nextAttemptAt`, timestamps, safe error code and bounded retry metadata.
- Stable idempotency key unique per logical delivery.
- No raw provider credentials, OTP values, full phone numbers or device tokens in attempt logs.

An attempt is not a payment, invoice, access decision or proof of delivery. Provider webhook updates must authenticate the provider and be idempotent.

### PushDevice

Required conceptual fields:

- `id`, `userId`, `audience` (STAFF or MEMBER), platform, app identifier/version.
- Encrypted token at rest plus a keyed token fingerprint for uniqueness/lookups; never log the raw token.
- Permission/registration state, `lastSeenAt`, `createdAt`, `updatedAt`, `revokedAt`, and invalidation reason.
- Unique active token fingerprint constraint; token rotation updates/revokes the prior registration safely.

The registration endpoint derives `userId` and audience from the authenticated principal/token, not the request body. The branch and role are not stored as trusted device claims. Current staff assignments and member status are resolved by the server when authorizing content and sends.

### NotificationPreference / ChannelConsent

Separate operational preferences from legally/product-required consent:

- Preference key: recipient, channel, category; enabled/muted state and updated source/time.
- Consent evidence: recipient, channel, message purpose/category, state, source, timestamp, evidence reference and withdrawal timestamp.
- Marketing consent is separate from transactional/service consent.
- OS push permission is device/platform state, not WhatsApp consent and not a substitute for app-level preference.
- No default mandatory categories, quiet hours, marketing consent or transactional WhatsApp opt-in is decided by this proposal.

## 4. Authorization contract

### Staff

- Authenticate with STAFF audience.
- Resolve current `StaffContext` and permission grants from the database for every request, as the existing guard does.
- Introduce an explicit notification permission only after reviewing role needs; do not reuse `audit.read` as a shortcut.
- List only records owned by the authenticated `userId`.
- Apply branch visibility to branch-context notifications using current server-side scope. Organization-wide records require an explicit audience/permission policy; `branchId = null` must not automatically mean visible to every staff member.
- Never allow query parameters to widen the caller's scope. A requested branch outside scope returns the existing forbidden behavior or is excluded according to the established API convention.

### Member

- Authenticate with MEMBER audience and derive `memberId` from `@CurrentMemberId()`.
- List only records owned by that member ID.
- Ignore any client-supplied member ID, user ID, role, branch or audience.
- A member's home branch is not a blanket authorization grant to all branch-scoped content. The producer/consumer must determine recipient eligibility from authoritative domain state before creating the notification.

### Push registration

- Separate staff and member route audiences or use an explicit route that verifies the authenticated token audience.
- Derive the owner from the authenticated token; validate the active account and current audience.
- Never accept role or branch as registration authority.
- On logout, account disable, member deactivation, token rotation or provider invalid-token response, revoke/invalidate the relevant registration according to an approved lifecycle policy. Logout should not automatically revoke all devices unless the product decision explicitly requires it.

## 5. Proposed API surface (subject to route review)

Staff API (STAFF audience):
- `GET /notifications?cursor=...&limit=...`
- `GET /notifications/unread-count`
- `PATCH /notifications/:id/read`
- `PATCH /notifications/read-all`
- `PATCH /notifications/:id/archive`
- `GET /notifications/preferences`
- `PUT /notifications/preferences/:channel/:category`

Member API (MEMBER audience):
- `GET /member/notifications?cursor=...&limit=...`
- `GET /member/notifications/unread-count`
- `PATCH /member/notifications/:id/read`
- `PATCH /member/notifications/read-all`
- `PATCH /member/notifications/:id/archive`
- `GET /member/notifications/preferences`
- `PUT /member/notifications/preferences/:channel/:category`

Push device operations should be audience-separated:
- `POST /member/devices/push`, `DELETE /member/devices/push/:id` for MEMBER.
- Staff equivalent under a staff-authenticated route only if staff push is approved.

These paths are proposals, not current routes. Use cursor pagination with a stable (createdAt, id) ordering and a bounded page size. Mutations must be idempotent or naturally repeat-safe. Return DTOs with only safe content and source references; never return provider tokens, internal error details or raw webhook payloads.

Do not expose a client-facing endpoint to replay dead letters or trigger arbitrary provider sends. Those are operator capabilities with separate authorization, audit and runbook requirements.

## 6. Database and migration constraints

- Keep the existing PostgreSQL + Prisma model and migration discipline.
- Add real foreign keys and explicit CHECK/unique/index constraints in SQL migrations where Prisma cannot express the required invariant.
- Use recipient-specific indexes supporting newest-first pagination and unread counts; validate query plans against realistic row counts.
- Use bounded JSON payload schemas and allow-listed content keys; do not put rendered text containing secrets or unnecessary PII into event payloads.
- **Owner decision — durable by default, purpose-limited by law:** reading, archiving or unlinking an account must never itself delete a notification or erase its history. This is not a promise to retain personal data forever. Each notification category must have a documented purpose and retention period approved before production implementation. At the end of that period, or on a valid data-subject erasure/withdrawal request where no overriding lawful retention basis applies, personal data must be deleted or irreversibly anonymized. Any exception must identify its lawful basis, scope and duration and be auditable. Keep payloads minimal; do not retain source details merely for convenience. Account unlinking alone does not delete or reassign Member-owned notification history.

For processing within or otherwise subject to Egyptian law, assess Law No. 151 of 2020 and its Executive Regulations issued by Decree No. 816 of 2025, including purpose-specific retention, data-subject rights, controller/processor requirements and cross-border processing/transfer requirements. This is a privacy-by-design baseline, not a legal-compliance certification. Applicable jurisdictions must be confirmed by counsel for the operating entity, data subjects, hosting and processing locations before production processing.

Where a specific legal obligation requires retaining data after the original purpose ends, retain only the minimum legally required material in a restricted form that does not identify the data subject where the law requires this, record the exception in a secured retention register, and erase it when that legal basis ends.
- Read/archive/unlink are not deletion triggers. Store `sourceEventId` as a non-owning scalar identifier, not a cascading FK; Outbox cleanup must not cascade-delete inbox rows or erase their deduplication identity. Member deletion must follow the approved delete/anonymize/lawfully-retain lifecycle, not a blind cascade.
- Define separate purpose-based retention schedules for inbox content, delivery attempts, push-device registrations, consent evidence and operational logs; these data classes must not inherit one another's retention period.
- No tenant columns, tenant filters, second ledger, or reuse of AuditLog/ConsumerInbox as inbox storage.
- No schema changes until the ownership, consent, retention and authorization contracts are approved.

## 7. Required tests before implementation is accepted

1. Staff A cannot read Staff B's inbox, including when both share a branch.
2. Staff cannot read a branch-context record outside current branch scope; removing an assignment takes effect on the next request.
3. Null-branch/organization-wide notifications require explicit eligibility and do not leak to all staff by default.
4. Member A cannot read Member B's records, even by guessing notification IDs.
5. A member without a linked User has no authenticated inbox access; after OTP account linking, the same Member-owned records are available.
6. A STAFF token cannot access member routes and a MEMBER token cannot access staff routes.
7. Client-supplied userId/memberId/branchId/role/audience cannot change the recipient or widen scope.
8. Duplicate source events and consumer replays create one notification per recipient/category.
9. Repeated read/archive requests are safe; they never change business state or delete inbox rows.
10. Outbox row pruning cannot delete or mutate the notification; source-event identity remains available for the approved idempotency period.
11. Member deletion cannot cause a blind cascade; the approved deletion/anonymization/legal-retention lifecycle is applied.
12. Invalid/revoked push tokens are suppressed and do not block in-app persistence or another channel.
13. Provider retries and webhooks are idempotent; transient and permanent failures are distinguished.
14. Marketing and WhatsApp transactional consent are independently enforced; withdrawal prevents eligible pending sends according to approved policy.
15. API DTOs, logs and lock-screen payloads contain no OTP, token, secret, full phone or unnecessary sensitive member data.
16. Cursor pagination is stable under concurrent inserts and does not leak cross-recipient rows.

## 8. Decisions still requiring owner approval

- Mandatory vs user-mutable in-app categories and initial defaults.
- Whether staff notifications are enabled for every role or only selected roles/categories.
- WhatsApp transactional consent/opt-out policy distinct from marketing.
- Quiet hours, per-category frequency caps and reminder scheduling rules.
- A purpose-based retention schedule and deletion/anonymization rules for inbox rows, device registrations, consent evidence, delivery attempts and source-event references. Read/archive/unlink must not delete inbox rows, but personal data must not be retained indefinitely without a documented lawful purpose. Confirm applicable jurisdictions and cross-border processing before production.
- Whether staff push is in the first release or member push only.
- Provider and supported-country selection, including webhook and idempotency capabilities.

**Disposition:** use this document to review the proposed data/API boundary. It does not authorize Prisma schema, migrations, runtime services, UI, provider integration or external delivery.

## 9. Owner approval record — 2026-12-09

The owner explicitly approves this persistence/API contract as the baseline for subsequent implementation review:

- Staff notifications are owned by `User.id`; member notifications are owned by `Member.id`, with exactly one owner and real foreign-key integrity.
- Member notification ownership remains stable before and after OTP account linking/unlinking.
- `sourceEventId` is an immutable, non-owning scalar; Outbox pruning must not cascade-delete notifications or erase the identity needed for deduplication.
- `ConsumerInbox` remains the event-consumer deduplication primitive, not the user inbox; `AuditLog` remains audit history, not the inbox.
- Recipient, audience, branch visibility and permissions are derived and enforced server-side. Client-supplied identity, role, audience or branch values cannot widen access.
- Safe content keys/parameters, recipient-specific uniqueness, stable bounded cursor pagination, repeat-safe read operations and separation of notification records from provider delivery attempts are approved design constraints.
- No `tenantId`, second ledger, or reuse of finance/audit tables as notification storage.

This approval is for the contract baseline, not blanket approval of every proposed route or every future channel. API paths and concrete schema details still require implementation-level review and tests. The purpose-based retention schedule, category-specific periods, rights-request workflow and lawful exceptions remain production gates. No blind cascade on member deletion is permitted.

**Disposition:** approved as the implementation design baseline; each implementation PR must prove the constraints with migrations, authorization tests, idempotency tests and operational evidence.