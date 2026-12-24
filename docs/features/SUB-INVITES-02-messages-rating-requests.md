# SUB-INVITES-02: Invitation policy, phase 2 (messages, rating page, override requests)

Subscription settings → 11. Invitation policy. The owner approved this shape on 2026-12-24 («نعم»), after phase 1
(SUB-INVITES-01, PR 330). Everything starts off.

## What it does

| Part | Where it is turned on | What it does |
|---|---|---|
| Guest's agreement to WhatsApp | Invite window, a switch per invitation | Records a SERVICE consent for the guest's number (source STAFF). A guest is not a member, so no WhatsApp message goes to them without it. A stop the guest sent before is kept. |
| The pass on WhatsApp | WhatsApp automatic messages → "Invitation: guest pass" (INVITE_CREATED) | When an invitation with a pass is saved: the pass picture (QR and barcode of its code) with the template as caption. |
| A word to the inviting member | WhatsApp automatic messages → "Invitation: your guest visited" (INVITE_VISITED) | When the guest comes in with the pass, to the member who invited them. |
| The guest rating message | WhatsApp automatic messages → "Invitation: visit rating" (INVITE_RATING) | Two hours after the visit unless the delay is changed: a link to the rating page. |
| The rating page | Always available from a link | `#/rate/<token>` on the club site, no sign-in: 1 to 5 stars and an optional note, once per visit, for 30 days after it. Shows only the guest's first name, the club and the branch. The rating shows in the leads list's invitation column. |
| Override requests | Settings → 11 → Staff limits → "Send an override request to a manager" | Staff without lead.invite.override send the invitation a limit stopped, with a reason. It waits in the approvals center (type "Invitation limit override"); a holder of lead.invite.override at the branch approves it, and the invitation is saved then, recorded by the requester. A rejection needs a note. Nobody decides their own request; the requester can withdraw it. |

Three ready-made templates (INVITATION category) come with "Load the built-in templates": the pass, your guest
visited, and the visit rating. New placeholders: `{inviter_name}`, `{invite_code}`, `{pass_until}`,
`{guest_rate_link}`.

The rating link uses the first address in CORS_ORIGINS (the club site). Without one, the rating message is skipped
and logged.

## Still not built

- Customer app invitations (default lead owner, inviting a member by national ID, WhatsApp code check): need the
  customer app screens.
- Reading the ID card, and editing the name or national ID read from it: need an ID card reader.

## Data

- `subscription_settings.invite_override_requests_enabled` (false).
- `leads.rating_token` (unique), `rating_score` (1 to 5), `rating_comment`, `rated_at`.
- `invite_override_requests`: branch, inviting member, guest name and phone, the invitation as staff filled it, the
  rules it broke, the message, the reason, status (PENDING, APPROVED, REJECTED, CANCELLED), who decided and when, the
  note, and the lead made on approval.
- `WhatsappAutomationTrigger`: INVITE_CREATED, INVITE_VISITED, INVITE_RATING.
- Outbox events: `crm.lead.invite_created` (invitation saved), `crm.lead.invite_visited` and
  `crm.lead.invite_rating` (guest came in).

## API

- `POST /leads`: optional `whatsappConsent`. A limit answers 409 "... Send an override request to a manager" when
  requests are on and the caller lacks the permission.
- `POST /leads/invite-override-requests` (lead.manage): `{ invite, reason }`.
- `POST /leads/invite-override-requests/{id}/approve` and `/reject` (lead.invite.override): `{ note }`, required to
  reject.
- `POST /leads/invite-override-requests/{id}/withdraw` (lead.manage, the requester only).
- `GET` and `POST /invite-ratings/{token}` (public, rate limited): the page, and `{ score, comment }`.
- `GET /approvals`: the type INVITE_OVERRIDE.
- Audit: INVITE_OVERRIDE_REQUESTED, _APPROVED, _REJECTED, _WITHDRAWN, LEAD_VISIT_RATED, and WHATSAPP_CONSENT_CHANGED
  for the guest's agreement. LEAD_CREATED of an approved request carries overrideRequestId and approvedById.
