# NOT-002 — First In-App Notification Vertical Slice

**Status:** Design proposal pending explicit product/privacy approval; not yet implementation-ready. This document does not authorize schema, API, UI, worker activation or external delivery.
**Depends on:** EVT-001 event contracts; EVT-002 dispatcher, consumer idempotency and production-operational gates; companion NOT-001 proposals in PR #154 (currently a sibling review branch, not included in this PR base).
**Proposed first use case:** one member-owned in-app notice after `membership.subscription.sold` commits successfully.
**Scope:** In-App only. Push, WhatsApp, email, OTP and staff notifications are explicitly out of scope.

## 1. Why this is the first slice

`membership.subscription.sold` is already emitted transactionally by the subscription sale flow after the source business transaction succeeds. The event payload carries subscription, member and branch identifiers plus an `invoiceId` field; that field is null for zero-price sales and must not be treated as proof that an invoice exists. The eligibility analysis already classifies it as a strong member-notice candidate.

This is a narrower and safer first consumer than a generic event-to-message router:
- one existing event type;
- one recipient class (the member identified by the event);
- one channel (durable in-app inbox);
- no provider credentials, phone delivery, device tokens or consent inference;
- no finance, subscription, access or ledger mutation;
- no new scheduling or campaign behavior.

This is a proposed pilot choice, not a claim that the event is already consumed or that the owner has approved the notice.

## 2. Trigger and source-of-truth contract

- Subscribe only to `membership.subscription.sold`, schema version 1.
- The source subscription-sale transaction remains authoritative. The event is written to the outbox in that same transaction; rollback means there is no event and no notification.
- Treat the event as a signal that the subscription sale committed, not as an independent financial receipt or proof that an external payment method settled.
- Verified source behavior: the event is appended for both zero-price and positive-price subscription sales. For a zero-price sale, the source flow skips ledger posting and invoice issuance, so `invoiceId` is null; the event name and its `amount` / `currency` fields must never be presented as proof of payment, a posted receipt or an issued invoice.
- The source event payload currently contains `subscriptionId`, `memberId`, `branchId`, `invoiceId`, `amount` and `currency`. The first notification projection must not copy the source payload into the inbox row or client DTO; no source identifier is included in user-visible content parameters in this first slice.
- Validate the envelope and required identifiers before processing. Unsupported schema versions follow the existing dead-letter path; malformed or missing identifiers must not be guessed or recovered from client input.
- Do not subscribe to `finance.payment.collected` for this pilot. That event may be evaluated later for a distinct receipt use case, but it must not create a duplicate subscription notice.
- Do not subscribe to freeze, unfreeze, cancel, allocation, invoice, access-decision, import or audit events in this first slice.

## 3. Recipient resolution and ownership

**Proposed recipient:** exactly the `memberId` carried by the validated source event, resolved against the current Member record.

- Persist ownership by `Member.id`, never by phone number or nullable `Member.userId`.
- A member may not yet have a linked User. The inbox record can still be owned by that Member and become readable after the member completes the existing account-linking/OTP flow.
- Do not send a second notice when the member later links an account.
- Do not fan out to all staff, branch managers, receptionists, accountants or trainers.
- Do not infer recipients from `actorRoles`, staff assignments, event actor, branch membership or client-supplied IDs.
- Re-read current member state when resolving recipient eligibility. A missing/deleted/ineligible member must be handled as a classified non-retryable or review outcome according to the final deletion policy; never redirect the notice to another member.
- Branch ID is source context only. It does not authorize the recipient and must not be used as an alternate recipient lookup.

## 4. In-app record content

Proposed minimal record fields for this pilot:
- immutable notification ID;
- `memberId` owner (required);
- immutable source `eventId` UUID scalar (required); it is not an owning FK to `OutboxEvent`, so outbox pruning cannot cascade-delete the inbox row;
- allow-listed category `MEMBERSHIP`;
- content key `membership.subscription.sold`;
- no source identifier in user-visible content parameters for this first slice; add a constrained `subscriptionId` reference only if source navigation is separately approved;
- optional `branchId` as origin context;
- server-generated `createdAt`;
- nullable server-generated `readAt`.

`archivedAt` is deliberately excluded from the first-slice record/API because archive is deferred; any later archive capability requires a separate reviewed change.

