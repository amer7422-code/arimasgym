# MEM-ADD-002: follow-ups, sport and health profile, trainer preferences and the member code

Second part of the owner's add-member specification (Dec 15). Builds on MEM-ADD-001 (`docs/features/MEM-ADD-001-add-member-flow.md`).

## 1. What is built

| Item from the specification | Status |
|---|---|
| Next follow-up (optional) on step 2 | Built: date, time, call / WhatsApp / visit / other, note, who follows up. Saved in the same transaction as the member |
| Sport and health profile with a progress count (7/11) | Built: eleven answers, progress shown as answered/11, collapsible |
| Extra preferences (optional, collapsible) | Built: preferred training time and a note for the trainer, stored on the subscription |
| Suggested trainer "round 1 - name (19/40)" | Built: each trainer shows active members / capacity; the suggestion is the least busy trainer below the capacity set in the settings; a full trainer can still be chosen, with a note |
| Explainer video card ("watch the walkthrough") | Built: shown when the owner sets an https link in the subscription settings |
| QR code and barcode for every member | Built on WA-006: the permanent code is the membership number (`members.member_no`, from a database sequence, never given twice and never changed). New endpoint returns the card (QR on top, Code 128 under it) for the member profile and the save screen, with download and print. Reception already checks a member in by scanning either code. The WhatsApp welcome sends the same card when the owner turns it on |
| Member follow-ups list | Built: new page "متابعات الأعضاء" (`#/club/follow-ups`): overdue, due today, upcoming, closed, "mine only"; done / cancel / reopen with an outcome |
| Member profile | Built: member code card, follow-ups panel and health panel (view, edit) |
| Subscription settings | Four more settings in section 1: health profile mode (hidden / optional / required), suggested follow-up after N days, staff video link, trainer capacity |

## 2. Permissions

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `member.followup.manage` | BRANCH | Owner, branch manager, reception | Plan, complete, cancel, reopen and list follow-ups |
| `member.health.read` | BRANCH | Owner only | View the sport and health profile (health data) |
| `member.health.write` | BRANCH | Owner only | Enter or change it, at registration or from the profile |

The member code endpoint uses the existing `member.read`. Health data stays with the owner until the owner grants it to a role on the roles screen. Audit rows for the health profile name the changed fields, never their values.

## 3. API

| Route | Permission |
|---|---|
| `GET /members/{memberId}/follow-ups`, `POST /members/{memberId}/follow-ups` | `member.followup.manage` |
| `GET /member-follow-ups?branchId=&view=&mine=&page=`, `PATCH /member-follow-ups/{id}` | `member.followup.manage` |
| `GET /members/{memberId}/health-profile` | `member.health.read` |
| `PUT /members/{memberId}/health-profile` | `member.health.write` |
| `GET /members/{memberId}/member-code` | `member.read` |
| `POST /enrollments` gains `followUp`, `healthProfile`, `subscription.preferredTime`, `subscription.trainerNote` | plus the permissions above |

## 4. Rules

- Health profile mode REQUIRED: the five health questions (injuries, conditions, medicines, allergies, doctor's clearance) must be answered before the member is saved. Not overridable. Staff without `member.health.write` cannot finish such a registration.
- Mode OFF: the section is hidden and the server refuses a health profile in the save.
- A follow-up can only be given to active staff at the member's branch.

## 5. Database

Migration `20261216010000_mem_add_002_followups_health`: tables `member_follow_ups`, `member_health_profiles`; columns `subscriptions.preferred_time`, `subscriptions.trainer_note`; four `subscription_settings` columns; three `permission_catalog` rows. Additive only; rollback steps at the top of the file.

## 6. Not in this part

OCR of identity cards (needs an outside provider and its cost: owner's choice), self-registration QR (spec PR 165 waits on the owner), wallet use at registration (a new member has no balance), dark mode (whole app), and the remaining settings sections and permissions, which come with their features in the next parts.

## 7. Review fixes (Dec 16)

- The follow-ups "Today" tab (`view=today`) lists only what is due from the start of today to the start of tomorrow in the branch time zone; anything earlier is under "Overdue". The Arabic label is now "اليوم". e2e: `member-care.e2e-spec.ts` checks yesterday's follow-up is not in "Today".
- A save with no answer keeps the wizard's health answers out of the browser too; staff type them again before retrying.
