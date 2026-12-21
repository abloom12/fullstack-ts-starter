# Architecture

Both clients call the same Fastify server. The server can run without
either client. The browser loads a static React app and sends requests to
its own origin. Vite forwards `/api` in development and Caddy handles it in
[production](deployment.md). Expo calls the API origin directly.

## Follow a profile edit

1. Web and mobile use TanStack Form and the same
   [profile schema](../packages/core/src/domain/profile.ts). Each client
   owns its screens, navigation and accessibility feedback. They import
   client-safe schemas from `@acme/core/domain` and the `AppRouter` type
   from `@acme/api`.
2. The client sends a name to `/api/trpc/profile.update`. The browser
   sends an HTTP-only session cookie. Each session has its own query cache.
   Protected web requests include the expected session ID so the server
   rejects stale edits if another tab changes the cookie. The cookie alone
   authenticates the request. On mobile the Better Auth Expo
   client uses SecureStore and supplies the session to the tRPC client.
3. [Fastify](../apps/server/src/server.ts) checks the request origin and
   builds the request context. `@acme/auth` hosts Better Auth under
   `/api/auth` and looks up the session in PostgreSQL. The
   [protected procedure](../packages/api/src/trpc.ts) requires a viewer.
4. The [router](../packages/api/src/routers/profile.ts) validates input.
   It passes the viewer's ID from the session to the
   [core service](../packages/core/src/services/profile.ts). The service
   accepts edits only to that viewer's profile and defines the storage
   operations it needs. Core depends only on Zod at runtime.
5. The [Drizzle adapter](../packages/db/src/adapters/profile.ts) updates
   the matching row and returns the saved name and email. A second client
   sees the same data on its next `profile.get`. Each client manages its
   own TanStack Query cache. There is no live push.

## Extend the starter

Wire new services and adapters in [the server](../apps/server/src/application.ts).
Keep database access out of routers. Translate domain errors in the shared
tRPC middleware so clients can act on stable codes without receiving
internal failure details.

Test rules with a fake storage port, then cover authentication, ownership
and persistence through the HTTP API against PostgreSQL. Keep
[installed mobile clients](development.md#mobile-profile-compatibility)
working when changing a contract. See [development](development.md)
for migration and test commands.
