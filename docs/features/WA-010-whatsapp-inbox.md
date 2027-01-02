# WA-010: the WhatsApp inbox

Owner's choice (2027-01-02): «صندوق رسائل واتساب», built in code first. Pushing, merging and applying the migration to
production each need their own yes. The inbox starts switched off.

## The page (`#/marketing/whatsapp/inbox`, Marketing > WhatsApp inbox)

- **Conversations** of the branch in view: waiting for an answer (the longest wait first), given to me, open, closed. The
  search looks in all of them by name, phone number or member number.
- **One conversation**: what the contact wrote, what was answered from the app or from the phone itself, and the automatic
  messages that went to them. From it somebody answers, starts from a ready text, gives it to a colleague, closes it, opens
  the member's file, or adds the contact as a lead.
- On a phone the list and the conversation follow each other; on a computer they stand side by side.

## Which branch a conversation belongs to

The member's home branch; else the branch of their latest lead; else the one somebody chose; else the branch of the club's
number. Without any of them everybody who reads the inbox sees it, or a first question to a shared number would reach
nobody. Only such a contact, neither a member nor a lead, can be moved to another branch by hand.

## Answers

- An answer goes through the send queue of WA-003, from the number the contact wrote to: one message at a time, with its gaps
  and the daily limit. It goes before every other message, and also in quiet hours, since somebody is waiting for it.
- Whoever sent a stop word cannot be answered. Somebody with no recorded consent, such as a new enquiry, can be answered
  for 24 hours after they last wrote.
- While the number is not linked the answer waits, and goes out by itself when the number is back within a day.
- "Waiting" starts at the first message that nobody answered and ends with an answer, from the app or the phone, or when
  somebody closes the conversation. A closed one opens by itself when the contact writes again.

## What is kept

- Texts only. Of a picture, a voice message or a file the kind and the caption are kept, and the file stays on the club's
  phone. Groups, statuses and reactions are never kept.
- For 90 days at first (7 to 365 in Settings); what is older is deleted every hour, also after the inbox was switched off.
  The answers written in the app stay in the log of WhatsApp messages, like everything else the app sends.
- While it is off nothing that arrives is stored, as before. Stop words work either way.

## Messages that arrive while the server is off

The server sleeps after a while without visitors. What arrives in that time is handed over once it is linked again, marked
as an appended message; until now only live ones were read. Both are read now, so a stop word sent in that time counts.

## Linked to the rest

- **Bell**: conversations that waited longer than an hour (5 minutes to a day in Settings), one card for each branch, without
  names or words. Its switch in Roles is `notify.inbox`.
- **Members** and **leads**: names, links, and "Add as a lead" with WhatsApp as the source.
- **Templates**: general ones that ask only for the name, the club, the branch or the employee show as ready texts.
- **Activity log**: each answer and each change of a conversation, without its words or the phone number.
- **Staff app**: a later one needs only the `/whatsapp/inbox` routes.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `whatsapp.inbox.read`: read the conversations of a branch | Owner, branch manager, receptionist |
| `whatsapp.inbox.reply`: answer, give, close and move them | Owner, branch manager, receptionist |
| `notify.inbox`: the bell | Owner, branch manager, receptionist |
| `whatsapp.settings.manage`: switch the inbox on, and its limits | Owner |

WhatsApp settings > The inbox: on or off, days to keep messages, minutes before the bell rings. Settings > Messages and
notices > Customise the WhatsApp inbox: ready texts, giving, closing, adding a lead, the branch, the number, the automatic
messages and the link to the member file.

## Data and API

- Migration `20270102090000_wa_010_inbox`: tables `whatsapp_conversations` and `whatsapp_inbox_messages`, three columns of
  `whatsapp_settings`, `whatsapp_messages.conversation_id`, the message source `REPLY` and three permission rows. No
  existing row changes its meaning; the rollback is at the top of the file.
- `GET /whatsapp/inbox`, `GET` and `PUT /whatsapp/inbox/settings`, `GET` and `PATCH /whatsapp/inbox/:id`,
  `POST /whatsapp/inbox/:id/messages`.

## Not built

- Pictures and files inside the app, and sending them.
- Answers by a robot, and messages to groups.
- Starting a conversation with somebody who never wrote: that is the WhatsApp messages page, with its consent.

Tests: `src/whatsapp/inbox/inbox.rules.spec.ts`, `test/whatsapp-inbox.e2e-spec.ts`, `WhatsappInboxPage.test.tsx`,
`NotificationBell.test.tsx`. They run in CI, which never connects to WhatsApp. Nobody has looked at the screens in a browser
or tried a real number yet.