Content rules:
- Do not copy amount, currency, payment method, invoice totals, member name, phone, or other personal data into the notification payload.
- Do not persist rendered HTML or arbitrary client-provided text. The client renders a localized message from an allow-listed content key and safe parameters.
- The message may say that a subscription was successfully registered/activated only if the source domain contract confirms that exact state. Otherwise use neutral wording such as “Your subscription was recorded”.
- A source reference is navigation metadata only. Opening it must re-authorize access to the current subscription through the member API; notification ownership is not permission to read arbitrary source records.
- Do not include sensitive membership details in push/lock-screen previews; push is not part of this slice.

## 5. Idempotency, ordering and failure behavior

Use two layers of duplicate protection:
1. Existing `ConsumerInbox.processOnce(consumerName, eventId)` must wrap the inbox insert in the same database transaction.
2. Add a database uniqueness invariant for the event-derived member notification, proposed as `(memberId, sourceEventId, category)`, to protect against accidental duplicate creation by future code paths.

The handler must:
- use a stable consumer name and immutable event ID;
- validate schema version and event type;
- insert the notification and mark the consumer inbox record in one transaction;
- perform no network/provider call;
- acknowledge the outbox event only after the database transaction commits;
- be safe under retry, worker restart, event replay and concurrent delivery;
- never mark the source business event or subscription as changed because notification persistence failed.

Transient database errors retry through existing EVT-002 behavior. Permanent contract/ownership failures must be classified and dead-lettered or otherwise surfaced for operator review; do not silently acknowledge malformed events. A duplicate event is a successful no-op after the existing inbox deduplication check.

## 6. Proposed member API and UI boundary

The first API surface should be MEMBER-audience only:
- `GET /member/notifications?cursor=...&limit=...`
- `GET /member/notifications/unread-count`
- `PATCH /member/notifications/:id/read`
- `PATCH /member/notifications/read-all`

Authorization:
- Derive `memberId` only from the validated MEMBER token and `@CurrentMemberId()`.
- Every query and mutation is scoped to that member ID in the database operation itself.
- Ignore client-supplied memberId, userId, branchId and audience.
- Staff tokens cannot call member notification routes; a member cannot read or mutate another member's notification by guessing IDs.
- Use stable cursor pagination ordered by `(createdAt DESC, id DESC)`, bounded page size, and server-generated read timestamps.
- Repeated read operations are safe and do not mutate subscription, invoice, payment, access or audit source records.
- No client create endpoint, delete endpoint, bulk send endpoint, arbitrary content endpoint or dead-letter replay endpoint.

UI-15 remains blocked until these real APIs exist and pass isolation tests. Do not add mock rows, placeholder unread counts, or derive notifications from AuditLog.

## 7. Explicit channel separation

| Channel | First-slice behavior |
|---|---|
| In-App / System | One durable Member-owned inbox record; this is the only channel proposed |
| Push | Not registered, queued, attempted or implied |
| WhatsApp | Not registered, queued, attempted or implied |
| OTP | Remains in its separate authentication flow |
| Staff operational alerts | Not part of this use case |

No fallback is allowed. An in-app record does not imply push or WhatsApp consent, device availability or delivery.

## 8. Data lifecycle and approved privacy baseline

The owner approves the durable-by-default behavior above. The following remain release gates rather than unresolved product preferences:

### Recommended first-release defaults for owner review (not yet approved)

To keep the first slice narrow and avoid implying financial or access outcomes, the recommended decisions are:

- **Category mutability:** treat this as a transactional service notice, not marketing. Do not offer a category opt-out toggle in the first slice; keep channel/marketing preferences separate. This recommendation does not remove any applicable legal rights or replace jurisdiction-specific review.
- **Read-all:** allow it as a repeat-safe convenience that updates only `readAt` for the authenticated member's own records.
- **Archive:** defer it from the first slice. The proposed first-slice API does not need an archive endpoint; retaining one unambiguous durable inbox state reduces lifecycle complexity.
- **Wording:** use neutral wording equivalent to “Your subscription was recorded” / “تم تسجيل اشتراكك” unless the authoritative subscription contract proves a stronger state. Never imply payment settlement, invoice issuance or access activation.
- **Source navigation:** defer a clickable subscription link until the member-facing subscription read endpoint and its authorization behavior are verified. Do not include `subscriptionId` in notification content parameters; if a future implementation needs a source reference, approve it separately and re-authorize every source read.
- **Audience:** create the Member-owned record for every eligible committed sale, including members not yet linked to a User. Only an authenticated linked MEMBER account can read it; linking later reveals the same Member-owned record and must not generate a second notice.
- **Retention:** do not choose a fixed duration in this proposal. Approve a category-specific period and rights-request workflow before production, with separate schedules for operational data classes as required by NOT-001.

