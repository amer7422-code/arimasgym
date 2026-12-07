# Owner Account Bootstrap Runbook

**Scope:** create the first OWNER user in one explicitly selected ARIMAS GYM environment.  
**Safety:** never paste a database URL or password into chat, source control, an issue, or a CI log. Development and production databases must be distinct and verified before running the command.

## Preconditions

1. Confirm the target environment and its database identity out of band.
2. Confirm the service is running the intended commit and the schema migrations are already applied.
3. Confirm an encrypted backup and a tested restore path exist before production data is introduced.
4. Have a one-time strong password ready. The CLI requires at least the configured minimum password length and stores only a password hash.
5. Use the OWNER phone in international E.164 format. The CLI normalizes it.

## Run from the target environment's private shell

The application build must already have produced `dist/cli/create-owner.js`. In the Render Shell for the exact service/environment (or the isolated development runtime), use a hidden password prompt so the password is not typed into the shell command or shell history:

```bash
export OWNER_PHONE='+249922227422'
read -rsp 'Temporary OWNER password: ' OWNER_PASSWORD
printf '\n'
export OWNER_PASSWORD
node dist/cli/create-owner.js
unset OWNER_PASSWORD
```

If the CLI reports that an OWNER already exists or the phone/email is already taken, stop. Do not bypass the guard or edit the database manually.

## First login

1. Sign in using the OWNER phone and temporary password over HTTPS.
2. The bootstrap CLI sets `mustChangePassword=true`; the first authenticated session must complete the password-change flow.
3. Set a new unique password and confirm the session is refreshed/re-authenticated as required.
4. Verify the OWNER assignment has organization-wide scope (OWNER with null branch assignment) and that the audit event `OWNER_CREATED` exists.
5. Do not copy passwords, tokens, database URLs, or OTP values into logs or support messages.

## Development and production separation

Run the procedure independently in development and production, each from that environment's own shell and database connection. Never reuse a production `DATABASE_URL` for development or point a development bootstrap at the production database. A repository-level secret named `DATABASE_URL` is not proof of which environment it targets; confirm the actual environment mapping before executing.

## Recovery

The CLI is intentionally one-shot and serializes concurrent attempts. If a user is created but first login fails, investigate authentication configuration and audit records. Do not delete or recreate the OWNER row blindly; use a reviewed password-reset/admin recovery process.
