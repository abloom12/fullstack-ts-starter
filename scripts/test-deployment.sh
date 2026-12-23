#!/bin/sh
set -eu

# Use a fresh project and ephemeral host ports for the backing services.
project="deployment-$(node -p 'crypto.randomUUID()')"
export POSTGRES_PORT=0 MAILPIT_SMTP_PORT=0 MAILPIT_UI_PORT=0
E2E_WEB_PORT=$(node --env-file-if-exists=apps/web/.env --input-type=module -e '
  import { z } from "zod";
  const port = z.coerce.number().int().min(1).max(65535)
    .safeParse(process.env.E2E_WEB_PORT ?? 45173);
  if (!port.success) throw new Error("Invalid E2E_WEB_PORT");
  console.log(port.data);
')
export E2E_WEB_PORT
BETTER_AUTH_SECRET=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
export BETTER_AUTH_SECRET

compose() {
  docker compose -p "$project" -f docker-compose.yml -f docker-compose.test.yml "$@"
}
probe() {
  curl -fsS -o /dev/null --retry 10 --retry-delay 1 --retry-all-errors \
    --max-time 5 "$1"
}
cleanup() {
  if [ "$?" -ne 0 ]; then compose logs web server || true; fi
  compose down --volumes --rmi local
}
trap cleanup EXIT

compose build server web
compose up --wait postgres mailpit
DATABASE_URL="postgresql://starter:starter@$(compose port postgres 5432)/starter" pnpm db:migrate

compose up --wait server
compose exec -T server sh -c 'test "$(id -u)" != 0'
api="http://$(compose port server 3000)"
probe "$api/health/ready"
probe "$api/health/live"
probe "$api/api/trpc/status"

compose stop postgres
test "$(curl -sS -o /dev/null --max-time 5 -w '%{http_code}' "$api/health/ready")" = 503
probe "$api/health/live"
compose start --wait postgres
probe "$api/health/ready"

compose up --wait web
compose exec -T web sh -c 'test "$(id -u)" != 0'
compose stop server
probe "http://127.0.0.1:$E2E_WEB_PORT/home"

compose start server
probe "http://$(compose port server 3000)/health/ready"
compose restart web
probe "http://127.0.0.1:$E2E_WEB_PORT/home"

mailpit=$(compose port mailpit 8025)
MAILPIT_UI_PORT=${mailpit##*:} E2E_DEPLOYMENT=1 \
  pnpm --filter @acme/web exec playwright test --grep @deployment
