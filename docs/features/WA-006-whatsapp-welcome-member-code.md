# WA-006: member QR code and barcode with the WhatsApp welcome

Owner request: 2026-12-15 22:02 Cairo, chosen from the WhatsApp settings screenshots ("new member with barcode").
Follow-up 22:57: every member gets a QR code and a barcode automatically at registration, and the welcome should
send that same code.

## The member's code

Every member gets a membership number automatically when registered (`members.member_no`, assigned by the
database). That number is the member's code: reception's check-in screen accepts it from a scanner, and templates
show it through `{barcode}`. The app does not store a QR or barcode picture for a member; any picture of the code
is drawn from this number. (The member app's own entry QR is different on purpose: it lasts 60 seconds and works
once, so a screenshot cannot be reused.)

## What it does

The automatic welcome message (trigger `MEMBER_CREATED`) can go out as one WhatsApp image: a card with a QR code
of the membership number on top and a Code 128 barcode of the same number under it, with the welcome text as its
caption. Either kind of scanner at reception reads it as the membership number.

- Off by default. Turned on with the "send the member's barcode image" box on the welcome card, then Save.
- Only the welcome offers it. `PUT /whatsapp/automations/{trigger}` with `attachMemberCode: true` on any other
  trigger answers 422 `MEMBER_CODE_NOT_SUPPORTED`.
- The card is drawn when the message is sent and never stored. The queued message keeps only the membership
  number (`whatsapp_messages.member_code`).
- Sending goes through the same queue, consent check, quiet hours, gaps and daily limit as any message.
- The official API provider does not send yet; it refuses images the same way it refuses text.
- No new dependency: the QR code comes from the existing `qrcode` package, and the barcode and the PNG are drawn
  by `src/whatsapp/member-code.ts` with Node's own zlib.

## Data

Migration `20261215210000_wa_006_welcome_member_code`, additive only:

- `whatsapp_automations.attach_member_code BOOLEAN NOT NULL DEFAULT false`
- `whatsapp_messages.member_code VARCHAR(32) NULL`

Rollback steps are in the migration header.

## Tests

- `src/whatsapp/member-code.spec.ts`: the Code 128 table is well formed; set B encoding and checksum; the PNG reads
  back with valid chunks, its QR modules match the number's QR code, and a row through the barcode decodes back to
  the same symbols; only a membership number is taken.
- `test/whatsapp-automations.e2e-spec.ts`: only the welcome accepts the switch; a welcome queued with it on
  carries the membership number and is sent as one PNG image with the welcome text as caption and no separate
  text; switched off, the next welcome is text only.
- `WhatsappAutomationsPage.test.tsx`: the box shows only on the welcome card and is sent with Save.
