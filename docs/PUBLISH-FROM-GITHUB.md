# Publishing an image built on GitHub

**Status: a proposal. Nothing uses it until the owner approves the switch below.** Written 2026-12-25, after Render refused the
build of `6fa1b61c` because the workspace had used its 500 build minutes for the month.

## What changes

| Step | Today | With the image |
|---|---|---|
| Build | Render, on every commit to `main`, from its monthly minutes | GitHub, after `ci` ends well on `main`; free for a public repository |
| Trial before publishing | None | The image starts on an empty database with 512 MB and answers `/health/ready` and `/admin/` |
| Publish | Render, from the commit | Render pulls the image it is told to run, by digest |
| Migrations | `scripts/migrate-deploy.cjs` when the server starts | The same: **merging a migration still applies it to production** |
| Going back | Render's rollback | Deploy an earlier image; it needs no build either |

Files: `Dockerfile`, `.dockerignore`, `.github/workflows/publish-image.yml`. The service's variables stay in Render. The image holds
the compiled code and the public repository's files, and no secret: `.dockerignore` lets in only what the build needs.

## Not confirmed yet

Render's pages describe services that run a ready image, and list the build and pre-deploy commands as what uses minutes. They do
not say outright that:

1. a ready image uses no build minutes, or still deploys in a month whose minutes are used up;
2. it works on the free plan;
3. the present service can be changed from the repository to an image, keeping its address, domains and variables.

So it is tried on a separate free service first, never on the live one.

## Steps, each with the owner's approval

1. **Merge this change.** The first run on `main` builds the image and puts it in GitHub's registry. Render is not told, because
   `RENDER_DEPLOY_HOOK_URL` is not set.
2. **Let Render read the image.** A new package starts private. Either the owner makes it public in GitHub (the repository already
   is), or gives Render a token that can only read packages.
3. **Try it on a separate free service** that runs the image with no `DATABASE_URL`, so it cannot reach production, and with the
   start command `node dist/main`, so no migration is tried. It needs a `JWT_ACCESS_SECRET` of its own, not the live one.
   `/health/live` answering 200 settles points 1 and 2. Delete it the same day: every free service draws on the same 750 hours
   a month, and Render suspends them all when those run out.
4. **Take a fresh backup**, then change the live service to the image in Render's dashboard. If the dashboard does not offer it, stop:
   a new service would mean moving the domains and the variables, which is a separate decision.
5. **Add the service's deploy hook** to the repository's secrets as `RENDER_DEPLOY_HOOK_URL`. The address is a password: it goes
   into GitHub's secrets page only, never into a file, an issue or a chat.
6. **Check** `/health/ready`, the server's log and the migrations table, then update `render.yaml` and
   `docs/RENDER-READINESS-VERIFICATION.md`.

Changing the live service back to the repository needs a Render build, so it is only possible while there are minutes left. An
earlier image is the way back that always works.

## Afterwards

- Old images stay in the registry. Public packages are free; remove the oldest now and then.
- The Node version stands in `Dockerfile`, `ci.yml` and `render.yaml`: change the three together.

References: [free services](https://render.com/docs/free), [build pipeline](https://render.com/docs/build-pipeline),
[ready images](https://render.com/docs/deploying-an-image).
