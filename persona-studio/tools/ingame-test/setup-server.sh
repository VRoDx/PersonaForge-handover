#!/usr/bin/env bash
# Prepares a private local Paper test server with a generated Persona Studio package installed.
#
#   PRESET=ia-ce|nexo|hmcc-standalone  (required)
#   PK=/tmp/mc/pk/1.21.11              exported packages (cli.ts export-all ... --out $PK --unzip)
#   SERVER_DIR=/tmp/mc/server-$PRESET
#   PAPER_JAR=/tmp/mc/dl/paper-1.21.11.jar
#   PLUGIN_JARS="a.jar b.jar"          plugin JARs copied into plugins/ (you supply them; never commit them)
#   PORT=25565
#   ACCEPT_EULA=true                   you must set this yourself: https://aka.ms/MinecraftEULA
#
# Presets: ia-ce = itemsadder + craftengine packages (+ HMCCosmetics companion of itemsadder),
#          nexo  = nexo package (+ its HMCCosmetics companion),
#          hmcc-standalone = hmccosmetics package only.
set -euo pipefail
PRESET=${PRESET:?set PRESET}
PK=${PK:-/tmp/mc/pk/1.21.11}
SERVER_DIR=${SERVER_DIR:-/tmp/mc/server-$PRESET}
PAPER_JAR=${PAPER_JAR:-/tmp/mc/dl/paper-1.21.11.jar}
PORT=${PORT:-25565}
[ "${ACCEPT_EULA:-}" = "true" ] || { echo "Set ACCEPT_EULA=true to accept the Minecraft EULA (https://aka.ms/MinecraftEULA)"; exit 1; }

mkdir -p "$SERVER_DIR/plugins"
cp "$PAPER_JAR" "$SERVER_DIR/paper.jar"
for j in ${PLUGIN_JARS:-}; do cp "$j" "$SERVER_DIR/plugins/"; done
echo "eula=true" > "$SERVER_DIR/eula.txt"
cat > "$SERVER_DIR/server.properties" <<EOF
online-mode=false
server-port=$PORT
view-distance=4
simulation-distance=4
level-type=flat
generate-structures=false
spawn-protection=0
motd=persona-test
enable-rcon=false
spawn-monsters=false
spawn-animals=false
spawn-npcs=false
difficulty=peaceful
EOF
# Skip the vanilla resource-pack prompt noise: bots ignore packs anyway.

P="$SERVER_DIR/plugins"
case "$PRESET" in
  ia-ce)
    mkdir -p "$P/ItemsAdder/contents" "$P/CraftEngine/resources"
    cp -r "$PK/itemsadder/ItemsAdder/contents/persona" "$P/ItemsAdder/contents/"
    cp -r "$PK/craftengine/CraftEngine/resources/persona" "$P/CraftEngine/resources/"
    # ItemsAdder companion; the craftengine one defines the same ids, so only one may be installed.
    cp -r "$PK/itemsadder/HMCCosmetics" "$P/"
    ;;
  nexo)
    mkdir -p "$P/Nexo/items" "$P/Nexo/pack/assets"
    cp "$PK/nexo/Nexo/items/persona_cosmetics.yml" "$P/Nexo/items/"
    cp -r "$PK/nexo/Nexo/pack/assets/persona" "$P/Nexo/pack/assets/"
    cp -r "$PK/nexo/HMCCosmetics" "$P/"
    ;;
  hmcc-standalone)
    cp -r "$PK/hmccosmetics/HMCCosmetics" "$P/"
    ;;
  *) echo "unknown PRESET $PRESET"; exit 1 ;;
esac
echo "ready: $SERVER_DIR"
