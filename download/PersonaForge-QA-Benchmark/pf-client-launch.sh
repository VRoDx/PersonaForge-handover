#!/bin/bash
# PersonaForge QA — launch the REAL Minecraft 1.21.11 Java client (official Mojang build)
# under Xvfb :99 with Mesa software GL (llvmpipe), offline session, auto-join localhost.
# Usage: pf-client-launch.sh [username] [extra Main args...]
export DISPLAY=:99
export XDG_RUNTIME_DIR=/tmp/xdg
export LD_LIBRARY_PATH=/home/z/my-project/PersonaForge-qa/client/extra-libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
export LIBGL_ALWAYS_SOFTWARE=1
export GALLIUM_DRIVER=llvmpipe
BASE=/home/z/my-project/PersonaForge-qa/client
USER="${1:-QAObserver}"; shift || true
CP="$(cat "$BASE/classpath.txt")"
LOGCFG=$(ls "$BASE"/client-*.xml 2>/dev/null | head -1)
LOGARGS=()
[ -n "$LOGCFG" ] && LOGARGS=(-Dlog4j2.configurationFile="$LOGCFG")
mkdir -p "$BASE/game"; env | rg -i "DISPLAY|XDG|LD_LIB|GALLIUM|LIBGL" > /tmp/mc-client-env.log
exec java -Xms512M -Dorg.lwjgl.util.Debug=true -Xmx1300M \
  "${LOGARGS[@]}" \
  -Djava.awt.headless=false \
  -cp "$CP" net.minecraft.client.main.Main \
  --username "$USER" \
  --version 1.21.11 \
  --gameDir "$BASE/game" \
  --assetsDir "$BASE/assets" \
  --assetIndex 29 \
  --accessToken 0 \
  --uuid 00000000-0000-0000-0000-00000000a001 \
  --userType offline \
  --versionType "PersonaForge-QA" \
  --quickPlayMultiplayer 127.0.0.1:25565 \
  --width 1280 \
  --height 720 \
  "$@"
