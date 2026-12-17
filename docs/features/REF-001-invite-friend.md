# REF-001: invite a friend

Owner request of Dec 17 ("دعوة صديق أولاً"), from the dashboard "+" menu (DASH-QA-001).

## What is built

| Item | Status |
|---|---|
| Invite from the dashboard | Built: "+" → "دعوة صديق" opens a form: the inviting member (searched by name, phone or member number), the friend's name and phone |
| Saved as a lead | Built: the friend becomes a lead with source "دعوة صديق" and `referredByMemberId` = the inviting member, so it follows the usual lead follow-up and conversion |
| Sending the invitation | Built: after saving, a "send on WhatsApp" button opens WhatsApp on the staff member's own phone with a ready message. Nothing is sent automatically |
| Reward for the inviter | Not built: waiting on the owner's decision |

## Permissions

No new permission. The menu item needs `lead.manage` (save the lead) and `member.read` (find the inviting member). The API refuses an inviting member outside the caller's branch scope.

## Data and API

- `leads.referred_by_member_id` (nullable UUID, set to null if the member is removed), indexed.
- `POST /leads` takes optional `referredByMemberId`; lead responses return it. The audit row `LEAD_CREATED` and the `crm.lead.created` event carry it.
