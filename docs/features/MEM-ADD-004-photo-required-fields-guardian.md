# MEM-ADD-004: member photo, required details, guardian packages and the dashboard button

Owner request of Dec 17 (with screenshots of the add-member screen). Builds on MEM-ADD-001 to MEM-ADD-003.

## 1. What is built

| Item | Status |
|---|---|
| Member photo | Built: on the add-member screen (top of step 1), on quick registration and on the member profile. Upload a file, drag and drop, or take a picture with the camera (the browser camera, or the phone's own camera screen when the browser camera is not available). The picture is shrunk in the browser to at most 480 px and about 90 KB, then stored as a PNG, JPEG or WebP data URL in its own table |
| Settings section "العملاء والتسجيل" | Built (owner request, Dec 17 12:12): a new settings group with "التسجيل والهوية", which holds every registration rule (photo, identity, gender, birth date, emergency contact, guardian under 18). These rules moved there from the subscription settings page, which now points to the new place and saves only its own fields. The other items of the owner's reference screenshots (customer app security, training and sessions, freelance trainer and guest passes, name of three words, OCR) are not built |
| Required and optional details | Built: the registration section sets each of photo, identity document, gender, birth date and emergency contact as required or optional. Name and phone stay always required. A missing required detail is a registration rule that a holder of `member.identity.override` can pass with a written reason, like the identity rule |
| Guardian folded | Built: the guardian card is folded by default. It opens, with the name and phone marked required, when the chosen package needs a guardian or when the member is under 18 and the minors rule is on. When the package needs it, the card also shows on step 2 right under the package |
| Package needs a guardian | Built: a new option on the package form, "تتطلب بيانات ولي الأمر". Selling such a package (on registration or from the profile) needs a guardian's name and phone whatever the age; it is not overridden, like the package's age and gender rules |
| Add member on the dashboard | Built: an "إضافة عضو" button under the welcome banner for staff with `member.write`, opening `#/members/new` |
| Installment and overdue policy (screenshots 3 to 6) | Not in this part: it is a later phase of its own (subscription settings, "الأقساط والمديونية") |

## 2. Permissions

No new permission. Seeing the photo follows `member.read` and the member's branch scope; adding, changing or removing it needs `member.write`.

## 3. Data

- `subscription_settings`: `require_photo`, `require_gender`, `require_birth_date`, `require_emergency_contact` (all false by default, so nothing changes until the owner turns one on).
- `plans.guardian_required` (false by default).
- `member_photos` (one row per member, removed with the member): `image` (data URL, checked by the database for format and at most 120000 characters), `updated_by_id`, `updated_at`.

The photo is never copied into audit rows or outbox events. Drafts do not keep the photo. A save that got no answer keeps the photo in that staff member's browser (removed at logout or once saved), so the same save can be sent again unchanged.

## 4. API

| Method and path | Permission | Notes |
|---|---|---|
| `GET /members/{id}/photo` | `member.read` | `{ image, updatedAt }`; 404 when none |
| `PUT /members/{id}/photo` | `member.write` | `{ image }`; audit `MEMBER_PHOTO_UPDATED` |
| `DELETE /members/{id}/photo` | `member.write` | `{ removed }`; audit `MEMBER_PHOTO_REMOVED` when one was removed |
| `POST /enrollments`, `POST /members` | as before | optional `member.photo` / `photo` |
| `GET /members/{id}` | as before | new `hasPhoto` |
| `PUT /subscription-settings` | as before | the four new `require*` fields |
| `POST /plans`, `PATCH /plans/{id}` | as before | `guardianRequired` |

New rule codes: `PHOTO_REQUIRED`, `GENDER_REQUIRED`, `BIRTH_DATE_REQUIRED`, `EMERGENCY_CONTACT_REQUIRED` (overridable, checked only when a member is added) and `PLAN_GUARDIAN_REQUIRED` (not overridable).

## 5. Known limits

- Converting a lead to a member uses the same registration rules but has no photo, details or override reason of its own, so it is refused while a required photo or detail is on, as it already is for a required identity. Staff can add the member from the add-member screen instead.
- The photo is not yet shown at the reception check-in screen or in the member app.
