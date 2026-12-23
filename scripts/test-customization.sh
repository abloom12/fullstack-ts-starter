#!/bin/sh
set -eu

case "${1:-}" in
  web) remove=mobile ;;
  mobile) remove=web ;;
  *) echo 'Usage: sh scripts/test-customization.sh web|mobile' >&2; exit 1 ;;
esac

project="customization-$(node -p 'crypto.randomUUID()')"
copy=$(mktemp -d)
server=
cleanup() {
  if [ -n "$server" ]; then
    kill "$server" || true
    wait "$server" || true
  fi
  if [ -f "$copy/.env" ]; then
    docker compose -p "$project" -f "$copy/docker-compose.yml" down --volumes
  fi
  rm -rf "$copy"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

git archive --output="$copy/source.tar" HEAD -- . ":!apps/$remove" \
  ':!scripts/test-customization.sh' ':!.github/workflows/customization.yml'
tar -xf "$copy/source.tar" -C "$copy"
cd "$copy"
export COMPOSE_PROJECT_NAME="$project" COMPOSE_FILE=docker-compose.yml TURBO_FORCE=true
unset DATABASE_URL POSTGRES_PORT MAILPIT_SMTP_PORT MAILPIT_UI_PORT COMPOSE_ENV_FILES DOTENV_CONFIG_PATH
unset PORT HOST BETTER_AUTH_URL MOBILE_API_URL EXPO_PUBLIC_API_URL

# Apply the edits in docs/customization.md before installing any dependencies.
node --input-type=module - "$1" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

function replace(file, pattern, value) {
  const text = readFileSync(file, 'utf8');
  if (!text.match(pattern)) throw new Error(`Check customization instructions for ${file}`);
  writeFileSync(file, text.replace(pattern, value));
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const turbo = JSON.parse(readFileSync('turbo.json', 'utf8'));
delete pkg.scripts['dev:mobile'];
delete pkg.scripts['dev:all'];
if (process.argv[2] === 'web') {
  delete turbo.tasks['@acme/mobile#dev'];
  delete turbo.tasks['@acme/mobile#build'];
} else {
  pkg.scripts.dev = pkg.scripts.dev.replace('--filter=@acme/web...', '--filter=@acme/mobile...');
  delete pkg.scripts['test:e2e'];
  pkg.scripts.check = pkg.scripts.check.replace(/ && pnpm test:e2e$/, '');
  delete turbo.tasks['test:e2e'];

  replace('.github/workflows/ci.yml', /^ +.*playwright install.*\n/m, '');
  replace('docker-compose.test.yml', /^  web:\n[\s\S]*/m, '');
  replace('scripts/test-deployment.sh', /compose logs web server/, 'compose logs server');
  replace('scripts/test-deployment.sh', /compose build server web/, 'compose build server');
  replace('scripts/test-deployment.sh', /^compose up --wait web\n[\s\S]*/m, '');
  replace('apps/server/.env.example', /^(BETTER_AUTH_URL|MOBILE_API_URL)=.*$/gm, '$1=http://127.0.0.1:3000');
}
writeFileSync('package.json', JSON.stringify(pkg, null, 2));
writeFileSync('turbo.json', JSON.stringify(turbo, null, 2));
JS

if pnpm run | grep -F "@acme/$remove"; then
  echo "Commands still reference the removed client" >&2
  exit 1
fi

pnpm install --lockfile-only
pnpm install --frozen-lockfile
pnpm run setup
if [ "$1" = web ]; then
  if [ "${RUNNER_OS:-}" = Linux ]; then
    pnpm --filter @acme/web exec playwright install --with-deps chromium --only-shell
  else
    pnpm --filter @acme/web exec playwright install chromium --only-shell
  fi
fi
pnpm format
pnpm check

if [ "$1" = mobile ]; then
  for platform in ios android; do
    echo "Checking $platform export"
    test -s apps/mobile/dist/_expo/static/js/"$platform"/entry-*.hbc
  done
  node --env-file=apps/server/.env apps/server/dist/index.js &
  server=$!
  EXPO_PUBLIC_API_URL=$(node --env-file=apps/mobile/.env -p 'process.env.EXPO_PUBLIC_API_URL')
  export EXPO_PUBLIC_API_URL
  curl --retry 10 --retry-delay 1 --retry-connrefused --max-time 5 \
    -fsS -o /dev/null "$EXPO_PUBLIC_API_URL/health/ready"
  # jest-expo stubs Expo's native fetch module. Keep Node's real fetch for this test.
  EXPO_PUBLIC_USE_RN_FETCH=1 pnpm --filter @acme/mobile test --testMatch '**/status.integration.test.tsx'
  kill -0 "$server"
fi

pnpm test:deployment
