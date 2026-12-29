# ARIMAS GYM — Member App Screen Map

> **Freshness notice — 29 December 2026:** The current audited main baseline is `6fa1b61cb8116399e3fdd94e74e4875ab7a89cec`. This map remains a proposed native-client screen inventory; API existence does not mean a Flutter/native Member App exists or is deployed. Verify each API and OTP provider configuration against current code and environment evidence before describing a member workflow as available.


**Document ID:** DOC-010 · **Baseline:** `main @ ba72bb65b92f78789d67a86696c1c57d04733ff8`  
**Status:** Member API exists; Flutter/mobile client is not present in this repository.

> **Current API delta:** member notification inbox and service-booking endpoints exist on main. Their presence does not mean a native app or production delivery provider exists.

## 1. Current member API

- `POST /member/auth/otp/request`: phone input; generic `sent_if_member` response prevents member enumeration.
- `POST /member/auth/otp/verify`: six-digit OTP; returns MEMBER token pair.
- `POST /member/auth/refresh`, `POST /member/auth/logout`.
- `GET /member/me`: member number/name/phone, home branch, home-currency balance and up to 10 non-cancelled subscription summaries.
- `GET /member/me/qr`: signed single-use QR; 60-second TTL.
- `GET /member/me/visits`: latest 50 allowed/OK visits.
- Notifications: `GET /member/notifications`, `GET /member/notifications/unread-count`, `PATCH /member/notifications/read-all`, `PATCH /member/notifications/{id}/read`.
- Services/bookings: `GET /member/services`, `GET /member/services/{id}/specialists`, `GET /member/services/{id}/availability`, `GET /member/service-bookings`, `POST /member/service-bookings`, `POST /member/service-bookings/{id}/cancel`.

OTP TTL is 5 minutes, max attempts 5, max 5 requests per phone/hour plus HTTP throttling. Production sender is disabled until a real provider is approved and configured.

## 2. Proposed screen map

| Screen ID | Screen | API | Data/actions | Current status |
|---|---|---|---|---|
| MAPP-001 | Welcome / phone login | `POST /member/auth/otp/request` | Phone input; generic response; rate-limit/provider errors | API only; no Flutter screen |
| MAPP-002 | OTP verification | `POST /member/auth/otp/verify` | Six-digit code; secure token storage | API only; production delivery absent |
| MAPP-003 | Member home | `GET /member/me` | Identity, branch, balance+currency, subscription summaries | API only |
| MAPP-004 | Entry QR | `GET /member/me/qr` | Display token and expiry; refresh before expiry | API only |
| MAPP-005 | Visit history | `GET /member/me/visits` | Up to 50 visits with time and branch | API only |
| MAPP-006 | Profile | `GET /member/me` | Read-only profile summary | API only; no profile-update endpoint |
| MAPP-007 | Subscription summary | `GET /member/me` | Plan, dates, state, remaining sessions, branch access | Partial API data; no member renewal/freeze API |
| MAPP-008 | Payments / receipts | None | No member payment/receipt API | Not implemented |
| MAPP-009 | Services / booking | `GET /member/services*`, `GET /member/service-bookings`, `POST /member/service-bookings`, cancel | Service discovery, specialists, availability and member booking/cancellation; no general classes/waitlist API is implied | Member API exists; no Flutter screen/client |
| MAPP-010 | Notifications / support | `/member/notifications*` | Member inbox, unread count, mark read/read all; support/messaging workflow is separate | Notification API exists; no Flutter screen/client; outbound delivery/provider readiness remains unverified |

## 3. Security and UX requirements for Flutter

- MEMBER audience only; staff tokens/credentials must never be stored in the member app.
- Secure platform storage for tokens; never log OTPs, tokens or QR payloads.
- Generic OTP request result; rate-limit feedback without revealing whether a phone is a member.
- Logout revokes the member refresh family and clears secure storage.
- QR is short-lived and single-use; cached screenshots are not offline credentials.
- Current APIs are read-only except authentication. The client cannot grant access, change subscription dates/prices, collect payments or alter ledger records.
- Show balances with currency; never combine different currencies.
- Arabic RTL and English LTR, accessibility, privacy-safe notifications and loading/error/empty states are required.

## 4. Navigation proposal

`Login → OTP Verify → Home`, with `Home`, `QR`, `Visits`, `Profile` tabs. Subscription summary remains on Home until a dedicated member-scoped detail contract exists. Payment, booking, workout, nutrition, messaging and profile editing stay hidden until backend APIs and workflows exist.

## 5. Delivery dependencies

1. Approve and verify production OTP provider.
2. Complete API response DTOs/versioning (DOC-008).
3. Build Flutter client with secure storage, RTL/LTR, accessibility and device tests.
4. Add profile update, payment/receipt and booking backend workflows before showing those actions.
5. Complete privacy, security, support and app-store release checks.

No MAPP screen is implemented until a Flutter workspace, real API calls, loading/error states and device tests exist.
