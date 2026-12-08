# NOT-001A — Notification persistence schema

**Status:** Implemented on an isolated feature branch; awaiting CI and review.  
**Scope:** Database contract only. No consumer, API, UI, provider, or worker is activated.

## Decisions

- Reuse the existing `User` identity for recipient ownership. `NotificationAudience` distinguishes STAFF and MEMBER so future member routes can enforce the member-token audience; this migration does not create a member-facing route or grant access.
- Store immutable localized content snapshots in `notifications`. A source event may produce one row per `notificationType + locale`; this lets Arabic and English recipients receive their own text without mutating shared content.
- Store independent read/archive state in `notification_recipients`, keyed by notification, user, and audience. The combination of unique source-event/type/locale and unique notification/user/audience gives retry-safe fan-out identity.
- Store only IN_APP preferences. FCM and WhatsApp remain absent from the schema and are deferred.
- Keep branch context on both the notification and recipient row. API authorization must intersect the recorded branch context with the actor's current server-derived branch permissions; the stored branch is never an authorization grant.
- Notification content is immutable at the database layer. Read/archive state and preferences are separate mutable records.
- No retention deletion policy is enabled. Foreign keys use RESTRICT to preserve the event/content/recipient chain until a separately approved retention policy exists.

## Migration

`prisma/migrations/20261208170000_not_001a_notification_schema/migration.sql`

Creates:
- `NotificationCategory`, `NotificationSeverity`, `NotificationAudience`, `NotificationChannel` enums.
- `notifications`, `notification_recipients`, and `notification_preferences` tables.
- Unique constraints for event/type/locale, notification/user/audience, and user/channel/category.
- Recipient cursor/read indexes and branch/time indexes.
- Content validation constraints and an immutable-content trigger.

## Explicit non-deliverables

- No notification consumer or allowlist has been registered.
- No outbox dispatcher or background worker is started.
- No API endpoints or frontend notification bell/count are implemented.
- No member inbox endpoints are exposed.
- No provider SDKs, credentials, FCM, WhatsApp, push tokens, delivery receipts, or external delivery rows exist.
- No production database migration has been run; Render and production configuration are untouched.

## Verification gates

- Prisma schema validation and client generation.
- CI build, lint, unit and integration test suites.
- Migration review against the existing SQL-first migration convention.
- Empty-database and current-schema migration checks in CI/test infrastructure before any merge.
- Follow-on NOT-001B must test transactional fan-out, duplicate source event handling, recipient/audience isolation, branch isolation, immutable content, and read/archive idempotency.
