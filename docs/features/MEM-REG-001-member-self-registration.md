# MEM-REG-001 — Member self-registration and temporary app sign-in

**Status:** Draft spec. No code. Waiting for owner approval at G0 (scope) and G3 (security, privacy, money).
**Last reviewed:** 2026-12-10

## Owner decisions (2026-12-10, recorded as given)

1. Member app sign-in for now: the phone number registered in the system, and a password equal to the **last six
   digits of that phone number**. Phone OTP and Firebase Authentication (FB-001) are to be added later.
2. Members can register from the app: full three-part name (required), date of birth, phone number, read and accept
   the terms and conditions, upload a photo of the bank-transfer notice.
3. The gym's bank account number is shown in the app with a copy button, together with the account holder name.
4. Each submission appears in the staff dashboard under a new sidebar item, «طلبات التسجيل» (registration requests),
   with its details.

## Accepted risk (decision 1)

Stated to the owner before the decision (2026-12-10, 06:45–06:52):

- The password can be derived from the user name. Anyone who knows a member's phone number can sign in as that
  member, see their data and show their QR entry pass at the door.
- Forcing a password change at first sign-in does not remove this: whoever signs in first sets the password and can
  lock the real member out.

The owner adopted decision 1 after this explanation. The safeguards below keep the decision and limit the damage.

## Safeguards (proposed, G3)

| ID | Safeguard | Why |
|---|---|---|
| S1 | **The member password is stored apart from the staff password** (`members.app_password_hash`, not `users.password_hash`). Member tokens carry the member audience only. | Staff and members share one `users` row per phone. Without S1, a staff member who is also a gym member would get a password equal to the last six digits of their phone, and anyone knowing that phone could open the staff console. **This one is not optional.** |
| S2 | Force a password change at the first app sign-in (minimum 8 characters, not the phone digits). | Shrinks the window to the time between approval and the member's first sign-in. |
| S3 | Lock the member account for 15 minutes after 5 failed sign-ins, on top of the existing IP throttle. | Stops guessing across many phone numbers. |
| S4 | One active app device per member: a new sign-in ends the other member sessions. The app shows the last sign-in time. | A member who is pushed out notices and can go to reception. |
| S5 | The QR entry pass is shown only after S2 is done. | Someone signing in with the derived password before the member cannot enter the gym with it. |
| S6 | Audit events for sign-in success and failure, password change, lockout and reset at reception. | Investigations. |

Password change from the app: current password plus new password; it ends the other sessions. Forgotten password:
reception resets it (to the last six digits again, with S2 applying) until OTP or Firebase allows self-service reset.

## Registration flow

### In the member app (public, no sign-in)

| Field | Rule |
|---|---|
| Full name | Required; at least three name parts; letters only (Arabic or Latin); 2–40 characters per part |
| Date of birth | Required; checked against the age rules of the chosen plan (D3) |
| Phone | Required; E.164; country codes of the countries where the branches are (D4) |
| Branch | Required; active branches only |
| Plan | Required; plans sold at that branch, with the branch price and currency |
| Transfer reference | Optional; the number printed on the bank notice |
| Payment notice | Required; JPEG, PNG or PDF; at most 5 MB; type checked from the file content, not the name |
| Terms | Required checkbox; the app shows the current terms version; the server stores version, time, IP and app version |

The app shows the gym's bank account (holder name and number, with a copy button) for the chosen branch. The account
details are set by the owner or anyone whose role holds the new `payment_settings.manage` permission (D5).
Every change is audited and the owner is notified, because a changed account number diverts members' money.

After submission the server answers the same way whether or not the phone already belongs to a member, so the form
cannot be used to find out who is a member. The app receives a request reference and a private status token, stored
on the device, to show «قيد المراجعة» / «مقبول» / «مرفوض» later. No SMS is sent.

### In the dashboard

- Sidebar item «طلبات التسجيل» with the number of pending requests, under the members group.
- List: date, name, phone, branch, plan, amount, status; filters by status and branch. Branch-scoped like every
  other screen.
- Detail: all fields, the payment notice (shown through the API to authorised staff only; never a public link), a
  warning when the phone or name matches an existing member.
- **Approve:** staff confirm that the transfer reached the gym's account. In one transaction the server then creates
  the member (or links the existing one), sells the subscription and records the payment as a bank transfer through
  the existing subscription and finance services, with ledger entries, audit and the existing
  `membership.subscription.sold` event. No second path for money.
