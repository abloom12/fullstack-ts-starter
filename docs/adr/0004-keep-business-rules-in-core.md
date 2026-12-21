# Keep business rules independent of HTTP and storage

Web and mobile need the same validation rules, and developers should be able
to test authorization and other business rules without starting PostgreSQL.
Use ports and adapters so core services define the operations they need and
database adapters implement them. Even a simple read goes through a service,
which keeps the API independent of Drizzle at the cost of an extra step.

## Dependency boundaries

- `packages/core` depends only on Zod at runtime. Its `/domain` entry point
  exposes types, constants, schemas and pure functions to both clients.
  The package root also exports service factories and port definitions.
- `packages/db` implements the ports using Drizzle.
- `packages/auth` configures Better Auth.
- `packages/api` authenticates requests, validates inputs and calls
  `ctx.services`. Services enforce authorization. The API has no dependency
  on `packages/db`.
- `apps/server` constructs the adapters, services and authentication instance
  and supplies them to the API.
