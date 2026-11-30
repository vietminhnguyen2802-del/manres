#!/usr/bin/env bash
# Build the frontend (static out/) and the C++ server on macOS/Linux.
# macOS deps: brew install cmake drogon libpq node   ·   Debian/Ubuntu: see Dockerfile "deps" stage.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${SKIP_WEB:-0}" != "1" ]; then
  npm ci --no-audit --no-fund
  npm run build
fi

cmake -S server -B server/build -DCMAKE_BUILD_TYPE=Release
cmake --build server/build -j"$( (command -v nproc >/dev/null && nproc) || sysctl -n hw.ncpu)"
(cd server/build && ctest --output-on-failure)

echo "OK: server/build/hotpot-server and server/build/hotpot-cli"
echo "Run: ./server/build/hotpot-server   (reads .env in the current folder)"
