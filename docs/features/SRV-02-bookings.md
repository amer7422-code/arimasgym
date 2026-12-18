# SRV-02 — Service bookings with payment

Services and bookings, phase 2 of 4. Owner approval: plan and all eight recommendations on 2026-12-17,
"اعتمد التوصيات". Builds on SRV-01 (the services catalogue and free services in packages).

Owner rules that apply: every part is linked to the rest of the app, and every field and button can be shown,
hidden or made required from Settings. The whole section stays off until the owner turns services on.

Owner requests during the phase (2026-12-18):
- "اظهر الزر في الداشبورد بنفس هوية التصميم الحالية لا تظهر الا لمن لدية الصلاحية": two dashboard cards, «الخدمات»
  and «الحجوزات», in the dashboard's own style, each shown only to staff who may open its page.
- "لا داعي ان تظهر في القائمة الجانبية": services and bookings are no longer in the sidebar; the cards open them.

## Owner decisions applied
1. When payment is taken is a Settings rule (`paymentAtBooking`). Default off: pay at arrival, and a booking may
   wait unpaid until then. On: the whole amount is paid when booking.
2. A free unit from a package is held when booking (`reserved`), used when the booking is completed or marked a
   no-show, and given back when the booking is cancelled.
3. A paid booking is cancelled by the manager (`service.booking.refund`): a credit note, then the money back for a
   walk-in, or for a member when asked; otherwise it stays on the member's balance.
5. A booking made in the member app (phase 4) starts as PENDING and waits for reception to confirm it.
6. Roles: owner and branch manager everything; reception views, books, cancels unpaid bookings and completes; the
   specialist (TRAINER) sees and completes only their own bookings.
7. A walk-in is recorded as a lead at the branch (source "service booking"); the same phone reuses the open lead.
8. Booking revenue goes to the new ledger account 4200 "Service revenue".

## What it adds

### Data (migration `20261218090000_srv_02_bookings`)
- `service_bookings`: number `BK-{branch}-NNNNNN`, branch, service, member or lead (exactly one), specialist,
  start, end and the time kept free after it, status (PENDING, CONFIRMED, COMPLETED, CANCELLED, NO_SHOW), source
  (RECEPTION, MEMBER_APP), the subscription a free unit comes from, price, discount, total, currency, note, and who
  confirmed, completed or cancelled it and when. Checks keep the money consistent (total = price − discount; a free
  unit is a member's and costs nothing) and the times in order.
- `service_specialists`: who gives a service. None listed: anyone working at the branch.
- `subscription_service_balances.reserved`: units held by open bookings; used + reserved never passes the total.
- `invoices.service_booking_id` (source SERVICE_BOOKING) and `payments.service_booking_id`.
- `service_uses.booking_id`: a use made by completing a booking. It cannot be undone from the member file.
- Ledger account 4200 and five permissions in `permission_catalog`.

### Permissions (all branch level)
| Code | Default roles |
|---|---|
| `service.booking.read` | Owner, branch manager, receptionist |
| `service.booking.own` | Owner, trainer |
| `service.booking.manage` | Owner, branch manager, receptionist |
| `service.booking.complete` | Owner, branch manager, receptionist |
| `service.booking.refund` | Owner, branch manager |

### Free times
A service's times come from the branch opening hours (a branch with none is open all day), its closures, the
interval between starts and the session length. A time is full when its capacity is taken, past when it has
started, and busy when the chosen specialist has another booking then (the minutes kept free count).

### Money
- Invoice on booking when the total is above zero (Dr 1100 receivables, Cr 4200).
- Payments (up to five parts, cash needs an open cash drawer) are allocated to that invoice; they must add up to the
  whole amount, at booking or later.
- Completing needs the booking paid; a no-show that was not paid is credited, so nobody owes it.
- Cancelling issues a credit note; refunds follow decision 3.

### Settings > الخدمات والحجوزات
New switches, all on by default: the bookings dashboard card, the discount, split payment, walk-ins and the
package's free unit on the booking form. New fields: the specialist and the note on the booking form (hidden,
optional or required). New rule: pay when booking (off).

### Screens
- Dashboard: «الخدمات» (active services, quick-action services) and «الحجوزات» (today, upcoming).
- `#/services/bookings`: the day's bookings with filters, new booking, confirm, pay, done, no-show, cancel.
- Service list: «الأخصائيون» to choose who gives a service.
- Member file: the member's upcoming and recent bookings; balances show units held for bookings.

## Not in this phase
Notifications and WhatsApp reminders, the freeze-days service, reports and HR links (phase 3); the member app
(phase 4); waiting lists, repeating bookings, rooms, session packs and commission (later).

## Rollback
See the header of the migration: drop the new tables and columns, restore the old checks and the use trigger,
and remove account 4200 and the five permission codes.
