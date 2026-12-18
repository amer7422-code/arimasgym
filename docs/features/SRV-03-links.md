# SRV-03 — Services linked to the rest of the app

Services and bookings, phase 3 of 4. Owner approval: plan and all eight recommendations on 2026-12-17,
"اعتمد التوصيات". Builds on SRV-01 (catalogue, free services in packages) and SRV-02 (bookings with payment).

Owner rules that apply: every part is linked to the rest of the app ("يجب ان يترابط النظام مع بعضه هذه قاعده"), and
every field and button can be shown or hidden from Settings ("اجعل كل زر قابل للتخصيص"). Nothing here works while
services are off in Settings > الخدمات والحجوزات, and every WhatsApp message added here starts off.

## Owner decisions applied
4. A freeze-days service raises the subscription's freeze limit (`subscriptions.max_freeze_days`) by the service's
   days, whether it comes free in a package or is sold on its own.
5. A booking made in the member app waits for reception (the bell now says so).
6. A specialist sees only their own bookings; a specialist on approved leave is never offered.

## What it adds

### Data (migration `20261218120000_srv_03_links`)
- `service_sales`: a freeze-days service sold on its own: branch, service, member, subscription, days added, price,
  discount, total, currency, its invoice (exactly when the total is above zero), who sold it and when. Checks keep
  the money consistent and the days between 1 and 365.
- `service_uses.freeze_days_added`: the days an included freeze-days use added, so undoing it takes back exactly
  those days. Part of the append-only check on uses.
- `invoices.source` gains SERVICE_SALE (revenue to account 4200, like bookings).
- WhatsApp template category BOOKING and automation triggers BOOKING_CONFIRMED and BOOKING_REMINDER.
- Two permissions in `permission_catalog`: `service.sell` and `notify.bookings`; the staff alert preferences' kind
  check accepts `bookings`.

Rollback: drop `service_sales` and `service_uses.freeze_days_added` (no rows elsewhere depend on them); the enum
values and catalogue rows can stay. Subscriptions keep any freeze days already added.

### Freeze days
- Recording an included freeze-days use adds the service's days to the subscription's freeze limit. Undoing it
  takes them back, and is refused with `FREEZE_DAYS_USED` when the member already froze into those days.
- `POST /subscriptions/:id/freeze-days` (`service.sell`, idempotent) sells a freeze-days service for a running or
  frozen subscription at the branch: an invoice, payments in full (split up to five when split payment is shown,
  cash needs an open drawer as everywhere else), the raised limit, an audit entry SERVICE_SOLD and an outbox event
  `services.sale.created`. A discount needs the booking discount button and `discount.apply`.
- Member file: «أيام تجميد إضافية» card with «بيع أيام تجميد». Settings button `freezeSale` (shown by default).

### Specialists on leave
- Free times with a chosen specialist show `SPECIALIST_AWAY` on a day their approved leave covers (HR-LEAVES-04),
  and booking that specialist then is refused.

### Bell («حجوزات الخدمات»)
- `bookings.waiting_confirmation`: app bookings at the branch waiting for reception, with their count.
- `bookings.not_marked`: today's confirmed bookings whose time has ended without done or no-show.
- Shown to staff with `service.booking.read` who receive `notify.bookings` (Roles group «الإشعارات والتنبيهات»;
  default on for branch manager and reception). Each opens #/services/bookings.

### WhatsApp
- Template category «حجوزات الخدمات» with {service_name}, {booking_date}, {booking_time}, {specialist_name} plus
  the member and club values.
- «تأكيد حجز خدمة»: sent when a member's booking is confirmed (booked at reception, or an app booking confirmed).
- «تذكير بموعد الخدمة غداً»: at the sending hour, to members with a confirmed booking the next day.
- Both start off and follow the usual consent and stop-word rules. Walk-ins get no messages.

### Report
- `GET /service-bookings/report?branchId&from&to` (`report.view` and `service.booking.read`, at most three months):
  bookings by status, by service (bookings, done, net revenue) and completed sessions per specialist, net service
  revenue (invoices less credit notes), free units used, and freeze-days sales.
- «تقرير الحجوزات» on the bookings page. Settings button `bookingsReport` (shown by default).

## Permissions
| Permission | Level | Owner | Branch manager | Reception | Accountant | Trainer |
|---|---|---|---|---|---|---|
| `service.sell` | branch | ✓ | ✓ | ✓ | — | — |
| `notify.bookings` | branch | ✓ | ✓ | ✓ | — | — |

## Not in this phase
- Member app booking screens and API (phase 4).
- HR links beyond leave: commission for specialists, payroll effect of sessions.
- Waiting list, recurring bookings, rooms, session packs.

## Tests
- `test/service-links.e2e-spec.ts`: included freeze use and its undo, refusal once the days were used, the sale
  (permissions, payments in full, discount rules, Settings button), leave → SPECIALIST_AWAY, outbox event and bell,
  report access and totals.
