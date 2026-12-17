#!/usr/bin/env bash
# server.sh start|cmd|stop|log   — console control for a server prepared by setup-server.sh
#   SERVER_DIR (required), JAVA (default: java), XMX (default 2G)
#   server.sh start; server.sh cmd "iazip"; server.sh stop
# Console input goes through a FIFO; only PIDs recorded in $SERVER_DIR/*.pid are ever signalled.
set -euo pipefail
D=${SERVER_DIR:?set SERVER_DIR}
JAVA=${JAVA:-java}
case "${1:-}" in
  start)
    cd "$D"
    rm -f console.in; mkfifo console.in
    nohup sleep 100000000 > console.in 2>/dev/null & echo $! > holder.pid
    nohup "$JAVA" -Xmx"${XMX:-2G}" -jar paper.jar --nogui < console.in > console.out 2>&1 & echo $! > server.pid
    echo "started pid $(cat server.pid)"
    ;;
  cmd) echo "$2" > "$D/console.in" ;;
  log) tail -n "${2:-50}" "$D/logs/latest.log" ;;
  stop)
    echo stop > "$D/console.in" || true
    for i in $(seq 1 60); do kill -0 "$(cat "$D/server.pid")" 2>/dev/null || break; sleep 1; done
    kill -0 "$(cat "$D/server.pid")" 2>/dev/null && kill "$(cat "$D/server.pid")" || true
    kill "$(cat "$D/holder.pid")" 2>/dev/null || true
    ;;
  *) echo "usage: server.sh start|cmd <command>|log [n]|stop"; exit 1 ;;
esac