These are engineering/product recommendations for an explicit owner decision, not silently adopted policy. They do not authorize implementation.

Before schema/API implementation, also approve:
- whether this subscription notice is mandatory in-app or user-mutable;
- read-all behavior for the first slice; archive remains deferred and is not part of the first-slice schema or API;
- the purpose-based retention period for this category, handling of valid erasure/withdrawal requests, member deletion/anonymization and any lawful retention exception;
- the exact localized message wording and whether the subscription state supports “activated”;
- whether a source subscription link is shown, and which member API provides its authorization;
- the first release audience (all members or only members with an authenticated linked account; the proposed Member-owned persistence supports both, but read access requires the existing linked MEMBER account).

**Owner decision — durable by default, purpose-limited by law:** reading, archiving or unlinking an account must never itself delete a notification or erase its history. This is not a promise to retain personal data forever. Each notification category must have a documented purpose and retention period approved before production implementation. At the end of that period, or on a valid data-subject erasure/withdrawal request where no overriding lawful retention basis applies, personal data must be deleted or irreversibly anonymized. Any exception must identify its lawful basis, scope and duration and be auditable. Keep payloads minimal; do not retain source details merely for convenience. Account unlinking alone does not delete or reassign Member-owned notification history.

For processing within or otherwise subject to Egyptian law, assess Law No. 151 of 2020 and its Executive Regulations issued by Decree No. 816 of 2025, including purpose-specific retention, data-subject rights, controller/processor requirements and cross-border processing/transfer requirements. This is a privacy-by-design baseline, not a legal-compliance certification. Applicable jurisdictions must be confirmed by counsel for the operating entity, data subjects, hosting and processing locations before production processing.

Where a specific legal obligation requires retaining data after the original purpose ends, retain only the minimum legally required material in a restricted form that does not identify the data subject where the law requires this, record the exception in a secured retention register, and erase it when that legal basis ends.

Implementation consequences:
- Reading a notification changes only `readAt`; it must not delete the row or clear its source/idempotency identity.
- Archive is not implemented in this slice. If introduced later by a separately approved change, it may change only an archive timestamp; archived rows must remain retained and must not be treated as deleted.
- Do not add `expiresAt` or TTL cleanup to this first slice. Read/archive/unlink must not trigger deletion. Before production, approve a purpose-based retention schedule and an auditable workflow for valid erasure/withdrawal requests and lawful exceptions. Member deletion must not cause a blind cascade: delete or irreversibly anonymize personal data when required, or retain only the minimum data supported by a documented lawful basis and duration.
- Removing or relinking `Member.userId` must leave all Member-owned notification rows attached to the same `Member.id`.

## 9. Acceptance tests required before implementation is accepted

1. A rolled-back subscription sale produces no outbox event and no notification.
2. A committed sale produces exactly one Member-owned in-app notification.
3. Reprocessing, replaying or concurrently dispatching the same event does not create duplicates.
4. A member with no linked User retains the Member-owned record; after account linking, the same record is visible through MEMBER auth.
5. Member A cannot list, count, read or mutate Member B's notification, including guessed IDs and cursor manipulation.
6. STAFF audience cannot call member notification routes; MEMBER audience cannot call staff routes.
7. Event actor, actorRoles, branchId and client-provided IDs cannot redirect or widen recipient scope.
8. `finance.payment.collected` and `membership.subscription.sold` do not create two notices for the same pilot use case.
9. Notification persistence failure does not roll back or mutate the already committed subscription/ledger state; the outbox retries safely.
10. Read/read-all are repeat-safe, update only notification read state, and leave the durable inbox row intact.
11. Archive is absent from the first-slice schema and API; any later archive implementation must update only archive state and must never delete the notification or its deduplication identity.
12. Account unlink/relink does not delete, reassign or duplicate Member-owned notification history.
13. Read/archive/unlink never delete the record. No indefinite retention promise is made: production requires an approved purpose-based retention schedule and a controlled, auditable deletion/anonymization process for valid rights requests and lawful exceptions.
14. DTOs, logs and content parameters contain no phone, email, OTP, token, payment credentials or unnecessary personal data.
15. Unsupported schema version and invalid recipient references are observable and do not silently disappear.
16. Cursor pagination remains stable with concurrent inserts and never returns another member's rows.
17. No push, WhatsApp, provider or staff notification attempt is created by this handler.

