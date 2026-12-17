# MEM-ADD-005 — Customise the add-member screen

Owner's request (Dec 17): update the add-member flow with extra features, and make every button customisable, in
future additions too. Owner's rule kept for every later feature: every field and button is customisable from Settings.

## What the owner gets

Settings → العملاء والتسجيل → **تخصيص شاشة الإضافة**:

| Kind | Items | Choices |
|---|---|---|
| Fields | phone, email, photo, gender, birth date, identity document, emergency contact, member notes, invite code, seller, trainer, subscription source | hidden / optional / required (phone: optional or required; invite code: hidden or optional) |
| Buttons | camera, save draft and drafts list, walkthrough video, suggested trainer, discount, installment plan, split payment, payment notes | shown / hidden |
| Rules | three-word name | on / off |

An empty layout is today's screen. The two new fields (email, invite code) start hidden.

## How it links to the rest

- **Required switches**: photo, gender, birth date, identity and emergency contact "required" are the same switches as
  on التسجيل والهوية; saving either page keeps them in step.
- **Override**: a missing required field, or a name with fewer than three words, is a rule that
  `member.identity.override` can pass with a reason, like the other registration rules.
- **Money buttons**: a hidden discount, installment plan or split payment is refused by the server too, not only hidden.
- **Invite a friend (REF-001)**: the invite code field links the new member to the inviter's lead before the sale, so
  the inviter's reward follows the friend's first paid subscription even if the friend gives another phone.
- **Phone optional**: `members.phone` may now be empty. Such a member gets no WhatsApp messages, cannot sign in to the
  member app by phone, and is not matched to an invite by phone (the invite code still links them). Quick registration
  and lead conversion still need a phone.
- **Email**: stored on the member, shown and edited on the member profile for staff with `member.contact.read`.

## Adding a field or button later

Add its key to `src/enrollment/add-member-layout.ts` and `frontend/src/features/members/addMemberLayout.ts` (with its
label in `AddMemberLayoutPanel.tsx`), then read it on the screen with `shown` / `required` / `buttonShown`. The settings
page lists it by itself.

## Data

Migration `20261217230000_mem_add_005_layout_email`: `subscription_settings.add_member_layout JSONB NOT NULL DEFAULT
'{}'`, `members.email VARCHAR(254)`, `members.phone` drops NOT NULL. Rollback is in the migration file (only while no
member has been saved without a phone).
