#!/usr/bin/env bash
# Start/stop the Modpool Next.js server (production build) on :3100, tracking the real server PID.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .run; PIDF=.run/server.pid
case "${1:-start}" in
  start)
    NEXT_TELEMETRY_DISABLED=1 nohup node node_modules/next/dist/bin/next start -p "${PORT:-3100}" > .run/server.log 2>&1 &
    echo $! > "$PIDF"; sleep 3; echo "server pid $(cat $PIDF) on :${PORT:-3100}";;
  stop) [ -f "$PIDF" ] && kill "$(cat $PIDF)" 2>/dev/null && echo stopped || true;;
esac
