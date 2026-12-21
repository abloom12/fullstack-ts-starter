# Starter kit technology choices

**Approved on December 20, 2026.**

These decisions describe the planned private starter kit. Both clients use
the same API. A downstream project can remove either client independently.
Retain the repository's [proprietary license](../LICENSE.md).

| Area                                                                 | Choice                                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [Workspace](./adr/0001-use-a-single-workspace.md)                    | pnpm workspaces, Turborepo, TypeScript 7                                                                          |
| Web                                                                  | React, Vite, TanStack Router, client-side rendering                                                               |
| Mobile                                                               | React Native with Expo for iOS and Android, Expo Router and React Native StyleSheet                               |
| [UI](./adr/0003-keep-ui-platform-specific.md)                        | Custom web components using Radix Primitives, Tailwind CSS and CSS custom properties. Separate native components. |
| [Server](./adr/0002-deploy-the-api-independently.md) (`apps/server`) | Node.js 26 LTS and Fastify serving the tRPC API                                                                   |
| [Business logic](./adr/0004-keep-business-rules-in-core.md)          | Core services and ports, Drizzle adapters and a client-safe `/domain` entry point                                 |
| Client data                                                          | tRPC's TanStack Query integration on both clients                                                                 |
| Client state                                                         | React state and context, plus URL state on the web                                                                |
| Validation                                                           | Zod for environment variables, procedure inputs and shared validation                                             |
| Forms                                                                | TanStack Form with shared Zod schemas on web and mobile                                                           |
| Authentication                                                       | Better Auth hosted in the API with its Drizzle adapter                                                            |
| Email                                                                | React Email templates, Nodemailer over SMTP and Mailpit for local delivery                                        |
| Database                                                             | PostgreSQL, node-postgres (`pg`), Drizzle ORM and Drizzle Kit migrations                                          |
| Infrastructure                                                       | Docker Compose for local services, portable server and web images, Caddy for static assets                        |

## Scope

Both clients include sign-in, sign-up, email verification, password recovery,
an authenticated home screen, profile settings, session management and error
states. Provide light and dark themes, responsive layouts and accessible
controls. Keep examples focused on real account workflows.

Leave marketing pages, sample dashboards, Redis, queues, file storage,
payments, analytics, feature flags, internationalization, push notifications,
WebSockets, Storybook and infrastructure as code to downstream projects.

## Package layout

```text
apps/
  server/       Fastify startup, HTTP configuration and dependency wiring
  web/          React browser client
  mobile/       Expo client for iOS and Android
packages/
  core/         Domain rules, schemas, services and ports
  api/          tRPC routers, middleware and request context
  auth/         Better Auth configuration
  db/           Drizzle schemas, migrations and database adapters
tooling/
  typescript/   Shared compiler settings
```

Group files by responsibility within each package. Start with `domain/` and
`services/` in `packages/core/src`, `schemas/` and `adapters/` in
`packages/db/src`, and `routers/` in `packages/api/src`.

Keep a small feature in one file per responsibility. When several related
files need a home, group them in a feature directory where they belong.
For example, a profile service can grow into `services/profile/` while its
API router stays in `routers/profile.ts`.

Use `@acme` as the workspace scope. Use kebab-case filenames and let the
directory describe the responsibility, as in `services/user-profile.ts`.
Define ports alongside the service that consumes them. Extract them when
they grow large or another service needs them.

Reserve barrel files for public package entry points such as `@acme/core`
and `@acme/core/domain`. Within a package, import directly from the file
that defines the symbol. Across packages, use the public entry points.

## Accounts and access

Support email and password sign-up, email verification, password resets
and session management. Enable Google and GitHub sign-in independently
when their credentials are configured. Deliver verification and reset
messages to Mailpit locally. Configure production SMTP through environment
variables.

Start with a single tenant, public and protected procedures, and ownership
checks. Leave roles, the admin plugin, organizations, passkeys and two-factor
authentication to downstream projects.

Store sessions in PostgreSQL. Use HTTP-only cookies in the browser and
Better Auth's Expo integration with SecureStore on mobile.

## Profile example

Both clients let a signed-in user view and update their own profile.
They share validation through the core package. The tRPC procedure passes
the authenticated identity to the service, which enforces ownership and
uses a database adapter to read or save the profile.

## Developer tooling

Target Node.js 26 LTS. Verify compatibility across the workspace before
changing the existing Node.js 24 pin. Pin Node.js and pnpm, commit the lockfile
and use pnpm catalogs for shared versions. Keep mobile dependencies compatible
with the selected Expo SDK. Defer automated dependency update pull requests.
Turborepo coordinates workspace tasks and caches reproducible outputs.

- Use type-aware Oxlint with a root `.oxlintrc.json`.
- Configure Oxfmt in `.oxfmtrc.json` with an 80-column print width, two
  spaces, single quotes, semicolons, trailing commas, import sorting and
  Tailwind class sorting.
- Keep shared `base.json`, `node.json` and `react.json` settings in
  `tooling/typescript`. Keep Expo-specific settings in the mobile app.
  Use TypeScript 7's `tsc` for type checking. Enable `strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitOverride`, `noFallthroughCasesInSwitch`,
  `verbatimModuleSyntax`, `isolatedModules` and
  `forceConsistentCasingInFileNames`.

