#!/usr/bin/env bash
# Persona Studio — restart-safe launcher.
# Kills any old instance, rebuilds nothing (dist is prebuilt), starts the
# Fastify API + web studio on port 3000 (the platform preview gateway target).
set -u
APP=/home/z/my-project/persona-studio
LOG=/home/z/my-project/scripts/server-3000.log
PORT=3000

pkill -f "tsx src/index.ts" 2>/dev/null
sleep 1

cd "$APP" || exit 1
nohup env PORT=$PORT HOST=0.0.0.0 DATA_DIR="$APP/apps/server/data" npm start >> "$LOG" 2>&1 &

for i in $(seq 1 20); do
  sleep 1
  if curl -sf "http://127.0.0.1:$PORT/api/health" > /dev/null 2>&1; then
    echo "Persona Studio is UP on port $PORT (health OK)"
    exit 0
  fi
done
echo "Persona Studio FAILED to start — see $LOG"
exit 1
