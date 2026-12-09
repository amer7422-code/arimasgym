# NOT-001 — Notification Channels, Preferences and Delivery Boundaries

**Status:** Architecture baseline approved for implementation planning; no notification runtime or provider is enabled. Broader channel use cases and external delivery remain separately gated.  
**Depends on:** EVT-001 event contracts; EVT-002 dispatcher/consumer operational gates; explicit product, privacy and provider decisions.  
**Scope:** One ARIMAS organization with multiple branches. This is not a multi-tenant design.

## 1. Product decision: three distinct channels

ARIMAS must model these as separate delivery channels with separate persistence, preferences, operational guarantees and failure handling. A channel failure must not block a business transaction or another channel.

| Channel | Where it appears | Primary audience | Intended use | Delivery dependency |
|---|---|---|---|---|
| In-app / system | Authenticated web dashboard or an open app inbox/bell | Staff and members | Operational updates, approvals, assigned work notifications and user-visible history | ARIMAS API/database; no OS push permission |
| Push | OS notification tray/lock screen, including while app is backgrounded | Members and staff with the relevant app installed | Time-sensitive reminders and daily engagement | Device token, app registration, OS permission, FCM/APNs adapter |
| WhatsApp | WhatsApp conversation for the opted-in phone number | Primarily members; selected staff only after an explicit use case | Direct transactional messages such as OTP or payment receipt/confirmation; carefully governed campaigns only if later approved | Official provider, approved templates where required, opt-in, provider delivery status and country-specific cost |

The in-app inbox is not the audit log. AuditLog remains an immutable accountability record; it must not be repurposed as a notification feed or task list.

## 2. Channel independence and failure isolation

- Persist a notification intent independently from each delivery attempt. A single business event may create an in-app record and zero or more external delivery attempts according to recipient eligibility and preferences.
- External delivery is asynchronous and must never be awaited inside the source business transaction.
- A WhatsApp outage, invalid push token or provider rate limit must not delay member registration, payment posting, access decisions, subscription changes or the in-app inbox.
- A channel being disabled, unavailable or opted out must not silently fall back to another external channel. Any fallback policy must be explicit, consent-safe and separately approved.
- Distinguish business state, notification state and provider state. queued, sent, delivered, read, failed or provider-specific receipts are not proof that a payment was posted, a subscription activated or access granted.
- Use bounded retries, timeouts, dead-letter handling and operator-visible metrics for asynchronous channels. Do not retry permanent errors indefinitely.

## 3. Identity, audience and branch isolation

ARIMAS is one organization with multiple branches. Do not add tenantId, SaaS tenants or tenant-level billing concepts.

Every notification and delivery target must be authorized against the actual recipient identity and app audience:
- recipient principal: userId for staff or memberId for members;
- audience/app type: staff app or member app (and web/in-app surface where applicable);
- optional branchId as business context/source scope, not as a substitute for authorization;
- notification category and source event/reference;
- locale preference where available.

For push registrations, persist the opaque device token with its principal, app type, platform, permission/registration status, timestamps and revocation state. A device token is a delivery address, not an authorization credential. Never trust a client-supplied role or branch assignment. Resolve current staff role, branch assignments, member identity and visibility from server-side records at send/read time. Revoke or invalidate tokens on logout/account disable, token rotation, app change or provider invalid-token response as appropriate.

A staff device must not receive member-only content; a member device must not receive staff operational content. Branch-specific content must be filtered using current server-side branch scope, including at inbox read time. Do not expose sensitive member, payment or staff data in lock-screen previews; use minimal text and require authenticated navigation for details.

## 4. Preference and consent model

Preferences are channel-specific and category-specific. A single global notificationsEnabled flag is insufficient.

Proposed preference dimensions:
- recipient principal and audience;
- channel (IN_APP, PUSH, WHATSAPP);
- category (for example SECURITY, ACCOUNT, MEMBERSHIP, PAYMENT_RECEIPT, SCHEDULE, CLASS_REMINDER, PROMOTION, STAFF_WORKFLOW);
- enabled/muted state;
- consent state and evidence where the channel or message type requires opt-in;
- update timestamp and source (user settings, OS permission refresh, provider opt-out webhook, authorized staff action).

