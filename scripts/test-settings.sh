#!/bin/sh
set -eu

reject() {
  setting=$1
  shift
  if log=$(env "$setting=invalid-secret" "$@" 2>&1); then
    echo "Expected rejection of $setting" >&2
    exit 1
  fi
  echo "$log" | grep -q "$setting"
  if echo "$log" | grep -q invalid-secret; then
    echo "Leaked $setting" >&2
    exit 1
  fi
}
reject POSTGRES_PORT pnpm infra:up
reject NODE_ENV pnpm --filter @acme/server exec node --env-file=.env src/index.ts
reject DATABASE_URL pnpm --filter @acme/server exec node --env-file=.env src/index.ts
reject BETTER_AUTH_SECRET pnpm --filter @acme/server exec node --env-file=.env src/index.ts
reject BETTER_AUTH_URL pnpm --filter @acme/server exec node --env-file=.env src/index.ts
reject SMTP_PASSWORD pnpm --filter @acme/server exec node --env-file=.env src/index.ts
if [ -f apps/web/package.json ]; then
  reject API_PROXY_TARGET pnpm --filter @acme/web dev
fi
sh scripts/test-deployment-port.sh
