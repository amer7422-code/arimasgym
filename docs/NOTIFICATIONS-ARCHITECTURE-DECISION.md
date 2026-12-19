# ARIMAS GYM — Notifications Architecture Decision

**Decision:** One shared in-process notification engine with strictly isolated member and staff audiences.
**Status:** Architecture baseline for EVT-002 / NOT-002 integration; implementation remains subject to the slice contracts and CI gates.
**Database baseline:** `main @ a2fc56a773482f8b2c757e0f7edc447b61117c22`.

## 1. Placement

Keep Notifications inside the existing NestJS modular monolith. Do not create a separately deployed microservice. The engine may share templates, event-consumer mechanics, pagination primitives, read-state behavior and operational observability. It must not share audience authorization or recipient resolution.

## 2. Authoritative recipient identity

| Audience | Persisted owner key | Authentication principal | Resolution rule |
|---|---|---|---|
| Member | `Member.id` | Member-authenticated `User.id` when linked | Resolve the member from the authenticated member context; never accept a client-supplied owner ID. |
| Staff | `User.id` | Staff-authenticated `User.id` | Resolve the logged-in staff account; verify active staff assignments, permissions and branch scope for every protected operation. |

The current schema does not define a `Staff` model. It defines `User`, `StaffAssignment`, and `EmployeeProfile`. `StaffAssignment` is a role/branch assignment and may have multiple rows per user, so it is not a recipient identity. `EmployeeProfile.id` is a stable HR identity with an optional unique `userId` link; it can exist without a login and survives account unlinking. It therefore must not be used as the staff notification principal for the current account-based staff application.

## 3. Shared storage without polymorphic-FK ambiguity

If the engine uses one notification table, use explicit nullable recipient columns such as:

- `memberId` → FK to `Member.id`;
- `staffUserId` → FK to `User.id`;
- a CHECK constraint requiring exactly one of those two columns to be non-null;
- optional `recipientType` only as a redundant discriminator constrained to agree with the populated FK column.

This is preferable to an unconstrained `recipientType + recipientId` pair because PostgreSQL cannot express a normal FK from one polymorphic ID column to two unrelated tables. It also avoids inventing `tenantId` for a single-organization operational database.

An optional `branchId` is contextual metadata only. It does not establish ownership or grant visibility. Staff read scope must be checked against current `StaffAssignment` records and the permission model. Organization-wide staff notifications require the appropriate organization-wide permission; branch-originated notifications remain branch-scoped.

## 4. Isolation requirements

- Member list/count/read/read-all operations query only the member recipient FK and derive it from the authenticated member context.
- Staff list/count/read/read-all/preferences query only the staff user FK and derive it from the authenticated staff context.
- Member credentials cannot reach staff notification data; staff credentials cannot reach private member inbox data.
- Event payloads identify the intended audience and recipient under a versioned contract. A consumer must reject malformed or cross-audience payloads rather than guessing the recipient.
- Unique/idempotency constraints include the audience/recipient identity so one audience cannot suppress another audience's event.
- The event Outbox and `ConsumerInbox` are infrastructure for delivery/idempotency. `ConsumerInbox` is not the user-facing notification store.
- No Push, WhatsApp, email, OTP or other external delivery channel is implied by this decision.

## 5. Scope and release gates

This decision establishes the architecture and ownership vocabulary; it does not authorize a staff notification API, staff UI, new event types, external channels, production worker activation, production migrations, merge or deployment. NOT-002 remains member-only unless a separately reviewed staff slice is approved. Production outbox activation remains blocked on the documented operational, retention/legal, monitoring, fault-test and dead-letter runbook gates.

## 6. Required tests before implementation acceptance

1. Member recipient resolution uses `Member.id`, not the linked `User.id`.
2. Staff recipient resolution uses the authenticated staff `User.id`; multiple `StaffAssignment` rows do not create duplicate inbox identities.
3. An unlinked `EmployeeProfile` cannot be targeted as a staff login recipient.
4. Database constraint rejects zero or two populated recipient FK columns.
5. Member and staff endpoints cannot cross-read, cross-count, cross-mark-read or cross-update the other audience.
6. Staff branch visibility is enforced server-side and does not trust notification `branchId` as authorization.
7. Duplicate event delivery is idempotent within the correct audience without suppressing another recipient's notification.
