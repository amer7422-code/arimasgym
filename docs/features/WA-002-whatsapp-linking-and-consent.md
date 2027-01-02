# WA-002: WhatsApp linking and consent (phase 2)

Status: draft PR, stacked on WA-001 phase 1 (PR 193). Nothing sends automatically.

## Owner decision (2026-12-15)

The owner chose to link numbers by QR scan or pairing code now, like the open-source WhatsApp Web clients,
after being told this breaks WhatsApp's terms and the number can be banned. The design must take the official
Cloud API later without rework. The dedicated password-recovery account stays deferred.

This departs from NOT-001's "official provider" point by the owner's decision. Consent, the separation of
service and marketing consent, and stop words from NOT-001 still apply.

## What this phase adds

- **One provider interface** (`src/whatsapp/providers/provider.ts`). Templates, automations, the inbox and
  campaigns will talk only to it.
  - `WebQrProvider`: Baileys 7.2.2 (MIT), the WhatsApp Web protocol over a websocket, no browser. QR scan or
    pairing code. Loaded with a dynamic import only when a number connects.
  - `MetaCloudProvider`: the official slot. Reports `OFFICIAL_PROVIDER_NOT_CONNECTED` and sends nothing until a
    provider is chosen. Its identifiers are already in `whatsapp_settings` (phase 1).
- **Accounts** (`whatsapp_accounts`): label, provider, linked number, status, one automatic sender at most,
  daily limit (1–1000, default 30), last connection and disconnect reason.
- **Encrypted session** (`whatsapp_session_entries`): the linked device's keys, AES-256-GCM with
  `WHATSAPP_SESSION_KEY`, bound to the account and key. A redeploy keeps the link. Changing the key unlinks
  every number. Unlinking deletes the rows.
- **One holder per number**: a lease on the account row (90 s, renewed every 30 s) so only one server instance
  holds a number's connection; another takes over once the lease runs out.
- **Consent** (`whatsapp_consents`): service and marketing kept apart, per E.164 number, current state in the
  table and every change in the audit log (without the phone number).
- **Stop words** (`whatsapp_settings.stop_keywords`): an incoming message that is exactly one of them (Arabic
  letter forms folded) withdraws both consents for the sender.
- **Manual test message**: only to a number with service consent, counted against the account's daily limit.
- **Screens**: Marketing > WhatsApp numbers (link by QR or code, unlink, archive, test message), WhatsApp
  consent, and the stop words field in WhatsApp settings.
- **Permissions**: `whatsapp.account.manage`, `whatsapp.consent.manage` (organization level, owner by default).

## Switching it on (production)

Off unless `WHATSAPP_WEB_ENABLED=true` is set on the Render service.

`WHATSAPP_SESSION_KEY` is optional: 32 random bytes in base64 (`openssl rand -base64 32`). When it is empty, the key is
derived from `JWT_ACCESS_SECRET` with a label of its own, as the staff attendance code's key is, so there is no second
secret to make or keep (2027-01-02). Changing whichever of the two is in use unlinks every number. A key in any other form
stops the start, before the migrations.

## Not in this phase

Send queue and retries, automatic messages on events, inbox, campaigns, chat-history import, daily summaries,
the official provider's adapter, password recovery over WhatsApp.

## Risks the owner accepted

- WhatsApp may ban a number linked this way, usually without appeal. Low daily limits, consent only and stop
  words lower the risk but do not remove it.
- WhatsApp Web protocol changes can break linking until Baileys is updated.
- The phone must open WhatsApp from time to time or the linked device is dropped.
