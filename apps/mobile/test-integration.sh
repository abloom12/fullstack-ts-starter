#!/bin/sh
set -eu

# Keep the test API independent of an active development server or device.
PORT=$(node --input-type=module -e '
  import { createServer } from "node:net";
  const socket = createServer().listen(0, "127.0.0.1", () => {
    console.log(socket.address().port);
    socket.close();
  });
')
export EXPO_PUBLIC_API_URL="http://127.0.0.1:$PORT"
NODE_ENV=test HOST=127.0.0.1 PORT="$PORT" node --env-file=../server/.env ../server/dist/index.js &
server=$!
cleanup() {
  kill "$server" || true
  wait "$server" || true
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
curl --retry 10 --retry-delay 1 --retry-connrefused --max-time 5 \
  -fsS -o /dev/null "$EXPO_PUBLIC_API_URL/health/ready"
kill -0 "$server"

# jest-expo stubs Expo's native fetch module. Keep Node's real fetch for this test.
EXPO_PUBLIC_USE_RN_FETCH=1 jest --runInBand --testMatch '**/*.integration.test.tsx'