## 10. EVT-002 production gate remains separate

A green unit/E2E suite does not approve worker production activation. Before enabling the consumer in a production worker process, retain the EVT-002 gates:
- independent process supervision and restart policy;
- independently observable monitoring/alerts (PostgreSQL heartbeat alone is not independent);
- PostgreSQL/process/lease fault tests;
- measured handler timeout shorter than lease or tested lease renewal;
- dead-letter inspection/replay runbook, ownership and alert destination;
- purpose-based retention schedule by data class, rollback and explicit activation approval.

The in-app database consumer may be developed and tested without enabling the worker service. No Render worker service or `OUTBOX_WORKER_ENABLED=true` production setting is authorized here.

## 11. Explicit non-goals

- No Push, WhatsApp, email, OTP or marketing delivery.
- No provider selection, device registration, channel preferences or consent model implementation.
- No staff inbox, tasks center, scheduled reminders or campaigns.
- No finance ledger, invoice, subscription or access mutation.
- No generic event-to-notification router.
- No notification UI, unread badge, API, Prisma model, migration or worker activation in this proposal.

**Dependency note:** PR #154 (NOT-001) is a separate sibling proposal based on the EVT-002 foundation. This document does not copy or silently integrate its files; the NOT-001 architecture/data contract must be reviewed alongside this proposal before implementation.

**Disposition:** a narrow first-slice recommendation for owner review. After the product decisions in section 8 are approved, implement the Member-owned in-app persistence/API and consumer in a separate reviewed change set; keep UI-15 and external channels blocked until their own acceptance gates pass.

## 12. Owner approval record — 2026-12-09

The owner explicitly approves the following six product decisions for this first member In-App slice:

1. **Category mutability:** this transactional service notice is not marketing and has no user mute toggle in the first slice. This does not waive applicable statutory rights or future legally required controls.
2. **Read-all:** provide a repeat-safe read-all operation scoped exclusively to the authenticated member; it changes only `readAt`.
3. **Archive:** defer archive from this first slice. Do not add `archivedAt` or an archive endpoint to its schema/API.
4. **Wording:** use the neutral localized meaning “Your subscription was recorded” / “تم تسجيل اشتراكك”. Do not imply payment settlement, invoice issuance or access activation.
5. **Source navigation:** no clickable subscription link and no `subscriptionId` in user-visible content parameters in this first slice. Reconsider only after the member subscription read API and authorization are verified and separately approved.
6. **Audience:** create one Member-owned notification for every eligible committed `membership.subscription.sold` event, including a member not yet linked to a User. Only the authenticated linked MEMBER account can read it; later linking reveals the same record and must not create another notice.

The owner also approves the NOT-002 first-slice event, recipient, content-minimization, idempotency, API-security and acceptance-test contracts, subject to the companion NOT-001 baseline.

**Still explicitly not approved / mandatory gates:**
- No fixed retention duration has been selected. Before production, approve a purpose-based retention schedule for each data class and the category-specific period, plus an auditable erasure/anonymization and lawful-exception workflow.
- Applicable jurisdictions, controller/processor roles and cross-border processing must be confirmed with counsel before production processing.
- EVT-002 independent supervision, monitoring/alerts, fault testing, handler timeout/lease safety, dead-letter runbook and explicit production activation remain separate gates.
- This approval does not authorize Push, WhatsApp, email, staff notifications, a provider, a Render worker, production secrets/settings, or production activation.

**Disposition:** NOT-002 is approved to proceed into a separate, bounded implementation PR for the Member-owned in-app persistence/API and its event consumer, with UI-15 still blocked until the real API and authorization tests pass. Production activation remains prohibited until all applicable retention, legal and EVT-002 gates are closed.