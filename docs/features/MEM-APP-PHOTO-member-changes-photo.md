# MEM-APP-PHOTO: a member changes their photo from the member app

Owner request of Dec 17: "ضيف امكانية تغير صورة العضو من تطبيق العملاء لاحقا" (let the member change their photo
from the customer app later).

## What is built

| Item | Status |
|---|---|
| Setting | Built: Settings → Customers and registration → Registration and identity, "Members may change their photo in the member app". Off until the owner turns it on (`subscription_settings.member_photo_self_service`). |
| Member app API | Built: `GET /member/me/photo` (404 when none) and `PUT /member/me/photo` with the same picture format staff upload (PNG, JPEG or WebP data URL). Refused with 403 while the setting is off or the membership is not active. At most 10 changes a minute. `GET /member/me` returns `hasPhoto` and `canChangePhoto`, so the app knows whether to show the button. |
| Linked to the rest | The picture is the same one staff see on the member profile, the add-member flow and at the door. Each change is audited as `MEMBER_PHOTO_UPDATED` with `source: member_app`, made by the member. |
| Member app screens | Not built: the member app (Flutter) does not exist yet; only its API does. |

## Not built

- Staff approval before a new photo replaces the old one.
- An alert to staff when a member changes their photo.
