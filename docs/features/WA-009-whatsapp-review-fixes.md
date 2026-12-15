# WA-009 — WhatsApp module review fixes

Fixes from a review of the WhatsApp module on main at `bbbe872f`. No migration and no API change.

## 1. An interrupted message is never sent again

A message whose send was cut off mid-way (status `FAILED`, reason `INTERRUPTED`) may already have reached the
member. `POST /whatsapp/messages/release` now leaves it as it is, even when staff select it by id; it is not
counted as queued or held in the response. Other failed and held messages are released as before.

## 2. Only the instance holding a number's lease sends from it or changes its status

One server instance holds a linked (WEB_QR) number at a time through `whatsapp_accounts.lease_owner` /
`lease_expires_at`. A shared `WhatsappLease` gives the instance's id to the accounts service (which takes and
renews the lease) and to the send queue. Now:

- the queue skips a number unless this instance holds a live lease on it (wall-clock time), and checks again
  right before each send; a message picked while the lease moved goes back to the queue untouched;
- a test message needs the lease too;
- a provider status callback changes the number only when this instance holds its lease, so a late callback
  from an instance that lost the number is ignored (that instance's lease tick then stops its old connection).

The official Cloud API slot has no device connection and takes no lease, so these checks do not apply to it.

## 3. Scheduled messages reach every target

Scheduled automations read their targets in pages of 500 until none are left (subscriptions ending on a day,
birthdays) and look up renewals and later visits in chunks, instead of stopping at the first 500. The automation
key still keeps a repeated pass from queuing anything twice.

## Kept as decided

Registration stays consent for both service and marketing messages (owner's decision, 15 December, kept after
the review on 16 December). A stop word still withdraws both.

## Not in this change

A retention policy for message text and phone numbers, failover testing with a real connection, and the official
Meta provider with delivery webhooks are separate work.
