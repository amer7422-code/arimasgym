// Firebase web client for the ARIMAS GYM project (FB-001).
//
// These values identify the Firebase project to Google; they are not secrets. Firebase Auth checks the
// calling domain against the project's authorized domains, and the NestJS API must verify every ID token
// with firebase-admin before it trusts it. Roles, branches and money stay in PostgreSQL.
//
// Nothing imports this module yet, so the production bundle does not load Firebase. Wiring it into a
// sign-in screen waits for the FB-001 spec approval (account linking, CSP and COOP changes).
//
// We depend on @firebase/app and @firebase/auth (the modules the `firebase` package re-exports) rather than
// `firebase` itself: the umbrella package also installs Firestore, which pins a vulnerable @grpc/grpc-js and
// fails the CI dependency audit. Keep both versions in step with one `firebase` release.
import { initializeApp, getApps, type FirebaseApp, type FirebaseOptions } from '@firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from '@firebase/auth';

export const firebaseConfig: FirebaseOptions = {
  apiKey: "AIzaSyDMkzg8WPuoAmQ4i7DKeDmMhoBhlpFex44",
  authDomain: "arimasgym.firebaseapp.com",
  projectId: "arimasgym",
  storageBucket: "arimasgym.firebasestorage.app",
  messagingSenderId: "1025143007691",
  appId: "1:1025143007691:web:05b808027b287c87cb6e4e",
};

let auth: Auth | undefined;

function firebaseApp(): FirebaseApp {
  return getApps()[0] ?? initializeApp(firebaseConfig);
}

/** Firebase Auth, created on first use so pages that never sign in with Firebase never start it. */
export function firebaseAuth(): Auth {
  auth ??= getAuth(firebaseApp());
  return auth;
}

/** Google provider that always shows the account chooser, so staff on shared devices pick the right account. */
export function googleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}
