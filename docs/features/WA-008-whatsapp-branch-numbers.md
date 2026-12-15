# WA-008 — A WhatsApp number for each branch

## What it does

A linked WhatsApp number can belong to a branch. While that number is connected, the automatic messages for that
branch's members go out from it. Everything else still goes out from the auto-send number:

- automatic messages of branches with no number of their own, or whose number is not connected;
- messages staff queue by hand, released held messages, and the daily staff summary (WA-007).

A message's branch is the subscription's branch when the message is about a subscription (payment confirmation,
expiry reminder, expired, win-back), and the member's home branch otherwise (welcome, absence, birthday).

The number is chosen when the message is queued. A message already queued on a branch number that later
disconnects is held as before, and releasing it moves it to the auto-send number.

## Settings

On the WhatsApp numbers screen each number has a branch choice ("no branch" by default), and a new number can be
given a branch when it is added. The API takes `branchId` (UUID or null) on `POST /whatsapp/accounts` and
`PATCH /whatsapp/accounts/:id`, and returns it on every number. A missing or inactive branch is refused with
422 `BRANCH_NOT_FOUND`. Changes are audited on `WHATSAPP_ACCOUNT_CREATED` and `WHATSAPP_ACCOUNT_UPDATED`.

A branch can have more than one number; the earliest added connected one sends.

## Data

Migration `20261215230000_wa_008_branch_numbers` adds `whatsapp_accounts.branch_id` (nullable, foreign key to
`branches`, set to null if the branch is deleted) and an index. Existing numbers get no branch, so sending is
unchanged until the owner assigns one. Rollback steps are in the migration header.
