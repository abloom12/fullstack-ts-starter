#!/bin/sh
set -eu

sh scripts/check-migrations.sh

# Pin the inputs used by both Compose and the nested pnpm db:reset command.
project="reset-$(node -p 'crypto.randomUUID()')"
export COMPOSE_PROJECT_NAME="$project" COMPOSE_FILE=docker-compose.yml
export COMPOSE_ENV_FILES=/dev/null DOTENV_CONFIG_PATH=/dev/null

# Ask the OS for four distinct loopback ports, keeping them open until allocated.
ports=$(node --input-type=module -e '
  import { once } from "node:events";
  import { createServer } from "node:net";
  const sockets = [];
  for (let i = 0; i < 4; i++) {
    const socket = createServer().listen(0, "127.0.0.1");
    await once(socket, "listening");
    sockets.push(socket);
  }
  console.log(sockets.map(socket => socket.address().port).join(" "));
  for (const socket of sockets) socket.close();
')
set -- $ports
export POSTGRES_PORT=$1 MAILPIT_SMTP_PORT=$2 MAILPIT_UI_PORT=$3 PORT=$4
export DATABASE_URL="postgresql://starter:starter@127.0.0.1:$POSTGRES_PORT/starter"
export BETTER_AUTH_URL="http://127.0.0.1:$PORT"
export HOST=127.0.0.1 SMTP_HOST=127.0.0.1 SMTP_PORT=$MAILPIT_SMTP_PORT SMTP_SECURE=false
unset SMTP_USER SMTP_PASSWORD
BETTER_AUTH_SECRET=$(node -p 'crypto.randomBytes(32).toString("hex")')
export BETTER_AUTH_SECRET

server=
cleanup() {
  if [ -n "$server" ]; then kill "$server" || true; fi
  docker compose -p "$project" -f docker-compose.yml down --volumes
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

pnpm exec turbo run build --filter='./packages/*'
pnpm infra:up
pnpm db:migrate
sh scripts/check-migrations.sh
NODE_ENV=test node --env-file=apps/server/.env.example apps/server/src/index.ts &
server=$!
curl --retry 10 --retry-connrefused -fsS "$BETTER_AUTH_URL/health/ready"
kill -0 "$server"
email="$(node -p 'crypto.randomUUID()')@example.com"
node scripts/test-profile.mjs save "$email"

pnpm db:reset
sh scripts/check-migrations.sh
node scripts/test-profile.mjs removed "$email"
node scripts/test-profile.mjs save "$(node -p 'crypto.randomUUID()')@example.com"
