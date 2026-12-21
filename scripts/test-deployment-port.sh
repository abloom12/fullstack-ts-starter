#!/bin/sh
set -eu

# Resolve the root dependencies without inheriting apps/web or its local env.
script=$PWD/scripts/test-deployment.sh
fixture=$(mktemp -d "$PWD/.deployment-port.XXXXXX")
cd "$fixture"
trap 'rm -f docker calls output && rmdir "$fixture"' EXIT
cat > docker <<'STUB'
#!/bin/sh
echo "$E2E_WEB_PORT" >> calls
exit 77
STUB
chmod +x docker
export PATH="$fixture:$PATH"

# Stop at Docker's first invocation, before any services or migrations.
check_port() {
  rm -f calls
  if sh "$script" > output 2>&1; then
    echo 'Expected the deployment to stop before starting services' >&2
    exit 1
  fi
  if [ "$1" = invalid ]; then
    test ! -e calls
    grep -q 'Invalid E2E_WEB_PORT' output
  else
    test -s calls || { cat output >&2; exit 1; }
    test "$(head -n 1 calls)" = "$1"
  fi
}

unset E2E_WEB_PORT
check_port 45173
for value in '' invalid 0 65536; do
  export E2E_WEB_PORT="$value"
  check_port invalid
done
export E2E_WEB_PORT=49210
check_port 49210
