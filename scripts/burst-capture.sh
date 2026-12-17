#!/bin/bash
# PersonaForge QA — burst capture: wait for the camera client to join, then instantly
# tp to each requested view and grab one frame. Designed for the OOM-thrashing sandbox
# where the client may only live ~30s per join.
# Usage: burst-capture.sh <cosmeticItemId> <view1> <view2> ... (views from pf-stage VIEWS)
set -u
ITEM="$1"; shift
RCON='python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test'
SHOTS=/home/z/my-project/PersonaForge-qa/qa/screenshots
TS=$(date +%H%M%S)

rcon() { python3 /home/z/my-project/scripts/rcon.py 127.0.0.1 25575 personaforge-test "$1" 2>/dev/null; }

# 1. wait for the camera client to be in the world (entity targetable), max 120s
for i in $(seq 1 60); do
  if rcon "data get entity QACam Pos" 2>/dev/null | grep -q "QACam"; then break; fi
  sleep 2
done
if ! rcon "data get entity QACam Pos" 2>/dev/null | grep -q "QACam"; then
  echo "CAMERA_OFFLINE"; exit 2
fi

# 2. equip the item on the wearer (async: bot reads inbox)
rcon "execute at PersonaWearer run tp QACam ~ ~1.75 ~3.2 180 8" >/dev/null
echo "equip $ITEM" >> /tmp/pf-wearer/inbox.txt
sleep 4
rcon "execute at PersonaWearer run tp QACam ~ ~1.75 ~3.2 180 8" >/dev/null

# 3. grab every requested view instantly
for view in "$@"; do
  case "$view" in
    front)       rel="~ ~1.75 ~3.2";  yaw=180; pitch=8 ;;
    close_front) rel="~ ~1.72 ~2.0";  yaw=180; pitch=8 ;;
    face)        rel="~ ~1.72 ~1.55"; yaw=180; pitch=2 ;;
    back)        rel="~ ~1.75 ~-3.2"; yaw=0;   pitch=8 ;;
    left)        rel="~-3.2 ~1.5 ~";  yaw=90;  pitch=6 ;;
    right)       rel="~3.2 ~1.5 ~";   yaw=-90; pitch=6 ;;
    top)         rel="~ ~3.4 ~1.2";   yaw=180; pitch=55 ;;
    *) echo "unknown view $view"; continue ;;
  esac
  rcon "execute at PersonaWearer run tp QACam $rel $yaw $pitch" >/dev/null
  sleep 1.2
  ffmpeg -y -loglevel error -f x11grab -video_size 1280x720 -i :99 -frames:v 1 \
    "$SHOTS/burst-${ITEM}-${view}-${TS}.png" >/dev/null 2>&1
  echo "captured $view"
done
echo "DONE $TS"
