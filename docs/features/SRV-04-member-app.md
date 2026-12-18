# SRV-04 — Booking services in the member app

Services and bookings, phase 4 of 4. Owner approval: plan and all eight recommendations on 2026-12-17,
"اعتمد التوصيات" (recommendation 5: a booking made in the member app waits for reception to confirm it).

Owner rules that apply: every part is linked to the rest of the app, and every field and button can be set from
Settings. Booking in the app is a new Settings rule and starts **off**.

## What it adds

### Settings (Settings > الخدمات والحجوزات)
- `memberAppBooking` «الحجز من تطبيق العضو» — off by default. While off, every member booking route answers 409
  `APP_BOOKING_OFF`.
- `memberAppCancel` «إلغاء العضو لحجزه من التطبيق قبل الفوترة» — on by default; only matters once app booking is on.
- The booking form rules apply in the app too: specialist and note fields (hidden, optional, required) and the free
  unit button. Which services show in the app is each service's own «إظهار في تطبيق العضو» switch (SRV-01).

### Member API (member token)
| Route | What it does |
|---|---|
| `GET /member/services` | Services shown in the app at the member's home branch: price there and free units left in their packages |
| `GET /member/services/:id/specialists` | Who gives the service (empty when the specialist field is hidden) |
| `GET /member/services/:id/availability?date&specialistId` | Free times, from today to 30 days ahead |
| `GET /member/service-bookings` | The member's bookings: upcoming and the last 60 days |
| `POST /member/service-bookings` | Book (idempotent): status PENDING, source MEMBER_APP; a free unit is held at once |
| `POST /member/service-bookings/:id/cancel` | Cancel an own upcoming booking that is not invoiced yet; a held unit comes back |

Limits chosen for this phase (no owner decision yet; easy to change): the member's home branch only, up to 30 days
ahead, at most 3 upcoming app bookings per member, and the member must be active.

### Reception
- App bookings arrive as «من التطبيق», waiting; the bell shows them (SRV-03).
- Confirming issues the invoice (account 4200) for a paid booking. With the rule «الدفع عند الحجز» on, the payment is
  taken in the same step (the confirm button opens the payment form); otherwise the member pays at arrival as usual.
- Once invoiced, a booking is cancelled at reception, where the money is handled; the app refuses with
  `CANCEL_AT_RECEPTION`.
- WhatsApp «تأكيد حجز خدمة» (SRV-03) goes out when reception confirms, if the owner turned it on.

### Data (migration `20261218150000_srv_04_member_app`)
- `service_bookings.created_by_id` may be empty, only for a member's app booking (check `service_bookings_created_by`).
- `service_bookings.cancelled_by_member`; the cancel check now accepts a cancel by the member (app bookings only).
- Rollback steps are in the migration header.

## Not in this phase
- The member app's own screens (the app is built separately; this phase is its API).
- Paying inside the app, booking at another branch, waiting list, recurring bookings.

## Tests
- `test/service-member-app.e2e-spec.ts`: off by default and member-only; listing, free times and the 30-day limit;
  a paid booking waits with no invoice and holds the slot; free unit held and returned on cancel; three-booking
  limit; confirm issues the invoice and takes the payment when the rule says so; invoiced bookings cancel at
  reception; the cancel switch.
