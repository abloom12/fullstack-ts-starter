# Reproduce CI locally

Use the Node version from `.nvmrc` and the pnpm version from `package.json`.
From the root, run

```sh
pnpm install --frozen-lockfile
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm run setup
pnpm check
```

Add `--with-deps` to the Playwright install on Linux hosts missing browser
libraries. Repeat the browser install after Playwright upgrades. GitHub Actions
runs the same checks on pull requests and pushes to the default branch.

`pnpm check` checks formatting, removes old build outputs and asks Turbo to
lint, type-check, test and build the workspace. Playwright starts the compiled
server on port 4174 and the Vite preview on 4173. Stop other processes on those
ports first. The browser test verifies the status response through the same
origin as the page. Turbo never reuses browser or integration test results.
Use `TURBO_FORCE=true pnpm check` to bypass cache reads for all tasks.

See the [root commands](../README.md#workspace-commands) to run one check or
apply formatting and lint fixes. No hooks or hosted accounts are required.

CI uses `pnpm test:setup` in place of `pnpm run setup`. This needs a fresh
checkout with no local env files, the default ports and port 4317 free, a
POSIX shell and curl. It checks a repeat run with edited configuration and
saved data, invalid settings and a database outage. It leaves the services
running for Playwright.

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

## Migrations

Export tables from `packages/db/src/index.ts`. Run `pnpm db:generate`, review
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
