#!/usr/bin/env bash
# Build/start/stop Modpool.  MODE=demo (default, :3100) or MODE=live (:3200, real fnn nodes).
#   scripts/serve.sh build|start|stop|restart
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${MODE:-demo}"
if [ "$MODE" = live ]; then PORT="${PORT:-3200}"; DIST=.next-live; else PORT="${PORT:-3100}"; DIST=.next; fi
mkdir -p .run
PIDF=".run/server-$MODE.pid"
export NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_MODPOOL_MODE="$MODE" NEXT_DIST_DIR="$DIST"
export MODPOOL_DB="${MODPOOL_DB:-./data/modpool-$MODE.db}"
case "${1:-start}" in
  build) node node_modules/next/dist/bin/next build > ".run/build-$MODE.log" 2>&1 && echo "built $MODE -> $DIST" || { tail -30 ".run/build-$MODE.log"; exit 1; } ;;
  start)
    nohup node node_modules/next/dist/bin/next start -p "$PORT" > ".run/server-$MODE.log" 2>&1 &
    echo $! > "$PIDF"; sleep 3; echo "$MODE server pid $(cat "$PIDF") on http://localhost:$PORT" ;;
  stop) if [ -f "$PIDF" ]; then kill "$(cat "$PIDF")" 2>/dev/null && echo "$MODE stopped" || true; rm -f "$PIDF"; fi ;;
  restart) "$0" stop; sleep 1; "$0" start ;;
esac
