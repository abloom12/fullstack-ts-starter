# Reproduce CI locally

Use the Node version from `.nvmrc` and the pnpm version from `package.json`.
From the root, run

```sh
pnpm install --frozen-lockfile
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm run setup
pnpm test:reset
pnpm check
pnpm test:deployment
```

Add `--with-deps` to the Playwright install on Linux hosts missing browser
libraries. Repeat the browser install after Playwright upgrades. GitHub Actions
runs the same checks on pull requests and pushes to the default branch.
The [web-only and mobile-only checks](customization.md#check-both-variants-as-a-starter-maintainer)
run in separate jobs so both results are available if one fails.

`pnpm check` checks formatting and package boundaries, runs the boundary
tests, removes old build outputs and asks Turbo to
lint, type-check, test and build the workspace. Playwright starts the compiled
server on port 4174 and the Vite preview on 4173. Override these ports with
`E2E_SERVER_PORT` and `E2E_WEB_PORT` respectively. Export `MAILPIT_UI_PORT`
if your Mailpit web port differs from 8025. Browser tests create local
accounts and follow verification links from Mailpit through the web proxy.
Turbo never reuses browser or integration test results.
Use `TURBO_FORCE=true pnpm check` to bypass cache reads for all tasks.

The mobile integration suite starts the compiled API on a temporary
loopback port. It runs the home screen in the iOS and Android Jest
environments with Node's real HTTP transport. Run it separately with
`pnpm exec turbo run test:integration --filter=@acme/mobile` after setup.

See the [root commands](../README.md#workspace-commands) to run one check or
apply formatting and lint fixes. No hooks or hosted accounts are required.

CI uses `pnpm test:setup` in place of `pnpm run setup`. This needs a fresh
checkout with no local env files, the default ports and port 4317 free, a
POSIX shell and curl. It verifies an account through Mailpit, saves a new
profile name and reruns setup. A fresh sign-in must return the saved profile
and the local settings and generated secret must stay unchanged. It also
checks invalid settings and a database outage, leaving services running
for Playwright.

Run `pnpm test:reset` separately to check a clean rebuild. It runs
`pnpm db:reset` in a disposable Compose project with its own ports and
volume, first on an empty database and then after saving a profile. The
old credentials must fail and the same email must work for a new user
with a different ID. It checks that migrations can run again after the
new profile is saved and removes the test services and volume on exit.

Start both checks with a clean `packages/db/drizzle` directory. They fail
if SQL or metadata differs from Git, including new untracked files.

The final [deployment smoke
test](deployment.md#smoke-test) builds and tests both images using a
separate disposable database.

## Package boundaries

Run `pnpm check:boundaries` for a quick check of
[ADR 0004](adr/0004-keep-business-rules-in-core.md). It checks manifests
and source files under `apps/*/src` and `packages/*/src`. Runtime checks
follow literal imports, re-exports, dynamic imports and `require` calls
from production code and the core domain entry point. Tests and
declarations are excluded as starting points.

The checker uses TypeScript for relative paths. It identifies public
barrels from explicit package exports and maps their default targets
from `dist` back to `src` even before the first build. Private barrels,
aliases, platform-specific exports, computed module names and built
bundles are outside its scope. Run `pnpm test:boundaries` to exercise the
rules in temporary workspaces.

- Across packages, use public entry points. Within a package, import from
  the defining file. A root entry point can re-export the domain entry
  point and an entry point test can exercise it.
- Keep database access behind services in the API. This includes indirect
  imports of the database package, `pg` and `drizzle-orm`. Keep both drivers
  out of the API's runtime dependencies. Core can use only Zod at runtime
  and can use development tools in tests.
- In web and mobile, import shared values from `@acme/core/domain` and use
  `import type { AppRouter } from '@acme/api'`. With `verbatimModuleSyntax`,
  `import { type AppRouter }` can still load the API at runtime.

## Parallel Git worktrees

Run preparation at the linked root with Git, the Node.js version in
`.nvmrc`, the pnpm version in `package.json` and a running Docker Engine
with Compose. If your shell defaults to another Node.js version, use
`nvm install && nvm use` or put the pinned runtime first on `PATH`.
Select it in each new terminal. Use a clean shell without exported
Compose, database, mail, app or test settings. Never copy another
checkout's env files.

Create a linked worktree from the requested integration branch or commit.
Use a path outside the primary checkout. For example, from the primary
checkout with `main` as the integration branch, run

```sh
git worktree add -b ticket-42 ../ticket-42 main
cd ../ticket-42
node scripts/worktree.mjs prepare main
```

Preparation verifies that the requested commit is in the current history,
installs from the frozen lockfile and runs `pnpm run setup`. It leaves
your branch and local edits in place. Each worktree gets its own Compose
project, PostgreSQL volume, Mailpit inbox and loopback ports. Use
`pnpm dev` and open the printed web origin. Check `/health/ready` on
the printed API origin for HTTP 200 and `{"ready":true}`. Check
`/api/trpc/status` on the web origin for HTTP 200 and
`Connected to the API` in `result.data.message`. Run
`pnpm test:integration` or install Chromium as above and run
`pnpm test:e2e` in each worktree. Playwright uses the ports in
`apps/web/.env`. The deployment smoke test reuses that worktree's test
web port, so run it after Playwright finishes.

To verify isolation, repeat the example with a different branch and
directory. Keep both dev servers running. Use separate browser profiles
because localhost cookies span ports. Register in one worktree, check
that only its Mailpit inbox receives the email and verify the account.
Sign-in with the same credentials should fail in the other worktree.
Run the browser suites concurrently. After cleaning up the first worktree,
check readiness and the web proxy in the second and any running primary
checkout again. Both requests should still return HTTP 200 with the
same responses. The cleaned worktree's stopped servers should refuse
connections.

Preparation pins `COMPOSE_FILE=docker-compose.yml` so local override
files cannot add services. Remove conflicting `DATABASE_URL` settings
from `packages/db/.env` after backing them up. Local Mailpit requires
`SMTP_SECURE=false` and no SMTP credentials. Run
`sh scripts/test-worktree.sh` to exercise conflict handling and cleanup
in a disposable linked checkout.

Stop the worktree's app and test processes before preparing again. Leave
Compose running. If preparation fails, fix the reported prerequisite or
configuration and repeat the same command. Preparation fills in missing
settings and reports conflicts. Back up conflicting values and remove
only the reported keys to let preparation supply them. Free any assigned
port taken by another process before retrying. The project name and
ports are recorded in Git's private directory for that worktree.
If the integration branch advanced, merge it first or pass the original
base SHA. Use `pnpm infra:down` to stop services while keeping data.

Stop the worktree's app and test processes. From that linked root run

```sh
node scripts/worktree.mjs cleanup
```

This deletes that worktree's Compose services and **erases its database**.
It is safe to repeat. It keeps env files, source edits, the branch and the
worktree. Only after cleanup and saving your work, return to the primary
checkout and use `git worktree remove ../ticket-42`.

## Check a fresh checkout

Follow [the first run](../README.md) without provider credentials.
Register and verify through Mailpit, then sign in with the same account
in a second browser profile. Save a new name in the first and reopen
**Edit profile** in the second. Stop the apps, change a local setting
such as `LOG_LEVEL` in `apps/server/.env`, rerun setup and restart dev.
Confirm the setting and saved name survived. Revoke the other session
in **Manage sessions**. Refresh there and check for a sign-in prompt.
Finish with [password recovery](#password-recovery).

Try the journey at 320px and desktop widths, in both system themes.
Use Tab and Shift+Tab to check focus and Enter to submit. With a screen
reader, check field labels, invalid input descriptions, error alerts and
save confirmations. Disconnect the API, then restart it and retry.
Automated accessibility assertions cover semantics. Check actual speech
and focus on the platforms you support.

## Local services and recovery

`pnpm run setup` creates missing `.env` files from the adjacent examples.
Keep secrets in `apps/server/.env`. Only public values belong in
`VITE_*` or `EXPO_PUBLIC_*`. For an invalid setting, compare the named
key with its example. Remove the local `BETTER_AUTH_SECRET` line and rerun
setup to generate a new secret if needed. This can invalidate sessions.

If a port is occupied, edit the relevant file, rerun setup and restart dev.

- Root `.env` sets the PostgreSQL port (5432), SMTP port (1025) and Mailpit
  web port (8025). Mailpit captures local mail without sending it externally.
- Match the database port in `apps/server/.env` (`DATABASE_URL`). The
  Compose username and password are for local development only.
- Match the server `PORT` (3000) in `apps/web/.env` (`API_PROXY_TARGET`)
  and `apps/mobile/.env` (`EXPO_PUBLIC_API_URL`).

Check `pnpm infra:logs` if services fail to start. A running server returns
200 at `/health/live`. If `/health/ready` returns 503, check `DATABASE_URL`
and run `pnpm infra:up` to restore local services. The server reconnects
without restarting. `pnpm infra:down` keeps the PostgreSQL volume.

## Email verification

Existing checkouts should copy missing settings from `apps/server/.env.example`
into `apps/server/.env`. Keep the existing secret. Set `BETTER_AUTH_URL` to
the exact public web origin without a trailing slash. Open the web client at
that origin. Match `SMTP_PORT` to the Compose SMTP port locally.

For mobile, set `MOBILE_API_URL` in `apps/server/.env` to the same device-reachable
origin as `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`. This lets an email link
reach the API directly even when the web client is stopped. If you omit this
setting, verification and reset links use `BETTER_AUTH_URL`.

Use a development build with the `acme://` scheme from `apps/mobile/app.config.ts`.
Register in the app and copy the verification link from
[Mailpit](http://127.0.0.1:8025) to the device browser. Follow the link and
allow the app to open. Try this with the app running and after closing it.
The app shows the outcome and offers a new email if the link has expired.
The redirect itself does not sign you in.

For deployment, set the public HTTPS origin and configure `SMTP_HOST`,
`SMTP_PORT`, `SMTP_FROM` (an email address), `SMTP_USER` and `SMTP_PASSWORD`
on the server. Use `SMTP_SECURE=true` for implicit TLS or `false` for STARTTLS.
Authenticated SMTP requires encryption. Verification links expire in one hour.

## Optional Google and GitHub sign-in

Email and password work with no provider settings. For each provider you want,
create a client for the environment and add both settings in `apps/server/.env`.
Omit both to disable it. Restart the server and reload the sign-in screen.
Both clients read enabled provider names from the public API status response.
Keep the credentials on the server.

Use the exact `BETTER_AUTH_URL` origin followed by the callback path below.
For example, with the local Vite proxy the GitHub callback is
`http://127.0.0.1:5173/api/auth/callback/github`.

- [Google](https://developers.google.com/identity/protocols/oauth2/web-server)
  needs a Web application OAuth client. Configure the consent screen and add
  `/api/auth/callback/google` to the origin for the authorized redirect URI.
  Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- Create a [GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
  with the origin as its homepage and `/api/auth/callback/github` appended
  to the origin for its authorization callback. Set `GITHUB_CLIENT_ID` and
  `GITHUB_CLIENT_SECRET`. Better Auth requests access to the email address.

For mobile, both the Expo authorization proxy and provider callback must
reach the same server and share a cookie host. For live checks, point
`EXPO_PUBLIC_API_URL`, `MOBILE_API_URL` and `BETTER_AUTH_URL` at one
device-reachable HTTPS origin that routes `/api` to Fastify. Register the
HTTPS callback URLs with the providers. Better Auth handles the final
`acme://` link to the installed development build.

Automated tests simulate the providers. For an optional live check, choose
each enabled provider in a browser and the installed app. Cancel consent,
confirm the password form is still available, then retry and approve.
Check that home shows the expected email and stays signed in on reload or
restart. Sign out between providers.

## Password recovery

Choose **Forgot password?** on the sign-in screen and open the reset link
from Mailpit in the browser or on the device where you requested it. Both
clients give the same confirmation for registered and unknown addresses.
Reset links expire after one hour. Each link works once. A successful reset
signs the account out on every device. Sign in again with the new password.

## Mobile profile compatibility

Sign in to the same verified account on web and mobile. Open **Edit profile**,
save a name on one client, then reopen the profile on the other to fetch it.
Try both directions. An invalid edit leaves the last saved name intact.

The original mobile client sends an authenticated `GET /api/trpc/profile.get`
with no input and `POST /api/trpc/profile.update` with JSON such as
`{"name":"Ana Park"}`. Both return `name` and `email` strings in `result.data`.
The [profile integration test](../apps/server/src/profile.integration.test.ts)
checks those requests against the current server with two independent sessions.
Keep this example independent of current TypeScript types.

Deploy additive API changes first. Make new inputs optional for older clients.
To rename a field, accept both spellings and return both names during the
transition. Ship updated clients, mark the old spelling deprecated and keep
testing it until all releases that depend on it have left support. Only then
remove the old spelling and retire its contract test.

## Migrations

Define tables in `packages/db/src/schemas/*.ts`. Run `pnpm db:generate`, review
the SQL and commit it with the generated metadata in `packages/db/drizzle`.
Apply changes with `pnpm db:migrate`. Drizzle Kit reads `DATABASE_URL` from
the environment or `apps/server/.env`. Check the target before migrating.

For a clean local rebuild, stop the apps and run `pnpm db:reset`. This
**erases data** in this Compose project's starter database and reapplies
the migration files, preserving the files themselves.

## Add a suite

- Add package scripts named `test` and `test:watch` for colocated
  `*.test.ts` or `*.test.tsx` files. Scope Vitest runs to `src` so they skip
  Playwright specs in `apps/web/e2e/`.
- Give integration tests a separate `test:integration` script. For Vitest,
  follow the server HTTP suite with `vitest run .integration.test.` and exclude `**/*.integration.test.*`
  from ordinary runs. Turbo discovers these scripts automatically.
- Use Jest with the jest-expo preset and Expo Router testing library for
  [mobile](../README.md#mobile) routes. The mobile build exports iOS and
  Android production bundles using the configured public API URL.
