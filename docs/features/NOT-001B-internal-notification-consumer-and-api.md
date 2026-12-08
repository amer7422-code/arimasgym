# NOT-001B — Internal notification consumer and inbox API

**Status:** Implementation scope recorded on a stacked feature branch; not merged.
**Depends on:** NOT-001A schema PR #138.
**Runtime posture:** API endpoints may be implemented and tested, but no outbox polling worker, dispatcher, scheduled job, external provider, or production consumer registration is enabled by this phase.

## Existing application contracts verified

- `AuthGuard` is global and validates the JWT audience against route metadata.
- Staff requests receive a database-reloaded `StaffContext` with per-branch grants; permissions are narrowed by `@RequirePermission`.
- Member requests must use `@MemberRoute()`; the guard reloads the active member and active user and provides `@CurrentMemberId()`.
- `OutboxService.processOnce()` inserts the consumer inbox marker and runs handler effects in the same Prisma transaction. A duplicate `(consumerName,eventId)` is a no-op.
- Outbox payloads are deliberately PII-restricted. Notification templates must use allowlisted event types and validated identifiers, not names, phone numbers, emails, or arbitrary payload text.

## Audience and ownership rules

1. Staff endpoints use `@CurrentStaff()`; recipient user ID is always `staff.userId`.
2. Member endpoints use `@MemberRoute()` and `@CurrentMemberId()`; resolve the member's current `userId` from the database. Never accept user ID, audience, or branch ID from the request.
3. Staff inbox queries must intersect recipient rows with the current `StaffContext.branchScope`. For branch-scoped users, filter to the server-derived branch IDs; for OWNER/all-branch scope, do not trust client branch filters to expand scope.
4. Member inbox queries require the currently authenticated active member link and `audience = MEMBER`. Recipient branch context does not grant membership access; the guard's current member relationship is authoritative.
5. Staff and member routes are separate controller methods and audience filters. A STAFF token cannot call member routes and a MEMBER token cannot call staff routes.
6. The stored recipient audience is a discriminator, not an authorization credential.

## Consumer contract

- Consumer identity is stable and versioned, e.g. `notification-inbox.v1`.
- Use only an explicit event-type allowlist. Unknown events are acknowledged as not applicable without creating notifications.
- Parse each event with a strict per-event schema. Do not interpolate untrusted payload strings into titles or bodies.
- Resolve recipients from database relationships and branch assignments, not from caller-supplied payload recipient IDs.
- Create localized immutable notification snapshots and recipient rows in one transaction with the `ConsumerInbox` idempotency marker.
- Honor IN_APP category preferences at fan-out time. Missing preference means enabled.
- A retry after rollback must create the same logical output once; a retry after commit must not duplicate it.
- This phase does not register a worker, claim outbox events, mark events delivered, or change outbox dispatch behavior.

## API contract

Staff routes:
- `GET /notifications`: bounded page/pageSize inbox (stable descending createdAt/id ordering), optional unread/category filters.
- `GET /notifications/unread-count`: unread count within current staff branch scope.
- `POST /notifications/:recipientId/read`: idempotently mark one owned recipient row read.
- `POST /notifications/:recipientId/archive`: idempotently archive one owned recipient row.
- `GET /notifications/preferences` and `PUT /notifications/preferences`: IN_APP category preferences for the authenticated user.

Member routes:
- `GET /member/me/notifications`
- `GET /member/me/notifications/unread-count`
- `POST /member/me/notifications/:recipientId/read`
- `POST /member/me/notifications/:recipientId/archive`
- `GET /member/me/notifications/preferences` and `PUT /member/me/notifications/preferences`

All list/count/mutation queries must bind `userId` and audience server-side. Mutations must use `updateMany` with the ownership/audience/branch predicate and return a consistent not-found response for rows outside the caller's scope. Use opaque recipient IDs, bounded page size, stable descending `createdAt,id` ordering, and never return raw metadata without a strict allowlist. Cursor pagination is deferred until the client contract and indexed cursor semantics are finalized.

## Security and correctness gates

- STAFF/MEMBER audience crossover denied.
- Inactive member, disabled user, stale session version, and removed staff assignment denied by the existing guard.
- Branch A recipient invisible to staff scoped only to branch B; OWNER can read both.
- Client-supplied userId/audience/branchId ignored or rejected.
- Duplicate event and concurrent retry produce one notification/recipient set.
- Consumer transaction rollback leaves neither inbox marker nor partial notification rows.
- Read/archive repeated calls are idempotent and cannot mutate another recipient's row.
- Cursor tampering, oversized page size, malformed UUIDs, and unsupported filters rejected.
- Preferences are per-user, IN_APP-only, and default enabled.
- No task-center coupling, audit-feed reuse, PII leakage, provider SDK, push token, FCM, WhatsApp, worker activation, production migration, or Render configuration change.

## Implementation sequence

1. Add notification module/service and strict event-template registry.
2. Add recipient resolution for supported event types, with explicit role/branch matrices.
3. Add transaction-safe fan-out through `processOnce`; keep adapter unregistered.
4. Add staff and member inbox APIs using existing guard decorators and current scope.
5. Add cursor pagination, unread counts, read/archive and preferences.
6. Add unit, integration, and E2E coverage for all security/idempotency gates.
7. Run full CI against the stacked NOT-001A schema branch; review before any merge.
