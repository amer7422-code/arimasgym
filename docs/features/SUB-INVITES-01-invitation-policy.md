# SUB-INVITES-01: Invitation policy (phase 1)

Subscription settings → 11. Invitation policy. The owner approved the proposal and his reference pictures on
2026-12-24 («نعم و ضف اليها الصور»).

## What it does

The rules for a member's invitation of a friend (REF-001). Every rule starts off or at today's value.

| Card | Setting | Default | What it does |
|---|---|---|---|
| Invitation pass | One-visit pass | On | Off: the invitation is saved as a lead with no pass. |
| | Pass validity | 7 days | Days (through the end of the last day, up to 90) or hours (up to 720). The pass also ends at its first visit. |
| | Accept at any branch | Off | Off: the pass works only at the inviting branch, as before. |
| Guest limit | Limit how often a guest is invited | Off | The same person, matched by phone or national ID, at most N times (2) per calendar month, calendar year, or ever. |
| Staff limits | Invitations per staff member | Off | At most N (10) per day, week (from Saturday) or calendar month. |
| | No re-inviting the same guest | Off | A staff member who invited a guest before cannot invite them again. |
| Identity | A national ID used before | Allow | Warn (staff confirm to go on) or block, when the ID belongs to a member or an earlier invitation. |

"Override invitation limits" (`lead.invite.override`, owner only) passes the guest and staff limits with a written
reason; the reason and the rules passed are in the `LEAD_CREATED` audit entry.

The invite dialog takes the guest's national ID (optional), and shows the confirmation or the override reason when
the policy asks for one. The leads list has an invitation column (who invited, and the pass: valid until, used,
expired, or none), which the leads screen layout can hide.

The invitations switch and the inviter's reward days stay in Members and registration → Invite a friend. When the
pass is set in hours, that page shows the validity and points here.

## Shown, not built yet

- Sending the pass on WhatsApp when the invitation is saved, and the guest rating message with its rating page:
  phase 2.
- Override requests that go to a manager for approval (approvals center): phase 2.
- Customer app invitations (default lead owner, inviting a member by national ID, WhatsApp code check): need the
  customer app screens.
- Reading the ID card, and editing the name or national ID read from it: need an ID card reader.

## Data

- `subscription_settings`: `invite_pass_enabled`, `invite_valid_unit`, `invite_any_branch`, `guest_invite_*`,
  `staff_invite_*`, `staff_reinvite_block`, `invite_national_id_policy` (with a check). `invite_valid_days` is the
  pass validity in `invite_valid_unit`.
- `leads.national_id` (indexed): the guest's national ID, when staff enter it.
- `permission_catalog`: `lead.invite.override` (BRANCH).

## API

- `GET/PUT /subscription-settings`: the new fields.
- `POST /leads`: optional `nationalId`, `confirmNationalId`, `overrideReason`. A rule that stops the invitation
  answers 409 with the reason; "Confirm to invite anyway" or "Write an override reason" in the message say what lets
  it through.
- `GET /leads/invite-allowance`: `passEnabled`, `validUnit`.
- `GET /leads`: each item has `referredBy` (name and member number) and `nationalId`.
