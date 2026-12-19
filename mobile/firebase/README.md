# Firebase config for the mobile apps

These files were fetched from the Firebase project `arimasgym` with `npx -y firebase-tools@latest apps:sdkconfig`.
They identify the project to the Firebase SDKs; they are not secrets. Do not edit them by hand: fetch them again
when an app setting changes.

| File | Firebase app | ID |
|---|---|---|
| `android/google-services.json` | ARIMAS GYM Android, `1:1025143007691:android:32099b090a46508ccb6e4e` | package `com.arimasgym.app` |
| `ios/GoogleService-Info.plist` | ARIMAS GYM iOS, `1:1025143007691:ios:7fefd062df5fe475cb6e4e` | bundle `com.arimasgym.app` |

The mobile app code does not exist in this repository yet. When it does:

- Android: copy `google-services.json` into the app module (`app/google-services.json` in a native project,
  `android/app/google-services.json` in Flutter or React Native).
- iOS: add `GoogleService-Info.plist` to the Xcode target and register its `REVERSED_CLIENT_ID` as a URL scheme.
- Google Sign-In on Android needs the SHA-1 and SHA-256 fingerprints of every signing key (debug, upload and
  Play app signing) registered with `npx -y firebase-tools@latest apps:android:sha:create`. Fetch
  `google-services.json` again afterwards.

See `docs/features/FB-001-firebase-auth.md` for how Firebase sign-in connects to the API.
