# NOT-001 — Event-to-Notification Eligibility Matrix

**Status:** Analysis proposal only — no recipient rules or channels approved by this document.  
**Source baseline:** PR #154 head `20ff4e4bcd24e7874fe1c77adf81fd20482c824c`; `docs/EVENT-CATALOG.md` and the transactional producer calls in `src/**`.  
**Purpose:** Separate an existing domain event from a future notification decision. An outbox event is not itself a user notification.

## 1. Verified implementation facts

- The event catalog lists transactional producers, and the corresponding domain services call `OutboxService.append(tx, ...)` within their owning transaction.
- The event payloads are designed around stable identifiers and minimal state. Recipient resolution must load current authorized context; do not infer a recipient from a role snapshot, client-supplied branch, or event payload alone.
- EVT-002 has persistence, claim/lease, retry and inbox primitives, but no production notification consumer, delivery adapter, or active external publisher.
- NOT-001 currently defines architecture and proposed contracts only. No notification inbox, device registration, preferences, consent storage, templates, or provider integration is implemented.

## 2. Classification rules for this matrix

- **Member candidate:** an event identifies a member or subscription/payment/invoice associated with a member. This only makes member notification worth evaluating; it does not authorize sending.
- **Staff candidate:** an event may require an operational staff workflow. The recipient role, branch scope and permission must be resolved server-side at delivery time.
- **Projection / analytics:** the event is useful for updating a catalogue, reporting, cache or operational projection; it should not automatically create a notification.
- **No default channel:** every row has no approved In-App, Push or WhatsApp channel. Channel selection, urgency, consent and fallback remain explicit product decisions.
- **Do not notify on every event:** high-volume or internal state events (especially access decisions and allocation bookkeeping) must not become noisy user messages by default.

## 3. Event eligibility matrix

| Existing event type | Source domain | Potential audience to evaluate | Initial disposition |
|---|---|---|---|
| `identity.staff.created` | Identity / Organization | Authorized owner/admin staff | Staff workflow candidate; resolve recipients and permissions |
| `identity.staff.assignments_changed` | Identity / Organization | Affected staff member; authorized admin | Security-sensitive account update candidate; no role/branch claims from payload |
| `identity.staff.profile_updated` | Identity / Organization | HR/admin projection | Projection first; notify only for a defined material field |
| `organization.branch.created` | Organization | Owner/admin | Directory/config projection; no default notification |
| `organization.branch.updated` | Organization | Authorized branch/organization administrators | Configuration projection; classify changed fields before any alert |
| `organization.branch.hours_updated` | Organization | Staff assigned to the affected branch | Operational announcement candidate; resolve active assignments at send time |
| `organization.branch.closure_created` | Organization | Staff assigned to the affected branch; possibly affected members | Operational announcement candidate; member eligibility and schedule policy need approval |
| `organization.branch.closure_deleted` | Organization | Staff assigned to the affected branch; possibly affected members | Operational announcement candidate; member eligibility and schedule policy need approval |
| `member.created` | Members | Member only if a valid member delivery identity exists; authorized staff workflow | Welcome message is a proposal, not an automatic default; member may have no linked User |
| `member.updated` | Members | Authorized staff projection | Projection first; never send generic profile-change messages |
| `member.transferred` | Members | Member; authorized staff of source/destination branches | Potentially material member notice; current member contact/link and destination scope must be validated |
| `crm.lead.created` | CRM | Staff with CRM access in the lead's branch | CRM work queue/projection; no message until assignment/escalation rules exist |
| `crm.lead.updated` | CRM | Staff with CRM access in the lead's branch | Projection first; avoid notifying on every edit |
| `crm.lead.follow_up_recorded` | CRM | Assigned CRM staff | Task/reminder candidate only when a due-time/assignment rule is defined |
| `crm.lead.converted` | CRM | Authorized CRM staff | CRM projection/reporting; no default message |
| `membership.plan.created` | Membership | Member app catalogue projection | Catalogue update, not a broadcast notification |
| `membership.plan.updated` | Membership | Member app catalogue projection | Catalogue update; only separately approved material changes may notify |
| `membership.plan.branch_price_set` | Membership | Member app catalogue projection; authorized branch staff | Price projection; no automatic WhatsApp/Push |
| `membership.plan.branch_price_removed` | Membership | Member app catalogue projection; authorized branch staff | Price projection; no automatic notification |
| `membership.subscription.sold` | Membership | The subscription's member; authorized staff receipt workflow | Strong transactional member-notice candidate after committed sale |
| `membership.subscription.frozen` | Membership | The subscription's member; authorized staff | Material status notice candidate after committed transition |
| `membership.subscription.unfrozen` | Membership | The subscription's member; authorized staff | Material status notice candidate after committed transition |
| `membership.subscription.cancelled` | Membership | The subscription's member; authorized staff | Material status notice candidate after committed transition |
| `finance.payment.collected` | Finance | The payment's member; authorized finance staff | Receipt candidate only after committed payment; eventId-based deduplication required |
| `finance.payment.refunded` | Finance | The affected member; authorized finance staff | Refund confirmation candidate only after committed refund; eventId-based deduplication required |
| `finance.payment.allocation_created` | Finance | Finance projection; possibly member statement | Projection/statement update first; not a second payment receipt |
| `finance.payment.allocation_reversed` | Finance | Finance projection; possibly member statement | Projection/statement update first; distinguish from refund |
| `finance.payment.allocation_released` | Finance | Finance projection; possibly member statement | Projection/statement update first; distinguish from cash movement |
| `finance.invoice.issued` | Finance | Invoice's member; authorized finance staff | Invoice availability/delivery candidate after commit; no assumption that WhatsApp is allowed |
| `finance.credit_note.issued` | Finance | Affected member; authorized finance staff | Credit-note availability candidate after commit; not proof of refund |
| `finance.cash_session.closed` | Finance | Authorized managers/accountants for the session branch | Operational reconciliation alert candidate; amount visibility is permission-gated |
| `operations.access_decision.recorded` | Access / Attendance | Operational analytics; possibly member only under a separately approved policy | Analytics/projection by default; never use notification delivery to grant or deny access |
| `operations.members.imported` | Imports | Authorized importing/branch staff | Import completion summary candidate; restrict financial and personal details by permission |

