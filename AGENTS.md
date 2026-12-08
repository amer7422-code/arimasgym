# Agent instructions

## Firebase work

- For every task involving Firebase Authentication, Firestore, Firebase Admin SDK, Firebase CLI, Security Rules, indexes, App Check, or Firebase deployment, first look for and use the appropriate Firebase agent skills.
- Install/update the Firebase agent skills for Codex with:
  `npx skills add firebase/agent-skills --agent=codex`
- Read and follow the relevant installed skill instructions before changing Firebase-related code or configuration. Do not substitute assumptions for the skill guidance.
- Existing Firebase project: `arimasgym`.
- Existing Firebase Web App ID: `1:1025143007691:web:05b808027b287c87cb6e4e`.
- Never commit service-account JSON, private keys, OAuth client secrets, `.env` files, or production credentials. Use environment/secret management.
- Do not enable production authentication providers, deploy rules, migrate production data, or change production secrets without explicit approval and verified project access.
- Preserve server-side authorization. Firebase Authentication establishes identity; it does not grant ARIMAS GYM roles, permissions, or branch access by itself.
