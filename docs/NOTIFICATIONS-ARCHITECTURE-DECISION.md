# ARIMAS GYM — Notifications Architecture Decision

**Decision:** One Notifications domain/module with separate audience adapters and audience-owned persistence.
**Status:** Architecture baseline for EVT-002 / NOT-002 integration; implementation remains subject to the slice contracts and CI gates.
**Database baseline:** `main @ a2fc56a773482f8b2c757e0f7edc447b61117c22`.

## 1. Placement

Keep Notifications inside the existing NestJS modular monolith and extend the existing `NotificationsModule`; do not create a separately deployed microservice or a duplicate notification module. Share only domain-neutral infrastructure where it is genuinely common (event registration/observability and carefully factored utilities). Keep member and staff APIs, recipient resolution, query scopes, read state and persistence separate because the existing staff notification center is computed from live source data while NOT-002 is a durable member inbox.

## 2. Authoritative recipient identity

| Audience | Persisted owner key | Authentication principal | Resolution rule |
|---|---|---|---|
| Member | `Member.id` | Member-authenticated `User.id` when linked | Resolve the member from the authenticated member context; never accept a client-supplied owner ID. |
| Staff | `User.id` | Staff-authenticated `User.id` | Resolve the logged-in staff account; verify active staff assignments, permissions and branch scope for every protected operation. |

The current schema does not define a `Staff` model. It defines `User`, `StaffAssignment`, and `EmployeeProfile`. `StaffAssignment` is a role/branch assignment and may have multiple rows per user, so it is not a recipient identity. `EmployeeProfile.id` is a stable HR identity with an optional unique `userId` link; it can exist without a login and survives account unlinking. It therefore must not be used as the staff notification principal for the current account-based staff application.

## 3. Separate audience persistence; no generic polymorphic recipient table

The current mainline already has a staff notification center:
- staff alerts are computed from live feature sources by `NotificationsService`;
- staff read receipts and preferences are keyed by `User.id` in `StaffNotificationRead` and `StaffNotificationPreference`;
- visibility is derived from staff permissions and branch scope at read time.

NOT-002 adds a different, durable member inbox:
- `MemberNotification.memberId` is an FK to `Member.id`;
- `sourceEventId` is a scalar event identity, deliberately not an FK to `OutboxEvent`;
- member read state is stored on the member notification row;
- the existing staff live-alert model and staff read/preference tables are not reused for member notifications.

Therefore do **not** introduce a single `recipientType + recipientId` table or an XOR-FK polymorphic table in this slice. Those patterns add needless cross-audience complexity and do not match the two existing lifecycle models. A shared Notifications domain/module is appropriate; distinct audience-specific stores and service adapters are safer and preserve current behavior.

The staff recipient key remains `User.id`, not `StaffAssignment.id` or `EmployeeProfile.id`. Staff permissions and branch scope are evaluated from current assignments on each staff alert query. Do not add `tenantId`: this operational database represents one organization with multiple branches. A branch context is not an authorization grant.

## 4. Isolation requirements

- Member list/count/read/read-all operations query only the member recipient FK and derive it from the authenticated member context.
- Staff list/count/read/read-all/preferences query only the staff user FK and derive it from the authenticated staff context.
- Member credentials cannot reach staff notification data; staff credentials cannot reach private member inbox data.
- Event payloads identify the intended audience and recipient under a versioned contract. A consumer must reject malformed or cross-audience payloads rather than guessing the recipient.
- Unique/idempotency constraints include the audience/recipient identity so one audience cannot suppress another audience's event.
- The event Outbox and `ConsumerInbox` are infrastructure for delivery/idempotency. `ConsumerInbox` is not the user-facing notification store.
- Additional consumers such as NOT-002 have their own `outbox_consumer_deliveries` rows, leases, attempts, retry schedule and dead-letter state. They do not depend on the global `OutboxEvent.status` and cannot be acknowledged or suppressed by a primary handler.
- The dedicated opt-in Outbox worker dispatches additional consumers only; it never re-runs primary handlers. The existing WhatsApp poller keeps its primary-handler-only behavior, so enabling a WhatsApp automation does not activate Member notifications and the dedicated worker cannot duplicate WhatsApp work.
- `ConsumerInbox` remains the atomic idempotency marker for consumer database effects. If the consumer commits its inbox effect but crashes before acknowledging its delivery row, the next claim pass reconciles the inbox marker to `DELIVERED`.
- Consumer ordering is maintained per consumer and aggregate: a later subscribed event waits until earlier subscribed events for that aggregate have a `ConsumerInbox` outcome. The dedicated worker remains disabled until the separate production gates and approval are satisfied.
- No Push, WhatsApp, email, OTP or other external delivery channel is implied by this decision.

## 5. Scope and release gates

This decision establishes the architecture and ownership vocabulary; it does not add new staff alert behavior or change the existing staff center. NOT-002 remains member-only. Do not expand staff events/APIs/UI or external channels in this slice. Production worker activation, production migrations, merge and deployment remain separately gated. Production outbox activation remains blocked on the documented operational, retention/legal, monitoring, fault-test and dead-letter runbook gates.

## 6. Required tests before implementation acceptance

1. Member recipient resolution uses `Member.id`, not the linked `User.id`.
2. Staff recipient resolution uses the authenticated staff `User.id`; multiple `StaffAssignment` rows do not create duplicate inbox identities.
3. An unlinked `EmployeeProfile` cannot be targeted as a staff login recipient.
4. Member notifications retain a real FK to `Member.id`; staff read receipts/preferences remain FK-owned by `User.id` as currently implemented.
5. Member and staff endpoints cannot cross-read, cross-count, cross-mark-read or cross-update the other audience.
6. Staff branch visibility is enforced server-side and does not trust notification `branchId` as authorization.
7. Duplicate event delivery is idempotent within the correct audience without suppressing another recipient's notification.
8. A primary handler may mark the global event `DELIVERED` before NOT-002 claims it; the member consumer must still receive it exactly once.
9. A member-consumer failure retries independently without resetting or repeating the primary WhatsApp delivery.
10. A committed `ConsumerInbox` row reconciles an interrupted consumer acknowledgement without repeating its database side effect.