Policy boundaries:
- In-app records are created for authorized operational events by default only after the product defines which categories are mandatory versus user-mutable. Muting an in-app category must not erase its history or alter the underlying business event.
- Push requires app/device registration and OS permission. Keep the user's app-level category preferences separate from the operating-system permission state. If permission is denied or token invalid, record the channel as unavailable; do not pretend it was delivered.
- WhatsApp requires explicit, auditable opt-in for the intended message category/use case and a valid destination. Record consent source/time and honor opt-out promptly. Marketing consent must be separate from transactional/service messages; do not infer consent from having a phone number or from accepting gym membership.
- Provider-approved templates and applicable country/provider rules must be respected. Do not treat a template approval as user consent.
- Staff administrative or security alerts need a separately approved policy; do not send all operational alerts to WhatsApp by default.
- Preference changes affect future sends. Any legally required withdrawal/opt-out behavior takes precedence and must be applied to pending sends according to the approved policy.

The owner approves durable-by-default behavior: reading, archiving or unlinking an account must not itself delete a notification or erase its history. This is not indefinite retention. Each category requires a documented purpose-based retention period before production. At the end of that period, or on a valid erasure/withdrawal request where no overriding lawful retention basis applies, personal data must be deleted or irreversibly anonymized. Any exception must have a documented lawful basis, scope and duration and be auditable. Member deletion must not trigger a blind cascade; apply the approved delete/anonymize/lawfully-retain lifecycle. Outbox cleanup must not cascade-delete inbox records; source-event references are non-owning and safely nullable/non-cascading. Minimize payloads and retain no unnecessary source data.

For processing within or otherwise subject to Egyptian law, assess Law No. 151 of 2020 and its Executive Regulations issued by Decree No. 816 of 2025, including purpose-specific retention, data-subject rights, controller/processor obligations and cross-border processing/transfer requirements. This is a privacy-by-design baseline, not a legal-compliance certification. Confirm applicable jurisdictions with counsel before production processing.

Where a specific legal obligation requires retaining data after the original purpose ends, retain only the minimum legally required material in a restricted form that does not identify the data subject where the law requires this, record the exception in a secured retention register, and erase it when that legal basis ends.

## 5. Message classes and priority

Separate business urgency from channel priority:
- **Critical authentication (OTP):** dedicated short-lived authentication flow with strict rate limits, anti-enumeration behavior, expiry and secret redaction. Keep it isolated from the general notification inbox and bulk dispatcher so marketing or reminder backlogs cannot delay login. WhatsApp may be a provider adapter only after provider and consent/security review. Never log OTP values or include them in general event payloads.
- **Transactional receipt/confirmation:** derive only from a committed finance event; include a stable business reference and safe summary. External retries must be idempotent using the immutable source event ID (or a stable message key derived from it). A message is informational and never a payment receipt ledger, payment authorization or proof of settlement.
- **Operational reminders:** membership expiry, class/session reminders and staff workflow notices. Schedule through an approved scheduler and apply per-category preferences, quiet hours and deduplication policy.
- **Marketing/promotional:** disabled until explicit campaign, consent, unsubscribe, frequency-cap and compliance decisions are approved. Never mix promotional content into transactional templates.

Do not send one channel's queue through a blocking global serial pipeline. Use bounded per-channel concurrency/rate limits and isolate provider failures. Preserve per-aggregate ordering only where the event contract requires it; do not impose unnecessary global ordering.

## 6. Event and idempotency contract

- Domain services append the source event in the same transaction as the business mutation and audit record, using the existing OutboxService.
- Notification consumers subscribe only to approved namespaced event types and validate schema versions.
- Persist notification intent/inbox records idempotently using source event ID + recipient + category (or an explicitly defined deterministic notification key).
- Each external delivery attempt has its own stable idempotency key; pass it to the provider when supported. Provider APIs that do not support idempotency require a documented duplicate-risk strategy.
- Keep external network calls outside Prisma business transactions. Persist attempt state before/after calls with bounded timeouts and safe error classification.
- Deduplicate at both event-consumer and message-recipient levels. A replay must not create duplicate inbox records or duplicate provider sends when the provider supports idempotency.
- Never put OTPs, credentials, direct contact details, payment card data or unnecessary personal information into outbox payloads. Resolve the minimum required recipient data at send time through authorized domain services.

## 7. Data/API/UI boundaries (proposal, not implemented)

