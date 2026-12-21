#!/bin/sh
set -eu

if [ -e .env ] || [ -e apps/server/.env ] || [ -e apps/web/.env ] || [ -e apps/mobile/.env ]; then
  echo 'Use an installed, clean checkout to test setup.' >&2
  exit 1
fi

pnpm run setup
test -s .env
test -s apps/web/.env
if [ -f apps/mobile/.env.example ]; then test -s apps/mobile/.env; fi
grep -Eq '^BETTER_AUTH_SECRET=.{32,}$' apps/server/.env
docker compose exec -T postgres pg_isready -U starter
curl -fsS http://127.0.0.1:8025/readyz

# The second run preserves custom settings, the generated secret, and saved data.
sed "s|127.0.0.1:3000|127.0.0.1:3100|" apps/web/.env > apps/web/.env.temporary
mv apps/web/.env.temporary apps/web/.env
before=$(cksum .env apps/server/.env apps/web/.env)
sql() {
  docker compose exec -T postgres psql -U starter -At -v ON_ERROR_STOP=1 -c "$1"
}
sql "create table setup_probe (value text); insert into setup_probe values ('saved')"
pnpm run setup
test "$before" = "$(cksum .env apps/server/.env apps/web/.env)"
test "$(sql 'select value from setup_probe')" = saved
sql 'drop table setup_probe'
cp apps/web/.env.example apps/web/.env

sh scripts/test-settings.sh

PORT=4317 node --env-file=apps/server/.env apps/server/src/index.ts &
server=$!
trap 'kill "$server" || true' EXIT
health() {
  curl -fsS --max-time 4 "http://127.0.0.1:4317/health/$1"
}
curl --retry 10 --retry-connrefused -fsS http://127.0.0.1:4317/health/ready
docker compose stop postgres
health live
test "$(curl -sS --max-time 4 -o /dev/null -w '%{http_code}' http://127.0.0.1:4317/health/ready)" = 503
pnpm infra:up
health ready
