# WA-001 — WhatsApp marketing, inbox and automation: plan and phase 1

**Status:** phase 1 implemented in a Draft PR. Merging it applies a migration on production (Render runs `prisma migrate deploy` on every deploy of `main`), so the merge needs the owner's production authorization as well as review.
**Base:** `main @ 9727bb5`.
**Driver:** Claude. **Reviewer:** ChatGPT.
**Owner decisions (2026-12-15):** start phase 1 with the recommendations below (official API, separate consents, no auto-leads from imported chats at first, password reset via WhatsApp deferred), and add a WhatsApp settings section for the official API connection so a provider can be linked later.
**Builds on:** NOT-001 channel architecture (Draft PR #154, owner-approved 2026-12-09 as the design baseline: WhatsApp is its own channel, official provider, approved templates, explicit auditable opt-in, marketing consent separate from service messages, OTP isolated, no silent fallback between channels).

## 1. What exists on main (verified at 9727bb5)

- Members (E.164 phone, emergency contact only, no guardians), leads with follow-ups, subscriptions with `remainingSessions`, attendance check-in by dynamic QR or manual (no check-out), TRAINER role, roles and custom roles (SEC-RBAC-01).
- Transactional outbox with `member.created`, `membership.subscription.sold`, `operations.access_decision.recorded` and others. No dispatcher runs; the dispatcher is in Draft PRs #153 and above.
- No WhatsApp code, no notification store, no scheduler (AUTO-001), no guardian, PT-session, goal or invitation feature.

## 2. Phases

| Phase | Outcome | Depends on |
|---|---|---|
| 1 | Template library (placeholders, provider mapping, live preview, defaults) and Cloud API connection settings. Sends nothing | — |
| 2 | Consent: separate service and marketing opt-in per member and lead, with source and time; opt-out; phone normalization with the default country code | Owner approval of consent wording and retention |
| 3 | Provider adapter (Cloud API via a provider), connected numbers, connection health, outbound log with delivery states, paused queue and retry without a fallback number | EVT-002 dispatcher merged; provider choice and cost approval |
| 4 | Automatic messages on existing events: welcome, subscription confirmation and renewal; expiry reminders once a scheduler exists | Phases 2–3; AUTO-001 for reminders |
| 5 | Shared inbox: inbound messages, link to member or lead, unread and overdue filters, response-time goal, staff routing by permission | Phase 3; inbound webhook signature check |
| 6 | Broadcast campaigns to marketing opt-ins only, segments, daily limits, pacing, count shown before sending | Phases 2–3 |
| 7 | Daily general and coach summaries with a schedule picker | Scheduler; coach sessions feature |
| Later | Guardian check-in/out notices, PT sessions and rating link, goals, invitations | Each feature built first |

Not planned without a separate decision: password-reset links over WhatsApp (an authentication change that conflicts with OTP isolation), automatic leads from imported chat history.

## 3. Phase 1 contract

### Data (migration `20261215160000_wa_001_templates_settings`, additive)

- `whatsapp_templates`: name (unique among live templates, case-insensitive), category, body (≤ 1024), optional `default_key`, provider template name (`^[a-z0-9_]{1,512}$`), language, media type, header variables (≤ 1), body variables, archive time, actor ids.
- `whatsapp_settings`: one row at most (`id = 1`): provider (`META_CLOUD_API`), default country code (default `249`), phone number ID, WhatsApp Business Account ID, displayed number. **No secret is stored.** The access token is read from `WHATSAPP_CLOUD_ACCESS_TOKEN` only to report whether it is set; its value never enters the app config, the database, logs or responses.
- Two permission-catalog rows, both organization-level and held by OWNER only by default: `whatsapp.template.manage`, `whatsapp.settings.manage`.

### Placeholders

Fixed registry in `src/whatsapp/placeholders.ts`, served by `GET /whatsapp/templates/placeholders`. Each category allows only the sources its future message will have (for example `{parent_name}` only in ATTENDANCE, `{end_date}` not in WELCOME). The server rejects unknown or out-of-category placeholders. With a provider template name, the body variables must be exactly the placeholders in the text, so the count always matches the provider; without one, provider variables are refused.

### API (all `scope: org`)

`GET/POST /whatsapp/templates`, `GET /whatsapp/templates/placeholders`, `POST /whatsapp/templates/defaults`, `GET/PATCH /whatsapp/templates/{id}`, `POST /whatsapp/templates/{id}/duplicate|archive|restore`, `GET/PUT /whatsapp/settings`. Documented in `docs/openapi.json`. Every change writes an audit row in the same transaction (`WHATSAPP_TEMPLATE_*`, `WHATSAPP_SETTINGS_UPDATED`) with field names only.

### Screens

Sidebar group «التسويق» with «قوالب واتساب» and «إعدادات واتساب», shown only with the matching permission. The template editor has placeholder buttons that insert at the cursor, a character counter, the provider mapping fields, warnings while typing and a WhatsApp-style live preview. The settings screen shows the connection state, whether the token is set on the server, and the identifiers form; it has no token field. Inbox and campaigns are not shown until they exist.

### Not in phase 1

No message sending, provider call, webhook, consent record, member data, outbox event or production configuration change. Dark mode is not part of the app yet and is not added here.

## 4. Rollback

See the header of the migration: remove role settings and catalog rows for the two codes first, then drop the two tables and three enums. No other table references them.
