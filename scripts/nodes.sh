#!/usr/bin/env bash
# Start/stop/status the two local fnn v0.10.1 testnet nodes used by Modpool live mode.
# Node data (keys, store, config) lives OUTSIDE the repo; nothing secret is printed.
set -euo pipefail
FNN="${FNN_BIN:-$HOME/fiber-bin/v0.10.1/fnn}"
ROOT="${FNN_ROOT:-$HOME/fiber-nodes/modpool}"

start() {
  for n in B C; do
    d="$ROOT/$n"
    if [ -f "$d/pid" ] && kill -0 "$(cat "$d/pid")" 2>/dev/null; then echo "$n already running (pid $(cat "$d/pid"))"; continue; fi
    (cd "$d" && FIBER_SECRET_KEY_PASSWORD="$(cat "$ROOT/.pw")" RUST_LOG=info nohup "$FNN" -c "$d/config.yml" -d "$d" >>"$d/fnn.log" 2>&1 & echo $! >"$d/pid")
    echo "$n started (pid $(cat "$d/pid"))"
  done
}
stop() { for n in B C; do [ -f "$ROOT/$n/pid" ] && kill "$(cat "$ROOT/$n/pid")" 2>/dev/null && echo "$n stopped" || true; done; }
status() {
  for p in 8237 8247; do
    { curl -s -m 5 -X POST -H 'content-type: application/json' -d '{"id":1,"jsonrpc":"2.0","method":"node_info","params":[{}]}' "http://127.0.0.1:$p" || true; } \
      | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const r=JSON.parse(s).result;console.log(process.argv[1],r.version,"channels",parseInt(r.channel_count),"peers",parseInt(r.peers_count))}catch{console.log(process.argv[1],"down")}})' "$p"
  done
}
"${1:-status}"