## 4. Channel policy — unresolved

| Channel | Permitted purpose to evaluate | Required gate before implementation |
|---|---|---|
| In-App / System | Persistent staff tasks, approvals, operational notices and member account notices | Recipient ownership, authorization, inbox retention/read/archive rules, unread semantics |
| Push | Time-sensitive notice to a registered staff/member app device | Explicit device registration, OS permission, audience binding, token revocation, per-device delivery state |
| WhatsApp | Explicitly approved transactional message or consented member communication | Verified provider, approved templates, phone ownership/format, auditable purpose-specific consent, cost controls and idempotency |

No channel is enabled by this matrix. Do not silently fall back from one channel to another. Marketing consent is separate from transactional communication; OS push permission is separate from app preferences.

## 5. Mandatory recipient and safety rules

1. Resolve member ownership using the current member record. A member may exist without a linked `User`; do not make a user account a prerequisite for member inbox ownership.
2. Resolve staff recipients from current database assignments, roles, permissions and branch scope. Do not trust event actor roles or client-supplied branch IDs as recipient authorization.
3. ARIMAS is one organization with multiple branches. Do not introduce `tenantId` or tenant-based routing.
4. Payment/invoice/subscription messages are downstream side effects only. They must never post ledger entries, mutate a financial state, activate a subscription or grant access.
5. Use the immutable event ID as the delivery idempotency key; distinguish one business event from multiple channel attempts.
6. Never place OTPs, credentials, access tokens, raw payment credentials or unnecessary PII in event payloads, inbox content, logs or provider metadata. OTP requires a separate short-lived, rate-limited path.
7. A provider timeout is an unknown delivery outcome, not proof of failure. Retry only through an idempotent adapter; do not send duplicate receipts because an allocation event also occurred.
8. Keep notification status separate from business status. A failed WhatsApp message does not reverse a payment or subscription.

## 6. Decisions required before building consumers

- Approve the first notification use cases and their exact recipients.
- Decide which member notices are In-App only, Push eligible, or WhatsApp eligible.
- Define transactional WhatsApp consent and any legally required proof/retention; marketing remains disabled until separately approved.
- Decide whether branch hours/closures are staff-only or member-facing and how affected members are identified.
- Define staff escalation/assignment rules for CRM and finance alerts.
- Approve inbox retention, unread/read/archive behavior, priority, quiet hours and deduplication scope.
- Select provider(s) only after delivery, privacy, cost, regional availability and operational support review.
- Approve health/readiness, metrics, alerts, dead-letter operations and runbook for the supervised worker.

## 7. Explicit non-goals

This document does not create notification records, API routes, permissions, templates, provider accounts, queues, consumers, device tokens, consent records, or UI. It does not authorize sending messages or activating the outbox worker. Implementation remains blocked until the relevant owner decisions and EVT-002 operational gates are approved.
