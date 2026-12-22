#!/bin/sh
set -eu

changes=$(git status --porcelain --untracked-files=all --ignored -- packages/db/drizzle)
if [ -n "$changes" ]; then
  echo 'Migration files differ from the committed history.' >&2
  printf '%s\n' "$changes" >&2
  exit 1
fi
