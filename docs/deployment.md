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

## Traffic limits and proxy addresses

Fastify accepts bodies up to 64 KiB and limits tRPC to 120 requests per
minute per IP. Better Auth also limits requests by path and IP, including
three email sign-in attempts in ten seconds. A 429 means the client must
wait. Health probes stay available. Browser POSTs with cookies must carry
the exact `BETTER_AUTH_URL` origin. Expo uses the `acme://` scheme.

Both limits use the socket address by default. Behind a proxy, this
groups every client under one IP. Set `TRUSTED_PROXIES` on the server to a
comma-separated list of the exact proxy IPs, with no spaces. The edge must
replace client-supplied `X-Forwarded-For`. Fastify walks the chain from the
nearest peer and supplies the resulting IP to Better Auth.

For example, suppose the HTTPS ingress is `192.0.2.2` and the Caddy
container is `192.0.2.3`. Use `TRUSTED_PROXIES=192.0.2.2,192.0.2.3` with
those stable internal addresses. To preserve the original client IP,
add [Caddy's proxy settings](https://caddyserver.com/docs/caddyfile/options#trusted-proxies)
inside the global block next to `admin off` in `apps/web/Caddyfile` and
rebuild web. Replace the example IPs with those seen by each service.

```caddyfile
servers {
    trusted_proxies static 192.0.2.2
    trusted_proxies_strict
}
```

Each process keeps independent counters in memory. Before scaling out,
configure a shared atomic counter store with expiry for both
[`@fastify/rate-limit`](https://github.com/fastify/fastify-rate-limit)
(`store`) and [Better Auth](https://better-auth.com/docs/concepts/rate-limit)
(`rateLimit.customStorage`). Use separate key prefixes and the same store,
limits and proxy settings on all replicas.

## Logs and shutdown

Use the response `X-Request-Id` to find `reqId` in the API's JSON logs.
Request logs include a route template, status and duration in milliseconds.
Keep raw URLs, cookies, request bodies and exception details out of ingress
logs too. Set `LOG_LEVEL` to `trace`, `debug`, `info` (default), `warn`,
`error`, `fatal` or `silent`. Local development uses pretty output and tests
are silent by default. Reserve `NODE_ENV=test` for tests, as Playwright
uses higher authentication limits to share a loopback IP.

Remove the instance from rotation, then send SIGTERM or SIGINT. Allow time
for in-flight requests and background email tasks to finish before forcing
termination. The API closes the PostgreSQL pool last.

## Smoke test

After a frozen install, run with Docker Compose, curl and a POSIX shell.

```sh
pnpm --filter @acme/web exec playwright install chromium --only-shell
pnpm test:deployment
```

This builds both images, migrates an isolated PostgreSQL database and
checks liveness and readiness through a database outage, independent
restarts and deep links. Playwright uses Mailpit to verify a new account,
signs in through Caddy and reloads the protected page. The script removes
its disposable Compose project and volume on exit.
Set `E2E_WEB_PORT` if port 45173 is busy.
