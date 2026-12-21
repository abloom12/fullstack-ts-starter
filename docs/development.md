# Reproduce CI locally

Use the Node version from `.nvmrc` and the pnpm version from `package.json`.
From the root, run

```sh
pnpm install --frozen-lockfile
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm check
```

Add `--with-deps` to the Playwright install on Linux hosts missing browser
libraries. Repeat the browser install after Playwright upgrades. GitHub Actions
runs the same checks on pull requests and pushes to the default branch.

`pnpm check` checks formatting, removes old build outputs and asks Turbo to
lint, type-check, test and build the workspace. Playwright starts the compiled
server on port 3000 and the Vite preview on 4173. Stop other processes on those
ports first. The browser test verifies the status response through the same
origin as the page. Turbo never reuses browser or integration test results.
Use `TURBO_FORCE=true pnpm check` to bypass cache reads for all tasks.

See the [root commands](../README.md#workspace-commands) to run one check or
apply formatting and lint fixes. No hooks or hosted accounts are required.

## Add a suite

- Add package scripts named `test` and `test:watch` for colocated
  `*.test.ts` or `*.test.tsx` files. Scope Vitest runs to `src` so they skip
  Playwright specs in `apps/web/e2e/`.
- Give integration tests a separate `test:integration` script. For Vitest,
  follow the server HTTP suite with `vitest run .integration.test.` and exclude `**/*.integration.test.*`
  from ordinary runs. Turbo discovers these scripts automatically. Before the
  first database suite, add `pnpm run setup` before `pnpm check` here and in
  CI to start PostgreSQL and Mailpit and apply migrations.
- Use the mobile package's `build` script to export both iOS and Android with
  Expo. Supply the public API URL during setup and include it in Turbo's cache
  inputs. This checks the production bundles without signing or native builds.
