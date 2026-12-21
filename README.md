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

Run `pnpm build`, then `pnpm --filter @acme/server start` to serve the compiled
API on its own. To exercise recovery, start `pnpm --filter @acme/web dev` in
another terminal, stop the API, and reload the page. Restart the API and
choose **Retry**. There is no need to rebuild the client.

## Workspace commands

| Run from the root                   | Purpose                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                          | Watch the shared API and run the server and web client             |
| `pnpm build`                        | Compile the API and server, then bundle the web client             |
| `pnpm check`                        | Run all [CI checks](docs/development.md) after installing Chromium |
| `pnpm format:check` / `pnpm format` | Check or apply Oxfmt formatting                                    |
| `pnpm lint` / `pnpm lint:fix`       | Run type-aware Oxlint or apply available fixes                     |
| `pnpm typecheck`                    | Check TypeScript including test files                              |
| `pnpm test`                         | Run unit and component tests                                       |
| `pnpm test:watch`                   | Watch tests for changes                                            |
| `pnpm test:integration`             | Run workspace integration suites                                   |
| `pnpm test:e2e`                     | Build web and server and run Playwright                            |
| `pnpm run clean`                    | Remove package build outputs and preserve the Turbo cache          |
