#!/bin/sh
set -eu

# Exercise the current CLI against a disposable checkout of HEAD.
root=$PWD
tree=$(mktemp -d)
git worktree add --detach "$tree" HEAD
worktree() {
  node "$root/scripts/worktree.mjs" "$@"
}
cleanup() {
  worktree cleanup || return 1
  rm -f docker-compose.override.yml
  cd "$root" && git worktree remove "$tree"
}
cd "$tree"
trap cleanup EXIT

expect_conflict() {
  if log=$(worktree prepare HEAD 2>&1); then
    echo "Expected rejection of $1 $2" >&2
    exit 1
  fi
  echo "$log" | grep -F "$1" | grep -F "$2"
}

reject() {
  file=$1
  printf '%s=%s\n' "$2" "$3" > "$file"
  before=$(cksum "$file")
  expect_conflict "$file" "$2"
  test "$before" = "$(cksum "$file")"
  rm "$file"
}

reject packages/db/.env DATABASE_URL postgresql://localhost:1/wrong

# Drizzle's dotenv loader can otherwise replace the assigned migration URL.
echo 'DATABASE_URL=postgresql://localhost:1/wrong' > packages/db/.env.local
printf 'DOTENV_CONFIG_PATH=.env.local\nDOTENV_CONFIG_OVERRIDE=true\n' > .env
before=$(cksum .env packages/db/.env.local)
expect_conflict .env DOTENV_CONFIG
test "$before" = "$(cksum .env packages/db/.env.local)"
rm .env
reject .env DOTENV_CONFIG_OVERRIDE true
(
  export DOTENV_CONFIG_PATH=.env.local DOTENV_CONFIG_OVERRIDE=true
  expect_conflict shell DOTENV_CONFIG
  unset DOTENV_CONFIG_PATH
  expect_conflict shell DOTENV_CONFIG_OVERRIDE
)
rm packages/db/.env.local

# Reject a non-file before attempting to read any server settings.
mkdir apps/server/.env
expect_conflict apps/server/.env 'private, unlinked copy'
rmdir apps/server/.env

reject apps/server/.env SMTP_SECURE true
reject apps/server/.env SMTP_USER sender
reject apps/server/.env SMTP_PASSWORD example-password

# Simulate an override service left by an earlier version of preparation.
echo 'services: {extra: {image: axllent/mailpit:v1.31.3}}' > docker-compose.override.yml
worktree prepare HEAD
services=$(docker compose config --services)
echo "$services" | grep -x postgres
if echo "$services" | grep -qx extra; then exit 1; fi
legacy() {
  docker compose -f docker-compose.yml -f docker-compose.override.yml "$@"
}
legacy up -d extra
legacy ps --services --status running | grep -x extra
worktree cleanup
remaining=$(legacy ps -aq)
test -z "$remaining"
