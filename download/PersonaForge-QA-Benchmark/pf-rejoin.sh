#!/bin/bash
# PersonaForge QA — clean client (re)join: kill clients, clear dead playerdata,
# relaunch under the node supervisor, wait for join, switch to spectator camera.
# Usage: pf-rejoin.sh [username]  (default QACam)
USER="${1:-QACam}"
pkill -f "net.minecraft.client.main.Main" 2>/dev/null
pkill -f "pf-client-supervisor" 2>/dev/null
# NOTE: offline-mode servers derive the UUID from the username; the --uuid launch
# argument is ignored. The server's player save is ASYNC: wait until the file has
# been rewritten after the disconnect, then remove it, so the next join is fresh.
for i in $(seq 1 15); do
  sleep 1
  F=$(find /home/z/my-project/mc-test/server/world/playerdata -name '*.dat' -newermt '-30 seconds' 2>/dev/null | head -1)
  [ -n "$F" ] && sleep 3 && rm -f "$F" "${F%.dat}_old.dat" && echo "removed fresh playerdata: $F" && break
done
rm -f "/home/z/my-project/mc-test/server/world/playerdata/00000000-0000-0000-0000-00000000a001.dat"
(nohup node /home/z/my-project/scripts/pf-client-supervisor.js "$USER" > /tmp/mc-sup-out-last.log 2>&1 &)
for i in $(seq 1 24); do
  sleep 10
  OUT=$(python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test "list" 2>/dev/null)
  if echo "$OUT" | rg -q "$USER"; then
    echo "JOINED after ~$((i*10))s: $OUT"
    python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test "gamemode spectator $USER"
    python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test "data get entity $USER Pos"
    exit 0
  fi
done
echo "TIMEOUT waiting for $USER to join"
exit 1
