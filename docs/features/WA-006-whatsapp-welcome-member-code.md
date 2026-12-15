# WA-006: member barcode image with the WhatsApp welcome

Owner request: 2026-12-15 22:02 Cairo, chosen from the WhatsApp settings screenshots ("new member with barcode").

## What it does

The automatic welcome message (trigger `MEMBER_CREATED`) can go out as one WhatsApp image: a QR code of the
member's membership number, with the welcome text as its caption. Reception's scanner reads the code as the
membership number, which the check-in screen already accepts, so no new way in is opened.

- Off by default. Turned on with the "send the member's barcode image" box on the welcome card, then Save.
- Only the welcome offers it. `PUT /whatsapp/automations/{trigger}` with `attachMemberCode: true` on any other
  trigger answers 422 `MEMBER_CODE_NOT_SUPPORTED`.
- The image is drawn when the message is sent and never stored. The queued message keeps only the member
  number (`whatsapp_messages.member_code`).
- Sending goes through the same queue, consent check, quiet hours, gaps and daily limit as any message.
- The official API provider does not send yet; it refuses images the same way it refuses text.

## Data

Migration `20261215210000_wa_006_welcome_member_code`, additive only:

- `whatsapp_automations.attach_member_code BOOLEAN NOT NULL DEFAULT false`
- `whatsapp_messages.member_code VARCHAR(32) NULL`

Rollback steps are in the migration header.

## Why a QR code and not a line barcode

The member app's entry code is already a QR code, so reception scanners read QR. Drawing a line (Code 128)
barcode would need a new library, which needs the owner's approval. The `qrcode` package is already a dependency.

## Tests

- `test/whatsapp-automations.e2e-spec.ts`: only the welcome accepts the switch; a welcome queued with it on
  carries the member number and is sent as one PNG image with the welcome text as caption and no separate text;
  switched off, the next welcome is text only.
- `WhatsappAutomationsPage.test.tsx`: the box shows only on the welcome card and is sent with Save.
