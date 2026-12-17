# REF-001: invite a friend

Owner requests of Dec 17: "دعوة صديق أولاً" from the dashboard "+" menu (DASH-QA-001); then free days for the
inviter, a barcode for the invited friend, the number of invitations on each package, the feature turned on and the
day counts chosen in the settings, and the rule that features link to each other.

## What is built

| Item | Status |
|---|---|
| Turned on in the settings | Built: Settings → Customers and registration → Invite a friend. Off until the owner turns it on. Also holds the days the friend's pass lasts (default 7, 1 to 90) and the inviter's reward days (default 7, 0 to 90, 0 = no reward). |
| Invitations per package | Built: the package form's "Invitations granted" (`plans.guest_passes`, 0 to 100, default 0). Copied to the subscription at sale (`subscriptions.guest_passes_total`), so a later package change affects new sales only. |
| Invite from the dashboard | Built: "+" → "دعوة صديق": the inviting member (searched by name, phone or member number), the friend's name and phone. The form shows the invitations left on the member's current subscription, or why the member cannot invite. |
| Counting | An invitation uses one of the invitations of the inviter's subscription running today (status active, not frozen or stopped). The inviter row is locked, so two invitations at once cannot both take the last one. A member cannot invite themselves or someone who is already a member. |
| Saved as a lead | Built: the friend becomes a lead with source "دعوة صديق", `referredByMemberId` and `inviteSubscriptionId`, so it follows the usual lead follow-up and conversion. |
| Friend's pass | Built: a code `INV-` + 8 characters (no I, O, 0, 1), valid for one visit at the inviting branch until the end of the last day in the branch's time zone. Shown after saving as a QR code above a Code 128 barcode, with a download button. |
| Sending the invitation | Built: the "send on WhatsApp" button opens WhatsApp on the staff member's own phone with a ready message that holds the code and its last day. Nothing is sent automatically. |
| At the door | Built: reception scans or types the code. Allowed once while the branch is open; refused when used (`INVITE_USED`), ended (`INVITE_EXPIRED`), unknown or from another branch (`INVITE_NOT_FOUND`), or when the friend is already a member (`INVITE_CLOSED`, they use their membership number). A visit moves a new or contacted lead to TRIAL. Each attempt is an access decision with method `INVITE` and the lead. |
| The friend joins | Built: "convert lead" closes the lead as before. A friend added through the add-member form or quick registration also closes the newest open invited lead with the same phone, as converted to the new member. |
| Reward for the inviter | Built: when the friend's first paid subscription is sold (any sale path), the inviter's latest subscription that is not cancelled and ends today or later gets the reward days added to its end date, once per friend. If that subscription is frozen or stopped, or there is none, no days are added and `REFERRAL_REWARD_SKIPPED` is audited. Turning the feature off stops new rewards. |

## Permissions

No new permission. Inviting needs `lead.manage` and `member.read`; the pass picture needs `lead.manage`; the settings
need `subscription.settings.manage` (like the registration rules); the package field needs `plan.manage`; the door
needs `checkin.record`. The API refuses an inviting member outside the caller's branch scope.

## Data and API

- `leads`: `referred_by_member_id`, `invite_code` (unique), `invite_expires_at`, `invite_used_at`,
  `invite_subscription_id`, `reward_granted_at`, `reward_days`, `reward_subscription_id`.
- `access_decisions.lead_id`; enum values `CheckInMethod.INVITE` and `AccessReason.INVITE_*`.
- `subscription_settings`: `invite_friend_enabled`, `invite_valid_days`, `referral_reward_days`.
- `POST /leads` takes optional `referredByMemberId`; lead responses return the pass and reward fields.
- `GET /leads/invite-allowance?branchId&memberId` and `GET /leads/{id}/invite-card` (PNG as a data URL).
- `POST /check-ins` takes `inviteCode`; the response has `guest`, and the list rows `guestName`.
- Plans take and return `guestPasses`; subscription settings take and return the three fields above.
- Audit: `LEAD_CREATED` carries the inviter and the subscription; `LEAD_CONVERTED` (with `matchedByPhone`),
  `REFERRAL_REWARD_GRANTED`, `REFERRAL_REWARD_SKIPPED`. Events: `crm.lead.created`, `crm.lead.converted`,
  `membership.referral_reward.granted`, `operations.access_decision.recorded` (with `leadId`).

## Known limits

- Subscriptions sold before a package gets its invitations keep 0; members get invitations on their next sale.
- The leads list does not yet show the inviter's name or the pass state.
