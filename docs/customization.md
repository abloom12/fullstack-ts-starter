# Customize a downstream project

Start on a branch and keep the [proprietary license](../LICENSE.md).
Use a clean checkout for each client removal so old bundles and local
settings cannot hide missing dependencies.

## Project name and workspace scope

Change `name` in the root `package.json`. Replace “Fullstack Starter” in
the web page title, web header, Expo configuration and mobile navigation
title. Update the README and deployment examples. The Compose project
defaults to the directory name. Renaming the checkout can select a new
database volume. Set `COMPOSE_PROJECT_NAME` explicitly to keep the old one.

To change the package scope, find references with
`git grep -n '@acme/' -- . ':!pnpm-lock.yaml'`. Replace that prefix
consistently, including package names, workspace dependencies, imports,
TypeScript settings, Turbo tasks, pnpm filters, scripts, Dockerfiles and
CI. Keep `workspace:*` references and regenerate the lockfile below.

## Mobile identity

In `apps/mobile/app.config.ts`, set the display `name` and Expo `slug`.
Choose unique native identifiers before building, for example

```ts
ios: { bundleIdentifier: 'com.example.orchard' },
android: { package: 'com.example.orchard' },
```

Choose a unique link scheme. Change `scheme` in `apps/mobile/src/env.ts`
and the trusted `mobileOrigin` in `packages/auth/src/index.ts` together,
for example `orchard` and `orchard://`. Update callback fixtures and tests
found by `git grep 'acme:'`. The scheme also names the SecureStore
prefix. Changing it can sign users out. Rebuild the native client to
register the new scheme and recheck verification, reset and social links.
Plan a transition for existing installations before dropping an old origin.

## Remove a client

For either variant, delete `.github/workflows/customization.yml` and
`scripts/test-customization.sh`. These checks start from the two-client
starter. Keep the regular CI workflow for the remaining workspace.

### Keep web only

1. Remove `apps/mobile` and the root `dev:mobile` and `dev:all` scripts.
2. Remove `@acme/mobile#dev` and `@acme/mobile#build` from `turbo.json`.
3. Keep the API and its compatibility tests. The server's Expo integration
   can still support installed clients. The optional `MOBILE_API_URL`
   setting can be omitted if there are none.

### Keep mobile only

1. Remove `apps/web`. In the root `dev` script replace
   `--filter=@acme/web...` with `--filter=@acme/mobile...`.
   Remove `dev:mobile`, `dev:all` and `test:e2e`, the final
   `&& pnpm test:e2e` in `check` and the `test:e2e` task in `turbo.json`.
2. Remove the Playwright installation step from `.github/workflows/ci.yml`.
   Keep the server deployment check. Delete the `web` service from
   `docker-compose.test.yml`. In `scripts/test-deployment.sh` use
   `compose logs server` and `compose build server`, then remove the
   section starting with `compose up --wait web` through the end.
3. Set `BETTER_AUTH_URL` and `MOBILE_API_URL` in the server environment
   example to match the [mobile API origin](../README.md#mobile), locally
   `http://127.0.0.1:3000` for the iOS Simulator. Update existing local
   env files separately. Use the public API origin for provider callbacks.

## Verify the result

From the root, run

```sh
pnpm install --lockfile-only
pnpm install --frozen-lockfile
pnpm run setup
# Only when keeping web
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm format
pnpm check
pnpm test:deployment
pnpm dev
```

Commit the regenerated `pnpm-lock.yaml` with the changes. Check that
`/api/trpc/status` returns “Connected to the API” through Vite for web or
at the configured API origin for mobile. Sign in and save a profile in
the remaining client, then reopen it to verify persistence. With mobile,
check both platform bundles under `apps/mobile/dist/_expo/static/js`.
Exports do not exercise native builds, device behavior or distribution.

## Check both variants as a starter maintainer

Before removing either client, run each check separately from the starter
root with the [CI prerequisites](development.md#reproduce-ci-locally).
Use a clean shell and leave the default service and test ports free.

```sh
sh scripts/test-customization.sh web
sh scripts/test-customization.sh mobile
```

Each run exports committed files from `HEAD` into a temporary directory,
applies the corresponding edits above and runs verification through
`pnpm test:deployment`. It uses a separate Compose project and removes
its services, volume and temporary files on exit. Uncommitted changes
and existing build outputs are excluded.

Each check uses `pnpm dev --dry=json` to confirm that Turbo selects both
the retained client and the server. Playwright checks the web app against
the live API through Vite. For mobile, the check verifies both exported
bundles and runs the Expo Router home screen in Jest against the compiled
server on a temporary loopback port. Starting the dev servers interactively
and trying the profile workflow on a device remain manual checks.
