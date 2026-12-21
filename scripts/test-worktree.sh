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

reject() {
  file=$1
  key=$2
  printf '%s=%s\n' "$key" "$3" > "$file"
  before=$(cksum "$file")
  if log=$(worktree prepare HEAD 2>&1); then
    echo "Expected rejection of $file $key" >&2
    exit 1
  fi
  echo "$log" | grep -F "$file" | grep -F "$key"
  test "$before" = "$(cksum "$file")"
  rm "$file"
}

reject packages/db/.env DATABASE_URL postgresql://localhost:1/wrong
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