Potential domain responsibilities, subject to schema/API review:
- Notification inbox: recipient-owned records, category, safe localized content key/parameters, optional source reference, branch context, created/read/archived timestamps.
- Delivery attempts: channel, provider adapter identifier, status, attempt count, safe error code, timestamps and provider message reference (never provider secrets).
- Push devices: principal, app type, platform, token fingerprint/encrypted token storage decision, permission/registration state, last-seen and revoked timestamps.
- Preferences/consents: recipient, channel, category, state, evidence/source and timestamps; enforce separate marketing consent.

Potential authenticated operations:
- list inbox with pagination and unread/read filters;
- mark one/many as read and archive where policy permits;
- read/update channel/category preferences;
- register/refresh/revoke own push device;
- owner/authorized operator delivery diagnostics without exposing message secrets or unnecessary PII.

Staff and member APIs must be audience-separated. Branch scope and permissions are enforced server-side. UI-15 must remain blocked until durable notification persistence and real APIs exist; do not derive unread counts from AuditLog or mock data.

## 8. Provider strategy and cost

Keep provider adapters replaceable and provider-agnostic. Do not bind domain services to FCM, APNs, Meta Cloud API or a particular aggregator. Provider selection requires a separate decision based on supported countries (including the operating countries ARIMAS needs), sender/number ownership, template approval, delivery webhooks, pricing, data processing/privacy terms, retry semantics, idempotency support and operational support.

Push is generally not billed per notification by the core platform, but still has setup and operational costs. WhatsApp pricing and template categories vary by market and provider and must be verified at selection time; do not hard-code price assumptions.

## 9. Acceptance gates before implementation

1. Owner approves message categories, mandatory/mutable behavior, quiet hours and frequency caps.
2. Consent and opt-out rules are approved separately for transactional WhatsApp and marketing.
3. Provider choices and supported-country verification are recorded; credentials remain outside source control.
4. EVT-002 worker supervision, health, metrics, alerts, retry/dead-letter runbook and PostgreSQL fault tests are complete before external delivery is enabled.
5. Notification persistence/API schema and retention/deletion policy are reviewed; no duplicate ledger or audit model is introduced.
6. Tests cover recipient/audience/branch isolation, preferences, consent/withdrawal, locale, deduplication, retries, permanent/transient provider errors, invalid tokens, no sensitive lock-screen content and provider webhook authentication.
7. UI-15 is reopened only against real authenticated APIs; in-app, push and WhatsApp status are displayed separately.
8. OTP remains a separately secured authentication flow; no OTP value enters the general notification inbox, outbox payload or logs.

## 10. Explicit non-goals

- No provider chosen or configured.
- No Notification/Device/Preference schema or migration.
- No notification consumer or delivery adapter registered.
- No WhatsApp, FCM or APNs message sent.
- No change to OTP behavior, finance posting, access decisions, audit semantics or Render services.
- No claim that UI-15, NOT-001 or production delivery is complete.

**Current disposition:** architecture proposal only. Review and owner decisions are required before schema/API/runtime implementation.

## 11. Owner approval record — 2026-12-09

The owner has explicitly approved the NOT-001 channel architecture as the governing design baseline for ARIMAS notification work, within the scope below:

- Keep In-App/System, Push, WhatsApp and OTP as distinct channels with independent authorization, consent/preferences, persistence and failure handling.
- Keep OTP isolated from the general notification inbox and dispatcher.
- Keep provider strategy agnostic; no provider is selected or enabled by this approval.
- Preserve one ARIMAS organization with multiple branches; no tenant model.
- Preserve durable-by-default inbox behavior subject to purpose-based retention, valid rights requests and documented lawful exceptions.
- Preserve the data-minimization, non-cascading source-event identity, member/staff audience separation and no-blind-member-deletion principles in the companion data contract.

This approval does not approve staff notification use cases, WhatsApp or Push activation, provider selection, marketing, quiet hours, frequency caps, or any external delivery. Those remain separate decisions. A category-specific retention schedule and deletion/anonymization workflow remain mandatory before production processing. Counsel must confirm applicable jurisdictions and cross-border requirements before production.

**Disposition:** architecture baseline approved for implementation planning and bounded in-app work; no schema, migration, runtime, UI, provider or production activation is approved by this document alone.