# FB-001 — Firebase Authentication

**Status:** Setup delivered; sign-in not wired. Waiting for owner approval at G0 (scope) and G3 (privacy, security).
**Last reviewed:** 2026-12-08

## Owner decisions already made

- Firebase Authentication handles sign-in with Email/password and Google.
- PostgreSQL stays the system of record. Roles, branch assignments, members, subscriptions and money do not move to
  Firestore. No Firestore database is created in this change; the Cloud Firestore API is not enabled in the project.
- Two audiences sign in: staff (admin dashboard) and members (member app).
- Web, Android and iOS apps are registered.

## Delivered in this change

| Item | State |
|---|---|
| Firebase project | `arimasgym` (number `1025143007691`), set as the default in `.firebaserc` |
| Web app | Existing app «Arimasgym», `1:1025143007691:web:05b808027b287c87cb6e4e` |
| Android app | «ARIMAS GYM Android», `1:1025143007691:android:32099b090a46508ccb6e4e`, package `com.arimasgym.app` |
| iOS app | «ARIMAS GYM iOS», `1:1025143007691:ios:7fefd062df5fe475cb6e4e`, bundle `com.arimasgym.app` |
| Sign-in providers | Email/password and Google, enabled with `firebase deploy --only auth` from `firebase.json` |
| Web SDK | `@firebase/app@0.16.7` and `@firebase/auth@1.13.11` in `frontend/` (the versions `firebase@13.4.0` ships); `frontend/src/auth/firebase.ts` creates Auth on first use. Nothing imports it yet, so the production bundle does not contain Firebase. |
| Mobile config | `mobile/firebase/android/google-services.json`, `mobile/firebase/ios/GoogleService-Info.plist` |

Why not the `firebase` package: it also installs Firestore, which pins `@grpc/grpc-js ~1.9.0`. That version has
two advisories fixed in 1.13.6 (GHSA-m9gg-hp2v-232j, high; GHSA-f596-whhp-79r4, low), so `npm audit --audit-level=moderate`
fails in CI. Auth does not need Firestore. If Firestore comes into scope later, recheck whether a `firebase` release
has moved to a fixed grpc-js before adding it; do not override the pin or weaken the audit step.

The Firebase web config and the mobile config files identify the project; they are not secrets. Protection comes
from the authorized-domain list, API key restrictions and server-side ID token verification below.

## Proposed design (needs G0)

Firebase replaces only the step that proves who the person is (today: staff password, member OTP). Everything after
that stays as SEC-004 defines it.

1. The client signs in with Firebase (Email/password or Google) and gets a Firebase ID token.
2. The client sends the ID token to a new exchange endpoint: `POST /auth/firebase/staff` or
   `POST /auth/firebase/member`.
3. NestJS verifies the token with `firebase-admin` (`verifyIdToken`): signature, `aud = arimasgym`,
   `iss = https://securetoken.google.com/arimasgym`, expiry, and `email_verified` for password accounts.
4. NestJS finds the User linked to the Firebase `uid`. No link means 401 with a neutral message; the API never
   creates a staff account from a Firebase sign-in.
5. NestJS issues the existing access and refresh tokens. `sessionVersion`, refresh rotation, reuse detection,
   role and branch checks, disable/enable and audit logging keep working unchanged, so disabling a user in
   PostgreSQL still ends access at once.

Data change: one nullable, unique `users.firebase_uid` column, plus an audit event for link and unlink. This is a
production migration and follows the migration process (Neon backup branch, rehearsal, owner approval).

### Linking a Firebase account to an existing User

Automatic linking by email is not allowed: whoever controls a matching email address, or a Google account using it,
would take over the staff or member account.

- **Staff:** link from a session that is already signed in with the current password. The staff member presses
  «Link Google / email sign-in», signs in with Firebase, and the client calls `POST /auth/firebase/link` with both
  the app access token and the Firebase ID token. The server binds the `uid` if the verified email matches the
  staff email on record. Unlink needs the same re-authentication. OWNER can remove a link for another user, with an
  audit reason.
- **Members (needs a decision):** members have phone numbers on record, not always emails. Options:
  (a) reception gives a one-time link code that the member enters after signing in with Firebase;
  (b) link only when the member's verified email equals an email reception recorded;
  (c) keep OTP for members and use Firebase for staff only.
  Recommendation: (a), because it works without emails and keeps reception in control of who gets access.

### Security and configuration changes this needs (G3)

| Change | Why | Who |
|---|---|---|
| Add `www.arimasgym.com` to Firebase Auth authorized domains | Sign-in from the production site is refused without it | Owner console change or approved CLI/API call |
| Restrict the browser API key (HTTP referrers `www.arimasgym.com`, `localhost`; only the Identity Toolkit and Token Service APIs) | Limits misuse of the public key | Owner, Google Cloud console |
| Enable email enumeration protection; set the password policy to at least 12 characters | Matches SEC-004 and stops account probing | Owner console change |
| CSP: `connect-src` adds `https://identitytoolkit.googleapis.com https://securetoken.googleapis.com`; `frame-src https://arimasgym.firebaseapp.com`; `script-src` adds `https://apis.google.com` | The SDK calls these hosts and loads the Google sign-in helper | Code change in `src/app.setup.ts` |
| `Cross-Origin-Opener-Policy`: `same-origin-allow-popups` on the sign-in page, or use the redirect flow | `same-origin` breaks the Google popup | Code change |
| Optional: serve `/__/auth/*` from `www.arimasgym.com` and set `authDomain` to it | Browsers that block third-party storage break the redirect flow | Owner decision; proxy route in NestJS |
| Backend credentials | `verifyIdToken` needs only the project ID. Revocation checks (`checkRevoked`) and account management need a service account key in Render as a secret | Owner creates and stores the key; never in the repo or chat |
| Android SHA-1/SHA-256 fingerprints | Google Sign-In on Android needs them | When signing keys exist |

### Interplay with existing rules

- **Staff MFA (SEC-004-D2):** TOTP for OWNER, BRANCH_MANAGER and ACCOUNTANT stays a release gate. Firebase TOTP MFA
  needs the project upgraded to Firebase Authentication with Identity Platform (billing). Decision needed: use
  Firebase TOTP, or keep TOTP in our API after the token exchange.
- **Member OTP (SEC-004-D3):** stays disabled in production until a provider is approved. Firebase phone sign-in is
  not enabled in this change; it is billed per SMS and needs its own abuse controls.
- **Password sign-in:** the current staff password login stays available until the owner decides to retire it.

## Open decisions for the owner

1. G0: approve the exchange design above, including the `users.firebase_uid` migration.
2. G3: member linking option (a), (b) or (c).
3. G3: Firebase TOTP (Identity Platform upgrade) or our own TOTP for privileged staff.
4. G3: approve the CSP and COOP changes, and who makes the console changes in the table.
5. Whether staff password login is retired after Firebase sign-in is live.

## Not in this change

No sign-in screen, no API endpoint, no migration, no CSP change, no Firestore database, no change to production
behaviour. The Firebase provider settings are live in the Firebase project but no production page calls them.
