#!/bin/bash
# PersonaForge QA — polite burst capture for the shared sandbox:
# waits for a window when the other turn's client (QACam2) is offline, starts the
# lean camera client, waits for chunks to stream, captures the requested views,
# then cleanly stops the client so the other turn can run its own captures.
# Usage: polite-capture.sh <itemId> [views...]   (views: front close_front face back left right top)
set -u
ITEM="$1"; shift
VIEWS=("$@")
[ ${#VIEWS[@]} -eq 0 ] && VIEWS=(front back)
TS=$(date +%H%M%S)
OUT=/home/z/my-project/PersonaForge-qa/qa/screenshots
LOG=/tmp/pf-polite-$TS.log
echo "=== polite-capture $ITEM views=${VIEWS[*]} ts=$TS" | tee -a "$LOG"

rcon() { python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test "$1" 2>/dev/null; }
memavail() { awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; }

start_client() {
  cp /home/z/my-project/mc-test/server/plugins/Oraxen/pack/pack.zip /home/z/my-project/PersonaForge-qa/client/game/resourcepacks/PersonaForge_Oraxen.zip
  cd /home/z/my-project/scripts
  nohup node pf-client-lean.js QACam > "/tmp/pf-client-$TS.log" 2>&1 &
  echo "client starting" >> "$LOG"
}

wait_join() {  # wait until QACam is targetable, max 90s
  for i in $(seq 1 45); do
    rcon "data get entity QACam Pos" 2>/dev/null | grep -q "QACam" && return 0
    sleep 2
  done
  return 1
}

stop_client() {
  pkill -f "pf-client-lean.js" 2>/dev/null
  pkill -f "net.minecraft.client.main.Main --username QACam " 2>/dev/null
  sleep 2
  echo "client stopped" >> "$LOG"
}

# main attempt loop: 6 attempts max, ~2 min each
for attempt in 1 2 3 4 5 6; do
  echo "--- attempt $attempt" >> "$LOG"
  # wait for a free window (other client offline) up to 100s
  for i in $(seq 1 50); do
    LIST=$(rcon "list" 2>/dev/null)
    if [[ "$LIST" != *"QACam2"* ]] && [ "$(memavail)" -ge 1100 ]; then break; fi
    sleep 2
  done
  if [[ "$(rcon 'list' 2>/dev/null)" == *"QACam2"* ]]; then
    echo "no free window" >> "$LOG"; continue
  fi
  start_client
  if ! wait_join; then echo "client never joined" >> "$LOG"; stop_client; continue; fi
  sleep 14   # let llvmpipe stream chunks at render distance 4

  # equip item on the wearer, place camera in front
  echo "equip $ITEM" >> /tmp/pf-wearer/inbox.txt
  sleep 3
  ok_all=1
  for view in "${VIEWS[@]}"; do
    case "$view" in
      front)       rel="~ ~1.75 ~3.2";  yaw=180; pitch=8 ;;
      close_front) rel="~ ~1.72 ~2.0";  yaw=180; pitch=8 ;;
      face)        rel="~ ~1.72 ~1.55"; yaw=180; pitch=2 ;;
      back)        rel="~ ~1.75 ~-3.2"; yaw=0;   pitch=8 ;;
      left)        rel="~-3.2 ~1.5 ~";  yaw=90;  pitch=6 ;;
      right)       rel="~3.2 ~1.5 ~";   yaw=-90; pitch=6 ;;
      top)         rel="~ ~3.4 ~1.2";   yaw=180; pitch=55 ;;
      *) echo "unknown view $view" >> "$LOG"; continue ;;
    esac
    if ! rcon "execute at PersonaWearer run tp QACam $rel $yaw $pitch" >/dev/null; then
      echo "camera lost at $view" >> "$LOG"; ok_all=0; break
    fi
    sleep 1.5
    ffmpeg -y -loglevel error -f x11grab -video_size 1280x720 -i :99 -frames:v 1 \
      "$OUT/burst-${ITEM}-${view}-${TS}.png" >/dev/null 2>&1 || ok_all=0
    echo "captured $view" >> "$LOG"
  done
  stop_client
  if [ "$ok_all" -eq 1 ]; then echo "ALL_CAPTURED $TS" | tee -a "$LOG"; exit 0; fi
done
echo "FAILED_AFTER_RETRIES" | tee -a "$LOG"
exit 1