- **Reject:** reason required (for example: transfer not received, wrong amount, unreadable notice).
- Permission: new `registration.review`, given to roles in the administration screen (D8); approval also needs the
  existing permissions for selling a subscription and collecting a payment at that branch.

## Data (proposal)

- `registration_requests`: status (`PENDING`, `APPROVED`, `REJECTED`), the fields above, quoted price and currency at
  submission, terms version and acceptance time, client IP and app version, receipt file key, type, size and SHA-256,
  reviewer, review time, decision reason, resulting member id. One additive migration.
- `terms_versions`: version, Arabic and English text, published time and publisher.
- Bank account per branch: holder name and account number, changed only with `payment_settings.manage`, audited.
- Plan eligibility: optional minimum and maximum age, and whether a guardian is required, on each plan (D3). The
  server enforces them at registration and at every sale.
- `members.app_password_hash`, `members.app_password_must_change`, failed-attempt counter and lock time (S1–S3).

## File storage (D1: Cloud Storage for Firebase)

The project has no file storage today, and Render's disk is wiped on every deploy. The owner chose Cloud Storage for
Firebase in the existing `arimasgym` project.

- **Prerequisite (owner):** Cloud Storage for Firebase requires the project to be on the pay-as-you-go Blaze plan,
  linked to a Cloud Billing account; no-cost usage still applies. The default bucket is
  `arimasgym.firebasestorage.app`. Its location is chosen once when it is created; the Google Cloud "Always Free"
  tier covers buckets in US-CENTRAL1, US-EAST1 and US-WEST1.
- **Upload path:** the member app sends the notice to the NestJS API. The API checks it and writes it to the bucket
  with `firebase-admin` and a service account, under `registration-receipts/{requestId}/{random}.{ext}`. The app
  never talks to Storage directly, because members do not sign in with Firebase yet.
- **Security rules:** `storage.rules` denies every client read and write; only the server's service account reaches
  the files. Deployed with `npx -y firebase-tools@latest deploy --only storage`.
- **Viewing:** staff see a notice only through an API call that checks `registration.review` and the branch; the API
  streams the file or returns a signed URL that expires within 5 minutes. No public URLs.
- **Credentials:** the owner stores the service account key as a Render secret; never in the repository or in chat.
- **Retention:** notices of rejected requests are deleted 90 days after rejection by a scheduled job (D7).

## Abuse controls on the public form

Rate limits per IP (5 per hour) and per phone (3 per day); file type checked by content; image metadata removed;
size limit; no request is created without all required fields; free-text fields have length limits.

## Privacy

The request holds a name, date of birth, phone number and a payment notice that can show the payer's bank details.
Proposed retention: notices of rejected requests deleted after 90 days; approved notices kept with the payment record
for as long as financial records are kept. The terms and privacy text must come from the owner.

## Decisions

Decided by the owner on 2026-12-10 (07:01):

| ID | Decision | Ruling |
|---|---|---|
| D2 | S2 forced password change at first sign-in | **Yes** |
| D3 | Minimum age and minors | **Per plan:** each plan type carries its own age eligibility, set through plans and permissions |
| D5 | Who sets the bank account | **The owner or anyone whose role holds the permission** (restated 07:10) |
| D6 | Terms text | **Gym rules draft v1.0 prepared as a designed PDF (2026-12-10); waiting for owner review** |
| D8 | Who approves registration requests | **Anyone whose role holds the permission** |

Decided by the owner on 2026-12-10 (07:10):

| ID | Decision | Ruling |
|---|---|---|
| D1 | Where payment notices are stored | **Cloud Storage for Firebase** (see File storage) |
| D4 | Allowed phone country codes | **Those of the countries where the branches are** |
| D7 | Retention of rejected notices | **90 days** |

Design choice, open to change: D9 one default bank account, with an optional account per branch that overrides it.
With only the default filled in, every branch shows the same account.

## Dependencies and order

1. The member app does not exist yet; its technology needs confirming (Flutter was chosen on 2026-12-02 for the
   platform project).
2. CI is blocked by GitHub billing, and merging and deploying are frozen until the owner approves.
3. Build order after approval: storage and settings, then the registration API and dashboard screen, then member
   sign-in with S1–S6, then the member app screens.

## Out of scope

Online payment gateways, phone OTP, Firebase sign-in, push notifications, SMS or WhatsApp to the applicant.