### Tests and CI

| Scope                                     | Tools                                            |
| ----------------------------------------- | ------------------------------------------------ |
| Core unit tests and API integration tests | Vitest                                           |
| Database integration tests                | Vitest with PostgreSQL                           |
| Web component tests                       | Vitest and React Testing Library                 |
| Mobile component tests                    | Jest, jest-expo and React Native Testing Library |
| Web end-to-end tests                      | Playwright                                       |

Colocate `*.test.ts` and `*.integration.test.ts` files with source, using
`.tsx` for JSX. Keep Playwright specs in `apps/web/e2e/`. Defer native
end-to-end tests until a downstream project needs them.

Run GitHub Actions on pull requests and pushes to the default branch. Use a
frozen lockfile install, then check formatting, linting, types, unit and
component tests, PostgreSQL integration tests, production builds and Playwright
smoke tests. Check Expo production exports for iOS and Android. Native binary
builds, signing and distribution belong to downstream projects. Keep Git
hooks optional and deployment workflows provider-neutral.

### Planned root commands

Run these scripts with `pnpm` from the workspace root.

| Task                             | Scripts                                                            |
| -------------------------------- | ------------------------------------------------------------------ |
| Prepare the workspace            | `run setup`                                                        |
| Manage local infrastructure      | `infra:up`, `infra:down`, `infra:logs`                             |
| Develop and build                | `dev`, `dev:mobile`, `dev:all`, `build`, `run clean`               |
| Check quality                    | `check`, `lint`, `lint:fix`, `format`, `format:check`, `typecheck` |
| Run tests                        | `test`, `test:watch`, `test:integration`, `test:e2e`               |
| Manage local data and migrations | `db:generate`, `db:migrate`, `db:studio`, `db:reset`               |

## Development and delivery

Plan for three commands from a fresh clone.

```sh
pnpm install
pnpm run setup
pnpm dev
```

Use `pnpm run setup` and `pnpm run clean` to select the project scripts
explicitly. The [built-in setup command](https://pnpm.io/cli/setup) configures
pnpm itself. The project setup script creates missing environment
files, generates missing local authentication secrets, starts the services,
waits for database readiness, builds required shared packages and applies
pending migrations. Rerunning it preserves existing configuration and data.

Run PostgreSQL and Mailpit in Docker Compose. Run the apps on the host
without requiring external service accounts. The `pnpm dev` command ensures
the services are running before starting web, server and shared package
watchers. Use `pnpm dev:mobile` for Expo and `pnpm dev:all` for both workflows.
Web and server development requires no native SDKs.

Keep a root `.env.example` for local infrastructure and one in each app for
its own configuration. Validate with Zod at startup and fail fast on invalid
values. Only public values belong in `VITE_*` or `EXPO_PUBLIC_*` variables.
Keep secrets on the server and pass configuration into shared packages.

Build separate multi-stage images from `apps/server/Dockerfile` and
`apps/web/Dockerfile`. Run as non-root users with minimal runtime dependencies.
Use Caddy to serve the static web build. Shut down the server gracefully,
draining requests before closing the database pool.

Generate SQL migrations with `pnpm db:generate`, review and commit them, and
run `pnpm db:migrate` as an explicit deployment step. Preserve migration
history across local database resets. Use `pnpm db:studio` to inspect data.

Keep the API compatible with [older mobile clients](./adr/0005-support-older-mobile-clients.md).

## HTTP and operations

Use a same-origin reverse proxy for browser traffic in production and the
Vite proxy during development. Mobile clients use the server URL directly.

| Route           | Purpose                                                      |
| --------------- | ------------------------------------------------------------ |
| `/api/trpc/*`   | Application procedures                                       |
| `/api/auth/*`   | Better Auth                                                  |
| `/health/live`  | Process liveness, independent of the database                |
| `/health/ready` | Readiness to serve requests, including database connectivity |

Use `@fastify/helmet`, request body limits and an explicit origin allowlist
when cross-origin access is needed. Keep Better Auth's CSRF protections and
check origins for cookie-authenticated mutations. Validate inputs with Zod.
Use Better Auth rate limits for authentication and `@fastify/rate-limit` for
general API traffic. Document how to share rate-limit state across replicas.

Use Fastify's Pino logger with pretty output locally, structured JSON in
production and silent tests by default. Include request IDs and durations,
configure log levels and redact sensitive values. Defer external monitoring
and tracing integrations.

Define domain errors in core with kinds `invalid`, `unauthorized`, `forbidden`,
`not_found`, `conflict` and `unexpected`. Translate them in one tRPC middleware.
Log unexpected failures on the server and return a sanitized client message.

## Documentation plan

Keep the README focused on getting started. Maintain agent instructions in
`AGENTS.md`, shared vocabulary in the [glossary](../GLOSSARY.md) and decisions
in `docs/adr/`. Alongside this stack overview, use `docs/architecture.md`,
`docs/development.md` and `docs/deployment.md` for detailed guidance.
Use `docs/customization.md` to explain renaming the project, changing the
workspace scope and mobile identifiers, and removing an unused client.
Defer a project generator.
