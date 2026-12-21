# Fullstack TypeScript Starter

Use Node.js 26.15.1 (see `.nvmrc`) and pnpm 10.34.5. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the web client](http://127.0.0.1:5173). Vite forwards `/api` to
[Fastify](http://127.0.0.1:3000/api/trpc/status). The page shows the response
from the public `status` procedure. No accounts or native tooling are required.

## Independent processes

Run `pnpm exec turbo run build --filter=@acme/server...`, then `pnpm --filter @acme/server start` to serve the compiled
API on its own. To exercise recovery, start `pnpm --filter @acme/web dev` in
another terminal, stop the API, and reload the page. Restart the API and
choose **Retry**. There is no need to rebuild the client.

## Mobile

Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to the API origin, without
a path or credentials. Copy `apps/mobile/.env.example` if needed. Expo embeds
this value in the app. Use HTTPS for a hosted API.

| Target                          | Local API origin                                             |
| ------------------------------- | ------------------------------------------------------------ |
| iOS Simulator                   | `http://127.0.0.1:3000`                                      |
| Android Emulator                | `http://10.0.2.2:3000`                                       |
| Phone on the same trusted Wi-Fi | Your computer's LAN address, e.g. `http://192.168.1.20:3000` |

For a phone, set `HOST=0.0.0.0` in `apps/server/.env` and allow LAN access
to the API and Metro. Restart the server after changing the host.

Run `pnpm dev:mobile` with an existing API or `pnpm dev:all` for both
clients and the local server. Scan the Metro QR code with a compatible
Expo Go client or open the app in a simulator. Reload after changing the
API URL. The home screen displays the same `status` reply as the browser.

Run `pnpm --filter @acme/mobile build` to export both platforms to
`apps/mobile/dist`. This checks production bundles without compiling or
signing native binaries.

## Workspace commands

| Run from the root                   | Purpose                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                          | Watch the shared API and run the server and web client             |
| `pnpm dev:mobile`                   | Run Expo against an existing API                                   |
| `pnpm dev:all`                      | Start both clients and the local server                            |
| `pnpm build`                        | Build the API, server and web client and export mobile             |
| `pnpm check`                        | Run all [CI checks](docs/development.md) after installing Chromium |
| `pnpm format:check` / `pnpm format` | Check or apply Oxfmt formatting                                    |
| `pnpm lint` / `pnpm lint:fix`       | Run type-aware Oxlint or apply available fixes                     |
| `pnpm typecheck`                    | Check TypeScript including test files                              |
| `pnpm test`                         | Run unit and component tests                                       |
| `pnpm test:watch`                   | Watch tests for changes                                            |
| `pnpm test:integration`             | Run workspace integration suites                                   |
| `pnpm test:e2e`                     | Build web and server and run Playwright                            |
| `pnpm run clean`                    | Remove package build outputs and preserve the Turbo cache          |
