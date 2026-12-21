# Deploy the API and web client

Build either image from the repository root. Use a unique release tag for
each build. Neither image needs credentials at build time.

```sh
docker build -f apps/server/Dockerfile -t starter-server:1 .
docker build -f apps/web/Dockerfile -t starter-web:1 .
```

The API image contains Node and a production bundle. Web contains Caddy
and static assets. Both run as non-root users. Keep local credentials out
of the build context. Docker excludes environment files and the mobile app.

## Prepare the database

Provision PostgreSQL and supply the migration job with its target
`DATABASE_URL`. From a clean checkout of the API release, use the pinned
Node and pnpm versions and run once before rolling out the API.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
```

Review the committed SQL in `packages/db/drizzle` first. Keep schema changes
compatible with running replicas and installed mobile clients. Neither
container migrates on startup. Web-only releases skip this step.

## Start the API

Inject the following environment variables at runtime. In the example,
`SERVER_ENV_FILE` points to a private Docker env file outside the checkout.

- Set `DATABASE_URL` to the application connection string.
- Generate `BETTER_AUTH_SECRET` with at least 32 random bytes, encode it as
  hex and keep it stable across restarts and replicas.
- Set `BETTER_AUTH_URL` to the public HTTPS browser origin, such as
  `https://app.example.com`, with no path or trailing slash. For an API-only
  deployment use the public API origin. For direct mobile email links, set
  `MOBILE_API_URL` to the public API origin and use the same value for
  `EXPO_PUBLIC_API_URL` in the mobile build.
- Supply `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` (email address), `SMTP_USER`
  and `SMTP_PASSWORD`. Set `SMTP_SECURE=true` for implicit TLS or `false`
  for STARTTLS.

The image defaults to `HOST=0.0.0.0`, `PORT=3000` and `NODE_ENV=production`.
Use a private network for service traffic. These examples publish only
on loopback. Terminate public HTTPS at your ingress and route mobile API
traffic directly to the server.

```sh
docker network create starter
docker run -d --name server --network starter -p 127.0.0.1:3000:3000 \
  --env-file "$SERVER_ENV_FILE" starter-server:1
curl -fsS http://127.0.0.1:3000/health/live
curl -fsS http://127.0.0.1:3000/health/ready
```

Probe the server directly. Liveness checks the process. Wait for readiness
to return HTTP 200 before routing requests. A 503 indicates the server
cannot reach PostgreSQL. Check credentials and connectivity.

## Start web

Pass the private server origin as `API_PROXY_TARGET`. Route the public
browser origin to Caddy on port 8080. Caddy forwards `/api/auth/*` and
`/api/trpc/*` to the server and serves the SPA on client routes.

```sh
docker run -d --name web --network starter -p 127.0.0.1:8080:8080 \
  -e API_PROXY_TARGET=http://server:3000 starter-web:1
curl -fsS http://127.0.0.1:8080/home
```

Replace either container independently. Keep the server hostname stable
to avoid changing web configuration. Keep API changes additive for older
clients.

## Smoke test

After a frozen install, run with Docker Compose, curl and a POSIX shell.

```sh
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm test:deployment
```

This builds both images, migrates an isolated PostgreSQL database and
checks direct readiness, independent restarts and deep links. Playwright
uses Mailpit to verify a new account, signs in through Caddy and reloads
the protected page. The script removes its disposable Compose project and
volume on exit. Set `E2E_WEB_PORT` if port 45173 is busy.
